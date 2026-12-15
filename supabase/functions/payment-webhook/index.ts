import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { logStep, withErrorCapture } from '../_shared/log.ts';
import { fulfillFromPool } from '../_shared/fulfillFromPool.ts';
import { secretMatches } from '../_shared/webhookAuth.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FLW_SECRET_HASH = Deno.env.get('FLW_SECRET_HASH')!;
const FLW_SECRET_KEY = Deno.env.get('FLW_SECRET_KEY')!;
const BREET_WEBHOOK_SECRET = Deno.env.get('BREET_WEBHOOK_SECRET')!;
const BREET_API_KEY = Deno.env.get('BREET_API_KEY')!;
const BREET_API_URL = Deno.env.get('BREET_API_URL') ?? 'https://api.breet.io/v1';
const SLIPPAGE_TOLERANCE = 0.01;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function json(data: unknown, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }); }

async function flwTopup(data: any, txRef: string) {
  const flwId = data?.id, flwRef = data?.flw_ref;
  if (!flwId || !txRef || !flwRef) return new Response('Invalid webhook payload', { status: 400 });
  const webhookAmount = Number(data.amount);
  if (!Number.isFinite(webhookAmount) || webhookAmount <= 0) return new Response('Invalid amount', { status: 400 });
  const { data: existing } = await supabase.from('topup_refs').select('processed,user_id,amount').eq('flw_ref', flwRef).maybeSingle();
  if (existing?.processed) { await logStep({ fn:'payment-webhook', step:'flw_topup_duplicate_ignored', level:'info', order_ref:txRef, user_id:existing.user_id, data:{flwRef} }); return json({ok:true,msg:'already processed'}); }
  const verifyRes = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(flwId)}/verify`, { headers:{ Authorization:`Bearer ${FLW_SECRET_KEY}` } });
  let verify:any={}; try { verify=await verifyRes.json(); } catch {}
  if (!verifyRes.ok) return new Response('Verification failed',{status:502});
  const verified=verify?.data, verifiedAmount=Number(verified?.amount);
  if (verified?.status!=='successful' || !Number.isFinite(verifiedAmount) || verifiedAmount<webhookAmount || verified?.currency!=='NGN') return new Response('Verification failed',{status:400});
  let userId = typeof verified?.meta?.user_id==='string' ? verified.meta.user_id : undefined;
  if (!userId) { const x=txRef.replace(/^SUNPAY-/,''); const i=x.lastIndexOf('-'); userId=i>-1?x.slice(0,i):undefined; await logStep({fn:'payment-webhook',step:'flw_topup_meta_user_id_missing_fell_back_to_parse',level:'warn',order_ref:txRef,data:{parsedUserId:userId}}); }
  if (!userId) return new Response('Could not resolve user_id',{status:400});
  const {data:profile}=await supabase.from('profiles').select('id').eq('id',userId).maybeSingle();
  if (!profile) return new Response('User not found',{status:404});
  const {data:wallet,error:walletError}=await supabase.from('wallets').select('balance').eq('user_id',userId).single();
  if (walletError||!wallet) return new Response('Wallet not found',{status:404});
  const amount=Math.floor(verifiedAmount), balanceBefore=Number(wallet.balance), balanceAfter=balanceBefore+amount;
  const {error:updateError}=await supabase.from('wallets').update({balance:balanceAfter,updated_at:new Date().toISOString()}).eq('user_id',userId);
  if (updateError) return new Response('Wallet update failed',{status:500});
  const {error:txError}=await supabase.from('transactions').insert({user_id:userId,type:'topup',status:'success',amount,direction:'credit',balance_before:balanceBefore,balance_after:balanceAfter,reference:flwRef,metadata:{flw_ref:flwRef,tx_ref:txRef,flutterwave_transaction_id:flwId,channel:verified?.payment_type??data.payment_type}});
  if (txError) await logStep({fn:'payment-webhook',step:'flw_topup_transaction_log_insert_failed',level:'error',order_ref:txRef,user_id:userId,data:{message:txError.message}});
  const {error:refError}=await supabase.from('topup_refs').upsert({flw_ref:flwRef,user_id:userId,amount,processed:true},{onConflict:'flw_ref'});
  if (refError) await logStep({fn:'payment-webhook',step:'flw_topup_ref_record_failed',level:'error',order_ref:txRef,user_id:userId,data:{message:refError.message}});
  await logStep({fn:'payment-webhook',step:'flw_topup_credited',level:'info',order_ref:txRef,user_id:userId,data:{amount,balanceAfter}});
  return json({ok:true,credited:amount});
}

async function flwBill(data:any, orderRef:string, order:any) {
  if (!data?.id || !data?.flw_ref) return new Response('Invalid webhook payload',{status:400});
  if (order.pay_method!=='flutterwave') return new Response('Pay method mismatch',{status:400});
  const verifyRes=await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(data.id)}/verify`,{headers:{Authorization:`Bearer ${FLW_SECRET_KEY}`}});
  let verify:any={}; try{verify=await verifyRes.json()}catch{}
  if(!verifyRes.ok) return new Response('Verification failed',{status:502});
  const verified=verify?.data, verifiedAmount=Number(verified?.amount), expectedAmount=Number(order.amount_ngn);
  if(verified?.status!=='successful'||!Number.isFinite(verifiedAmount)||verifiedAmount<expectedAmount||verified?.currency!=='NGN') return new Response('Verification failed',{status:400});
  const {data:transitioned,error:transitionError}=await supabase.rpc('transition_bill_order',{p_order_ref:orderRef,p_from_status:'quoted',p_to_status:'paid',p_actor:'payment-webhook'});
  if(transitionError) return new Response('Unable to process order',{status:500});
  if(!transitioned?.order_ref) return json({ok:true,msg:'already processed'});
  const {error:providerRefError}=await supabase.from('bill_orders').update({provider_ref:data.flw_ref}).eq('order_ref',orderRef);
  if(providerRefError) await logStep({fn:'payment-webhook',step:'flw_bill_provider_ref_update_failed',level:'warn',order_ref:orderRef,data:{message:providerRefError.message}});
  const {error:poolError}=await supabase.rpc('credit_pool',{p_order_ref:orderRef,p_amount:expectedAmount,p_type:'flw_bill_topup'});
  if(poolError) return new Response('Pool credit failed',{status:500});
  await logStep({fn:'payment-webhook',step:'flw_bill_pool_credited',level:'info',order_ref:orderRef,data:{amount:expectedAmount}});
  const outcome=await fulfillFromPool(supabase,order,'payment-webhook');
  return json({ok:true,outcome:outcome.status});
}

