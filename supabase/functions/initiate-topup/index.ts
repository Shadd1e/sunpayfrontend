// supabase/functions/initiate-topup/index.ts
//
// Creates a Flutterwave payment link for a GENERAL WALLET TOP-UP.
// The client sends only { amount }.
// Flutterwave credentials, tx_ref, redirect URL and user metadata
// are controlled server-side.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  assertCanTransact,
  securityDeniedResponse,
} from '../_shared/security.ts';
import {
  logStep,
  withErrorCapture,
} from '../_shared/log.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FLW_SECRET_KEY = Deno.env.get('FLW_SECRET_KEY')!;

const supabaseAdmin = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: cors,
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  if (req.method !== 'POST') {
    return json(
      { ok: false, error: 'Method not allowed' },
      405,
    );
  }

  const authHeader = req.headers.get('Authorization');

  if (!authHeader) {
    return json(
      { ok: false, error: 'Unauthorized' },
      401,
    );
  }

  // Authenticate the caller using their JWT.
  const userClient = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      global: {
        headers: {
          Authorization: authHeader,
        },
      },
    },
  );

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user) {
    return json(
      { ok: false, error: 'Unauthorized' },
      401,
    );
  }

  return await withErrorCapture(
    'initiate-topup',
    undefined,
    async () => {
      // Security gate must use the service-role client.
      const security = await assertCanTransact(
        supabaseAdmin,
        user.id,
      );

      if (!security.allowed) {
        await logStep({
          fn: 'initiate-topup',
          step: 'security_denied',
          level: 'warn',
          user_id: user.id,
          data: {
            code: security.result.code,
          },
        });

        return securityDeniedResponse(
          security.result,
          cors,
        );
      }

      let body: any;

      try {
        body = await req.json();
      } catch {
        return json(
          { ok: false, error: 'Invalid JSON' },
          400,
        );
      }

      const amount = body?.amount;

      if (
        typeof amount !== 'number' ||
        !Number.isFinite(amount) ||
        amount <= 0
      ) {
        return json(
          {
            ok: false,
            error: 'amount must be a positive number',
          },
          400,
        );
      }

      // SunPay deals in NGN whole naira amounts.
      const normalizedAmount = Math.floor(amount);

      if (normalizedAmount < 100) {
        return json(
          {
            ok: false,
            error: 'Minimum top-up is ₦100',
          },
          400,
        );
      }

      // Fetch profile information for Flutterwave's customer object.
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('full_name, phone')
        .eq('id', user.id)
        .single();

      // UUID contains dashes, so the webhook MUST NOT attempt to recover
      // the user by simply doing tx_ref.split('-')[1].
      const tx_ref = `SUNPAY-${user.id}-${Date.now()}`;

      const flwPayload = {
        tx_ref,
        amount: normalizedAmount,
        currency: 'NGN',

        // Flutterwave redirects the user back into the app.
        redirect_url: 'sunpay://topup-complete',

        customer: {
          email: user.email,
          name: profile?.full_name ?? '',
          phonenumber: profile?.phone ?? '',
        },

        // This is important: the webhook uses verified meta.user_id.
        meta: {
          user_id: user.id,
          purpose: 'wallet_topup',
          source: 'sunpay',
        },

        customizations: {
          title: 'SunPay Top-Up',
          logo:
            'https://ndvwrdunisfhvospvufo.supabase.co/storage/v1/object/public/assets/icon.png',
        },
      };

      const response = await fetch(
        'https://api.flutterwave.com/v3/payments',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${FLW_SECRET_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(flwPayload),
        },
      );

      let result: any;

      try {
        result = await response.json();
      } catch {
        result = {};
      }

      if (
        !response.ok ||
        result?.status !== 'success' ||
        !result?.data?.link
      ) {
        await logStep({
          fn: 'initiate-topup',
          step: 'flutterwave_create_failed',
          level: 'error',
          order_ref: tx_ref,
          user_id: user.id,
          data: {
            http_status: response.status,
            flutterwave_status: result?.status,
            message: result?.message,
          },
        });

        return json(
          {
            ok: false,
            error:
              result?.message ??
              'Failed to create Flutterwave payment link',
          },
          502,
        );
      }

      await logStep({
        fn: 'initiate-topup',
        step: 'payment_link_created',
        level: 'info',
        order_ref: tx_ref,
        user_id: user.id,
        data: {
          amount: normalizedAmount,
          currency: 'NGN',
        },
      });

      return json({
        ok: true,
        link: result.data.link,
        tx_ref,
        amount: normalizedAmount,
        currency: 'NGN',
      });
    },
  );
});