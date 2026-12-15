// supabase/functions/topup-webhook/index.ts
//
// Flutterwave webhook for GENERAL SUNPAY WALLET TOP-UPS.
//
// This function:
// 1. Authenticates the Flutterwave webhook using verif-hash.
// 2. Ignores unrelated events.
// 3. Verifies the transaction directly against Flutterwave.
// 4. Resolves the user from verified meta.user_id.
// 5. Prevents duplicate processing.
// 6. Credits the user's wallet.
// 7. Records the transaction.
// 8. Writes observability logs.
//
// IMPORTANT:
// This is NOT the bill-payment webhook.
// Bill payments use flw-bill-webhook.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  logStep,
  withErrorCapture,
} from '../_shared/log.ts';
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

  // Flutterwave sends the webhook secret in verif-hash.
  const receivedHash = req.headers.get('verif-hash');

  if (
    !secretMatches(receivedHash, FLW_SECRET_HASH)
  ) {
    await logStep({
      fn: 'topup-webhook',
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
      fn: 'topup-webhook',
      step: 'invalid_json',
      level: 'warn',
    });

    return new Response('Invalid JSON', {
      status: 400,
    });
  }

  const event = body?.event;
  const data = body?.data;

  const txRef = data?.tx_ref;

  return await withErrorCapture(
    'topup-webhook',
    txRef,
    async () => {
      // We only process successful charge.completed events.
      if (
        event !== 'charge.completed' ||
        data?.status !== 'successful'
      ) {
        await logStep({
          fn: 'topup-webhook',
          step: 'ignored_event',
          level: 'info',
          order_ref: txRef,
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

      const flwId = data?.id;
      const flwRef = data?.flw_ref;

      if (!flwId || !txRef || !flwRef) {
        await logStep({
          fn: 'topup-webhook',
          step: 'missing_transaction_fields',
          level: 'error',
          order_ref: txRef,
          data: {
            has_id: !!flwId,
            has_tx_ref: !!txRef,
            has_flw_ref: !!flwRef,
          },
        });

        return new Response('Invalid webhook payload', {
          status: 400,
        });
      }

      const webhookAmount = Number(data.amount);

      if (
        !Number.isFinite(webhookAmount) ||
        webhookAmount <= 0
      ) {
        await logStep({
          fn: 'topup-webhook',
          step: 'invalid_amount',
          level: 'error',
          order_ref: txRef,
          data: {
            amount: data.amount,
          },
        });

        return new Response('Invalid amount', {
          status: 400,
        });
      }

      // ------------------------------------------------------------
      // IDEMPOTENCY CHECK
      // ------------------------------------------------------------

      const { data: existing } = await supabase
        .from('topup_refs')
        .select('processed, user_id, amount')
        .eq('flw_ref', flwRef)
        .maybeSingle();

      if (existing?.processed) {
        await logStep({
          fn: 'topup-webhook',
          step: 'duplicate_ignored',
          level: 'info',
          order_ref: txRef,
          user_id: existing.user_id,
          data: {
            flwRef,
          },
        });

        return json({
          ok: true,
          msg: 'already processed',
        });
      }

      // ------------------------------------------------------------
      // VERIFY DIRECTLY WITH FLUTTERWAVE
      // ------------------------------------------------------------

      const verifyRes = await fetch(
        `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(flwId)}/verify`,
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
          fn: 'topup-webhook',
          step: 'verification_request_failed',
          level: 'error',
          order_ref: txRef,
          data: {
            http_status: verifyRes.status,
            flwRef,
          },
        });

        return new Response('Verification failed', {
          status: 502,
        });
      }

      const verified = verify?.data;

      const verifiedAmount = Number(verified?.amount);
      const verifiedCurrency = verified?.currency;

      if (
        verified?.status !== 'successful' ||
        !Number.isFinite(verifiedAmount) ||
        verifiedAmount < webhookAmount ||
        verifiedCurrency !== 'NGN'
      ) {
        await logStep({
          fn: 'topup-webhook',
          step: 'verify_mismatch',
          level: 'error',
          order_ref: txRef,
          data: {
            flwRef,
            expectedAmount: webhookAmount,
            verifiedAmount,
            verifiedCurrency,
            verifiedStatus: verified?.status,
          },
        });

        return new Response('Verification failed', {
          status: 400,
        });
      }

      // ------------------------------------------------------------
      // RESOLVE USER
      // ------------------------------------------------------------

      // The preferred source is Flutterwave's VERIFIED metadata.
      let userId =
        typeof verified?.meta?.user_id === 'string'
          ? verified.meta.user_id
          : undefined;

      // Fallback exists for older payment references.
      if (!userId) {
        const withoutPrefix = txRef.replace(/^SUNPAY-/, '');
        const lastDash = withoutPrefix.lastIndexOf('-');

        userId =
          lastDash > -1
            ? withoutPrefix.slice(0, lastDash)
            : undefined;

        await logStep({
          fn: 'topup-webhook',
          step: 'meta_user_id_missing_fell_back_to_parse',
          level: 'warn',
          order_ref: txRef,
          data: {
            parsedUserId: userId,
          },
        });
      }

      if (!userId) {
        await logStep({
          fn: 'topup-webhook',
          step: 'user_id_unresolved',
          level: 'error',
          order_ref: txRef,
          data: {
            flwRef,
          },
        });

        return new Response(
          'Could not resolve user_id',
          { status: 400 },
        );
      }

      // ------------------------------------------------------------
      // CONFIRM USER EXISTS
      // ------------------------------------------------------------

      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', userId)
        .maybeSingle();

      if (!profile) {
        await logStep({
          fn: 'topup-webhook',
          step: 'user_not_found',
          level: 'error',
          order_ref: txRef,
          user_id: userId,
          data: {
            flwRef,
          },
        });

        return new Response('User not found', {
          status: 404,
        });
      }

      // ------------------------------------------------------------
      // WALLET
      // ------------------------------------------------------------

      const { data: wallet, error: walletError } =
        await supabase
          .from('wallets')
          .select('balance')
          .eq('user_id', userId)
          .single();

      if (walletError || !wallet) {
        await logStep({
          fn: 'topup-webhook',
          step: 'wallet_not_found',
          level: 'error',
          order_ref: txRef,
          user_id: userId,
          data: {
            flwRef,
            amount: webhookAmount,
          },
        });

        return new Response('Wallet not found', {
          status: 404,
        });
      }

      const amount = Math.floor(verifiedAmount);
      const balanceBefore = Number(wallet.balance);
      const balanceAfter = balanceBefore + amount;

      // ------------------------------------------------------------
      // CREDIT WALLET
      // ------------------------------------------------------------

      const { error: updateError } = await supabase
        .from('wallets')
        .update({
          balance: balanceAfter,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);

      if (updateError) {
        await logStep({
          fn: 'topup-webhook',
          step: 'wallet_update_failed',
          level: 'error',
          order_ref: txRef,
          user_id: userId,
          data: {
            flwRef,
            message: updateError.message,
          },
        });

        return new Response('Wallet update failed', {
          status: 500,
        });
      }

      // ------------------------------------------------------------
      // TRANSACTION RECORD
      // ------------------------------------------------------------

      const { error: transactionError } =
        await supabase
          .from('transactions')
          .insert({
            user_id: userId,
            type: 'topup',
            status: 'success',
            amount,
            direction: 'credit',
            balance_before: balanceBefore,
            balance_after: balanceAfter,
            reference: flwRef,
            metadata: {
              flw_ref: flwRef,
              tx_ref: txRef,
              flutterwave_transaction_id: flwId,
              channel: verified?.payment_type ?? data.payment_type,
            },
          });

      if (transactionError) {
        await logStep({
          fn: 'topup-webhook',
          step: 'transaction_log_insert_failed',
          level: 'error',
          order_ref: txRef,
          user_id: userId,
          data: {
            message: transactionError.message,
          },
        });

        // Do NOT silently claim the entire operation was clean.
        // The wallet has already been credited.
        // The failed transaction insert will be visible in observability.
      }

      // ------------------------------------------------------------
      // MARK WEBHOOK AS PROCESSED
      // ------------------------------------------------------------

      const { error: refError } = await supabase
        .from('topup_refs')
        .upsert(
          {
            flw_ref: flwRef,
            user_id: userId,
            amount,
            processed: true,
          },
          {
            onConflict: 'flw_ref',
          },
        );

      if (refError) {
        await logStep({
          fn: 'topup-webhook',
          step: 'topup_ref_record_failed',
          level: 'error',
          order_ref: txRef,
          user_id: userId,
          data: {
            message: refError.message,
          },
        });

        // IMPORTANT:
        // The wallet has already been credited, so returning an error here
        // could cause Flutterwave to retry and potentially double-credit.
        // We therefore acknowledge the webhook after the wallet credit.
      }

      await logStep({
        fn: 'topup-webhook',
        step: 'credited',
        level: 'info',
        order_ref: txRef,
        user_id: userId,
        data: {
          amount,
          balanceAfter,
        },
      });

      return json({
        ok: true,
        credited: amount,
      });
    },
  );
});