import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { crypto } from 'https://deno.land/std@0.177.0/crypto/mod.ts';

const SUPABASE_URL      = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const BITNOB_WEBHOOK_SECRET = Deno.env.get('BITNOB_WEBHOOK_SECRET') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  try {
    const body = await req.text();
    const signature = req.headers.get('x-bitnob-signature') ?? '';

    // Verify Bitnob webhook signature
    if (BITNOB_WEBHOOK_SECRET) {
      const encoder = new TextEncoder();
      const keyData = encoder.encode(BITNOB_WEBHOOK_SECRET);
      const msgData = encoder.encode(body);
      const key = await crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const sig = await crypto.subtle.sign('HMAC', key, msgData);
      const expected = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
      if (expected !== signature) {
        return new Response(JSON.stringify({ error: 'Invalid signature' }), { status: 401, headers: cors });
      }
    }

    const event = JSON.parse(body);

    // We only care about address payment events
    if (event.event !== 'address.received' && event.event !== 'address.confirmed') {
      return new Response(JSON.stringify({ received: true }), { headers: cors });
    }

    const label     = event.data?.label ?? '';
    const received  = parseFloat(event.data?.amount ?? '0');
    const confirmed = event.event === 'address.confirmed';

    // Find our crypto transaction by reference (label)
    const { data: txRecord } = await supabase
      .from('crypto_transactions')
      .select('*')
      .eq('reference', label)
      .single();

    if (!txRecord || txRecord.status === 'confirmed') {
      return new Response(JSON.stringify({ received: true }), { headers: cors });
    }

    // Check expiry
    if (new Date(txRecord.expires_at) < new Date()) {
      await supabase.from('crypto_transactions').update({ status: 'expired' }).eq('reference', label);
      return new Response(JSON.stringify({ received: true }), { headers: cors });
    }

    if (confirmed) {
      // Credit the user's wallet
      await supabase.rpc('credit_wallet', { p_user_id: txRecord.user_id, p_amount: txRecord.suncoins_amount });

      // Log the inbound transaction for the payer
      await supabase.from('transactions').insert({
        user_id: txRecord.user_id,
        type: 'crypto_topup',
        amount: txRecord.suncoins_amount,
        description: `Crypto payment (${txRecord.currency}) confirmed`,
        reference: txRecord.reference,
      });

      // Transfer SunCoins to the merchant
      if (txRecord.merchant_id && txRecord.merchant_id !== txRecord.user_id) {
        await supabase.rpc('deduct_wallet', { p_user_id: txRecord.user_id, p_amount: txRecord.suncoins_amount });
        await supabase.rpc('credit_wallet', { p_user_id: txRecord.merchant_id, p_amount: txRecord.suncoins_amount });

        await supabase.from('transactions').insert([
          {
            user_id: txRecord.user_id,
            type: 'transfer_out',
            amount: -txRecord.suncoins_amount,
            description: 'QR payment via crypto',
            reference: txRecord.reference,
          },
          {
            user_id: txRecord.merchant_id,
            type: 'transfer_in',
            amount: txRecord.suncoins_amount,
            description: `Crypto QR payment (${txRecord.currency})`,
            reference: txRecord.reference,
          },
        ]);
      }

      await supabase.from('crypto_transactions').update({ status: 'confirmed', confirmed_at: new Date().toISOString() }).eq('reference', label);
    } else {
      // Partial receipt — mark as received
      await supabase.from('crypto_transactions').update({ status: 'received', received_amount: received }).eq('reference', label);
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
