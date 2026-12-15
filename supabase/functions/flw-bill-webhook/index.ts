// supabase/functions/flw-bill-webhook/index.ts
//
// Flutterwave webhook for ONE-OFF BILL PAYMENTS.
//
// Unlike topup-webhook, this does NOT credit the user's wallet.
// Successful payment credits the SunPay provider pool and then
// attempts fulfillment of the bill order.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  logStep,
  withErrorCapture,
} from '../_shared/log.ts';
import { fulfillFromPool } from '../_shared/fulfillFromPool.ts';
import { secretMatches } from '../_shared/webhookAuth.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const FLW_SECRET_HASH = Deno.env.get('FLW_SECRET_HASH')!;
const FLW_SECRET_KEY = Deno.env.get('FLW_SECRET_KEY')!;

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', {
      status: 405,
    });
  }

  // Flutterwave webhook authentication.
  const receivedHash = req.headers.get('verif-hash');

  if (
    !secretMatches(receivedHash, FLW_SECRET_HASH)
  ) {
    await logStep({
      fn: 'flw-bill-webhook',
      step: 'unauthorized',
      level: 'warn',
    });

    return new Response('Unauthorized', {
      status: 401,
    });
  }

  let body: any;

  try {
    body = await req.json();
  } catch {
    await logStep({
      fn: 'flw-bill-webhook',
      step: 'invalid_json',
      level: 'warn',
    });

    return new Response('Invalid JSON', {
      status: 400,
    });
  }

  const event = body?.event;
  const data = body?.data;
  const orderRef = data?.tx_ref;

  return await withErrorCapture(
    'flw-bill-webhook',
    orderRef,
    async () => {
      // ------------------------------------------------------------
      // ONLY SUCCESSFUL CHARGES
      // ------------------------------------------------------------

      if (
        event !== 'charge.completed' ||
        data?.status !== 'successful'
      ) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'ignored_event',
          level: 'info',
          order_ref: orderRef,
          data: {
            event,
            status: data?.status,
          },
        });

        return json({
          ok: true,
          msg: 'ignored',
        });
      }

      if (!data?.id || !orderRef || !data?.flw_ref) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'missing_transaction_fields',
          level: 'error',
          order_ref: orderRef,
          data: {
            has_id: !!data?.id,
            has_tx_ref: !!orderRef,
            has_flw_ref: !!data?.flw_ref,
          },
        });

        return new Response(
          'Invalid webhook payload',
          { status: 400 },
        );
      }

      // ------------------------------------------------------------
      // FIND ORDER
      // ------------------------------------------------------------

      const { data: order, error: orderError } =
        await supabase
          .from('bill_orders')
          .select('*')
          .eq('order_ref', orderRef)
          .single();

      if (orderError || !order) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'order_not_found',
          level: 'error',
          order_ref: orderRef,
          data: {
            flwId: data.id,
            message: orderError?.message,
          },
        });

        return new Response('Order not found', {
          status: 404,
        });
      }

      // ------------------------------------------------------------
      // PAYMENT METHOD CHECK
      // ------------------------------------------------------------

      if (order.pay_method !== 'flutterwave') {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'wrong_pay_method',
          level: 'error',
          order_ref: orderRef,
          data: {
            pay_method: order.pay_method,
          },
        });

        return new Response('Pay method mismatch', {
          status: 400,
        });
      }

      // ------------------------------------------------------------
      // VERIFY DIRECTLY WITH FLUTTERWAVE
      // ------------------------------------------------------------

      const verifyRes = await fetch(
        `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(data.id)}/verify`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${FLW_SECRET_KEY}`,
          },
        },
      );

      let verify: any;

      try {
        verify = await verifyRes.json();
      } catch {
        verify = {};
      }

      if (!verifyRes.ok) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'verification_request_failed',
          level: 'error',
          order_ref: orderRef,
          data: {
            http_status: verifyRes.status,
            flw_ref: data.flw_ref,
          },
        });

        return new Response('Verification failed', {
          status: 502,
        });
      }

      const verified = verify?.data;
      const verifiedAmount = Number(verified?.amount);
      const expectedAmount = Number(order.amount_ngn);

      if (
        verified?.status !== 'successful' ||
        !Number.isFinite(verifiedAmount) ||
        verifiedAmount < expectedAmount ||
        verified?.currency !== 'NGN'
      ) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'verify_mismatch',
          level: 'error',
          order_ref: orderRef,
          data: {
            expectedAmount,
            verifiedAmount,
            verifiedCurrency: verified?.currency,
            verifiedStatus: verified?.status,
          },
        });

        return new Response(
          'Verification failed',
          { status: 400 },
        );
      }

      // ------------------------------------------------------------
      // IDEMPOTENT STATE TRANSITION
      // ------------------------------------------------------------

      // The order should only be moved from quoted -> paid once.
      // This prevents a repeated Flutterwave webhook from paying the
      // provider pool twice.
      const { data: transitioned, error: transitionError } =
        await supabase.rpc('transition_bill_order', {
          p_order_ref: orderRef,
          p_from_status: 'quoted',
          p_to_status: 'paid',
          p_actor: 'flw-bill-webhook',
        });

      if (transitionError) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'state_transition_failed',
          level: 'error',
          order_ref: orderRef,
          data: {
            message: transitionError.message,
          },
        });

        return new Response(
          'Unable to process order',
          { status: 500 },
        );
      }

      // Already paid / already processed.
      if (!transitioned?.order_ref) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'duplicate_webhook_ignored',
          level: 'info',
          order_ref: orderRef,
          data: {
            flw_ref: data.flw_ref,
          },
        });

        return json({
          ok: true,
          msg: 'already processed',
        });
      }

      // ------------------------------------------------------------
      // STORE PROVIDER REFERENCE
      // ------------------------------------------------------------

      const { error: providerRefError } =
        await supabase
          .from('bill_orders')
          .update({
            provider_ref: data.flw_ref,
          })
          .eq('order_ref', orderRef);

      if (providerRefError) {
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'provider_ref_update_failed',
          level: 'warn',
          order_ref: orderRef,
          data: {
            message: providerRefError.message,
          },
        });
      }

      // ------------------------------------------------------------
      // CREDIT PROVIDER POOL
      // ------------------------------------------------------------

      const { error: poolError } =
        await supabase.rpc('credit_pool', {
          p_order_ref: orderRef,
          p_amount: expectedAmount,
          p_type: 'flw_bill_topup',
        });

      if (poolError) {
        // The order is already marked paid.
        // We MUST NOT simply return a successful response because
        // pool funding failed and fulfillment cannot safely proceed.
        await logStep({
          fn: 'flw-bill-webhook',
          step: 'pool_credit_failed',
          level: 'error',
          order_ref: orderRef,
          data: {
            amount: expectedAmount,
            message: poolError.message,
          },
        });

        return new Response(
          'Pool credit failed',
          { status: 500 },
        );
      }

      await logStep({
        fn: 'flw-bill-webhook',
        step: 'pool_credited',
        level: 'info',
        order_ref: orderRef,
        data: {
          amount: expectedAmount,
        },
      });

      // ------------------------------------------------------------
      // FULFILL BILL
      // ------------------------------------------------------------

      const outcome = await fulfillFromPool(
        supabase,
        order,
        'flw-bill-webhook',
      );

      await logStep({
        fn: 'flw-bill-webhook',
        step: 'fulfilled',
        level: 'info',
        order_ref: orderRef,
        data: {
          outcome: outcome.status,
        },
      });

      return json({
        ok: true,
        outcome: outcome.status,
      });
    },
  );
});