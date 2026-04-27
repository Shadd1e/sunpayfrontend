// supabase/functions/merchant-lead/index.ts
// Public endpoint — no auth required.
// Saves merchant interest form submission.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL    = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const { name, phone, business_type, monthly_volume, feature, state } = await req.json();

  if (!name || !phone || !business_type || !monthly_volume || !feature || !state) {
    return new Response(
      JSON.stringify({ ok: false, error: 'All fields are required' }),
      { status: 400 }
    );
  }

  // Basic phone sanity check
  const cleanPhone = phone.replace(/\s+/g, '');
  if (cleanPhone.length < 10) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Invalid phone number' }),
      { status: 400 }
    );
  }

  // Prevent duplicate submissions from same phone
  const { data: existing } = await supabase
    .from('merchant_leads')
    .select('id')
    .eq('phone', cleanPhone)
    .single();

  if (existing) {
    return new Response(
      JSON.stringify({ ok: true, msg: 'Already registered. We will be in touch.' }),
      { status: 200 }
    );
  }

  const { error } = await supabase.from('merchant_leads').insert({
    name:           name.trim(),
    phone:          cleanPhone,
    business_type,
    monthly_volume,
    feature,
    state,
  });

  if (error) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Failed to save. Please try again.' }),
      { status: 500 }
    );
  }

  return new Response(
    JSON.stringify({ ok: true, msg: 'Received. We will contact you within 2 business days.' }),
    { status: 200 }
  );
});