async function breetTopup(data:any, reference:string) {
  const amountNgn=Math.floor(Number(data?.amount_ngn)), userId=data?.metadata?.user_id;
  if(!reference||!userId||!Number.isFinite(amountNgn)||amountNgn<=0) return new Response('Bad payload',{status:400});
  const {data:existing}=await supabase.from('topup_refs').select('processed').eq('flw_ref',reference).maybeSingle();
  if(existing?.processed) return json({ok:true,msg:'already processed'});
  const verifyRes=await fetch(`${BREET_API_URL}/payments/${encodeURIComponent(reference)}`,{headers:{Authorization:`Bearer ${BREET_API_KEY}`}});
  if(!verifyRes.ok) return new Response('Verification failed',{status:400});
  const verify=await verifyRes.json();
  if(verify?.data?.status!=='successful') return new Response('Not confirmed',{status:400});
  const {data:wallet,error:walletErr}=await supabase.from('wallets').select('balance').eq('user_id',userId).single();
  if(walletErr||!wallet) return new Response('Wallet not found',{status:404});
  const balanceBefore=Number(wallet.balance), newBalance=balanceBefore+amountNgn;
  const {error:updateErr}=await supabase.from('wallets').update({balance:newBalance,updated_at:new Date().toISOString()}).eq('user_id',userId);
  if(updateErr) return new Response('Wallet update failed',{status:500});
  const {error:txErr}=await supabase.from('transactions').insert({user_id:userId,type:'topup',status:'success',amount:amountNgn,direction:'credit',balance_before:balanceBefore,balance_after:newBalance,reference,description:`Crypto top-up via Breet (${data.currency??'crypto'})`,created_at:new Date().toISOString()});
  if(txErr) await logStep({fn:'payment-webhook',step:'breet_topup_transaction_log_insert_failed',level:'error',order_ref:reference,user_id:userId,data:{message:txErr.message}});
  const {error:refError}=await supabase.from('topup_refs').upsert({flw_ref:reference,user_id:userId,amount:amountNgn,processed:true,created_at:new Date().toISOString()},{onConflict:'flw_ref'});
  if(refError) await logStep({fn:'payment-webhook',step:'breet_topup_ref_record_failed',level:'error',order_ref:reference,user_id:userId,data:{message:refError.message}});
  const {data:profileData}=await supabase.from('profiles').select('push_token').eq('id',userId).maybeSingle();
  if(profileData?.push_token) { try { await fetch('https://exp.host/--/api/v2/push/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({to:profileData.push_token,title:'Top Up Successful 🎉',body:`₦${amountNgn.toLocaleString()} SunCoins added to your balance.`,sound:'default'})}); } catch {} }
  await logStep({fn:'payment-webhook',step:'breet_topup_credited',level:'info',order_ref:reference,user_id:userId,data:{amountNgn,newBalance}});
  return json({ok:true,new_balance:newBalance});
}

async function breetBill(data:any, orderRef:string, order:any) {
  if(order.pay_method!=='crypto') return new Response('Pay method mismatch',{status:400});
  if(order.status==='quoted'&&new Date()>new Date(order.quote_expires_at)) { await logStep({fn:'payment-webhook',step:'crypto_bill_payment_after_quote_expiry',level:'error',order_ref:orderRef,data:{receivedAmount:data?.amount_ngn_equivalent}}); await supabase.rpc('transition_bill_order',{p_order_ref:orderRef,p_from_status:'quoted',p_to_status:'awaiting_pool',p_actor:'payment-webhook',p_note:'paid after quote expiry, needs manual review'}); return json({ok:true,msg:'flagged for review'}); }
  const {data:transitioned,error:transitionError}=await supabase.rpc('transition_bill_order',{p_order_ref:orderRef,p_from_status:'quoted',p_to_status:'paid',p_actor:'payment-webhook'});
  if(transitionError) return new Response('Unable to process order',{status:500});
  if(!transitioned?.order_ref) return json({ok:true,msg:'already processed'});
  const expectedNgn=Number(order.amount_ngn), receivedNgn=Number(data?.amount_ngn_equivalent);
  if(!Number.isFinite(expectedNgn)||expectedNgn<=0||!Number.isFinite(receivedNgn)||receivedNgn<=0) return new Response('Invalid amount',{status:400});
  const diff=(receivedNgn-expectedNgn)/expectedNgn;
  await supabase.from('bill_orders').update({provider_ref:data.reference}).eq('order_ref',orderRef);
  if(diff<-SLIPPAGE_TOLERANCE) { await supabase.rpc('transition_bill_order',{p_order_ref:orderRef,p_from_status:'paid',p_to_status:'awaiting_pool',p_actor:'payment-webhook',p_note:'underpaid'}); await logStep({fn:'payment-webhook',step:'crypto_bill_underpaid',level:'error',order_ref:orderRef,data:{expectedNgn,receivedNgn}}); return json({ok:true,msg:'underpaid, held for review'}); }
  const {error:poolError}=await supabase.rpc('credit_pool',{p_order_ref:orderRef,p_amount:Math.floor(receivedNgn),p_type:'crypto_bill_topup'});
  if(poolError) return new Response('Pool credit failed',{status:500});
  await logStep({fn:'payment-webhook',step:'crypto_bill_pool_credited',level:'info',order_ref:orderRef,data:{receivedNgn}});
  if(diff>SLIPPAGE_TOLERANCE) { const overpay=Math.floor(receivedNgn-expectedNgn); if(overpay>0) { await supabase.rpc('credit_wallet',{p_user_id:order.user_id,p_amount:overpay}); await logStep({fn:'payment-webhook',step:'crypto_bill_overpaid_credited_as_suncredits',level:'warn',order_ref:orderRef,user_id:order.user_id,data:{overpay}}); } }
  const outcome=await fulfillFromPool(supabase,order,'payment-webhook');
  return json({ok:true,outcome:outcome.status});
}

Deno.serve(async (req)=>{
  if(req.method!=='POST') return new Response('Method not allowed',{status:405});
  const flwHash=req.headers.get('verif-hash'); const breetSig=req.headers.get('x-breet-signature');
  const provider = secretMatches(flwHash, FLW_SECRET_HASH) ? 'flutterwave' : secretMatches(breetSig, BREET_WEBHOOK_SECRET) ? 'breet' : null;
  if(!provider){ await logStep({fn:'payment-webhook',step:'unauthorized',level:'warn'}); return new Response('Unauthorized',{status:401}); }
  let body:any; try{body=await req.json()}catch{ await logStep({fn:'payment-webhook',step:'invalid_json',level:'warn'}); return new Response('Invalid JSON',{status:400}); }
  const event=body?.event, data=body?.data, reference=provider==='flutterwave'?data?.tx_ref:data?.reference;
  return await withErrorCapture('payment-webhook',reference,async()=>{
    if(!reference) return new Response('Missing reference',{status:400});
    if(provider==='flutterwave'){
      if(event!=='charge.completed'||data?.status!=='successful') return json({ok:true,msg:'ignored'});
      const {data:order,error}=await supabase.from('bill_orders').select('*').eq('order_ref',reference).maybeSingle();
      if(error) return new Response('Order lookup failed',{status:500});
      return order ? await flwBill(data,reference,order) : await flwTopup(data,reference);
    }
    const {data:order,error}=await supabase.from('bill_orders').select('*').eq('order_ref',reference).maybeSingle();
    if(error) return new Response('Order lookup failed',{status:500});
    if(order){ if(event!=='payment.confirmed') return json({ok:true,msg:'ignored'}); return await breetBill(data,reference,order); }
    if(event!=='payment.completed'||data?.status!=='successful') return json({ok:true,msg:'ignored'});
    return await breetTopup(data,reference);
  });
});
