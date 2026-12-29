export function resendConfig(env) {
  const key = env.RESEND_API_KEY?.trim() || env['resend-api']?.trim();
  const from = env.RESEND_FROM_EMAIL?.trim();
  return key && from ? {key,from} : null;
}

export async function sendVerification({key,from}, email, code, requestId, language) {
  const english=language==='en';
  const subject=english?'Verify your email on Atlas Vivo':'Confirme seu e-mail no Atlas Vivo';
  const instructions=english?'Enter this code on the Atlas Vivo account screen. It expires in 24 hours.':
    'Use este código na tela Sua conta do Atlas Vivo. Ele expira em 24 horas.';
  const footer=english?'If you did not request verification, you can ignore this message.':
    'Se você não solicitou a confirmação, pode ignorar esta mensagem.';
  try {
    const response = await fetch('https://api.resend.com/emails',{
      method:'POST',
      headers:{
        Authorization:'Bearer '+key,
        'Content-Type':'application/json',
        'Idempotency-Key':'atlas-vivo/verify/'+requestId,
      },
      body:JSON.stringify({
        from,to:[email],subject,text:instructions+'\n\n'+code+'\n\n'+footer,
      }),
      signal:AbortSignal.timeout(8000),
    });
    const result=await response.json().catch(()=>null);
    if (response.ok && result?.id) {
      console.info('Resend accepted verification email.');
      return 'sent';
    }
    const senderRejected=response.status===403 && result?.name==='validation_error' &&
      typeof result.message==='string' && /domain.+not verified|only send testing emails/i.test(result.message);
    const reason=senderRejected ? 'sender_verification' : 'provider_error';
    console.warn('Resend verification request failed:',response.status,reason);
    if (senderRejected) return 'sender';
  } catch {
    console.warn('Resend verification request did not complete.');
  }
  return 'failed';
}
