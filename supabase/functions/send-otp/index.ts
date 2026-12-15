// supabase/functions/send-otp/index.ts
const TERMII_API_KEY = Deno.env.get('TERMII_API_KEY');
const TERMII_SENDER_ID = Deno.env.get('TERMII_SENDER_ID') ?? 'N-Alert';
const TERMII_BASE = 'https://v3.api.termii.com/api';
Deno.serve(async (req)=>{
  if (req.method !== 'POST') return new Response('Method not allowed', {
    status: 405
  });
  const { phone, otp } = await req.json();
  if (!phone || !otp) {
    return new Response(JSON.stringify({
      error: 'Missing phone or otp'
    }), {
      status: 400
    });
  }
  const cleanPhone = phone.replace(/^\+/, '').replace(/\s+/g, '');
  const message = `Your SunPay verification code is: ${otp}. Valid for 10 minutes. Do not share this with anyone.`;
  const res = await fetch(`${TERMII_BASE}/sms/send`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      to: cleanPhone,
      from: TERMII_SENDER_ID,
      sms: message,
      type: 'plain',
      channel: 'generic',
      api_key: TERMII_API_KEY
    })
  });
  const result = await res.json();
  if (!res.ok) {
    return new Response(JSON.stringify({
      error: result.message ?? 'SMS failed'
    }), {
      status: 500
    });
  }
  return new Response(JSON.stringify({
    ok: true
  }), {
    status: 200
  });
});
