import {loadResearch} from './research.js';
import {showBrazil} from './research-brazil.js';
import {showBahia} from './research-bahia.js';
import {showBahiaPixels} from './research-bahia-pixels.js';
import {connectExternal,injectedChoices,sepoliaId,sepoliaSigner,walletErrorText,walletIssue} from './signing.js';

const $ = id=>document.getElementById(id);
const escaping = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const e = value=>String(value ?? '').replace(/[&<>"']/g,c=>escaping[c]);
const language=document.documentElement.lang;
const english=language==='en';
const count = value=>Number(value || 0).toLocaleString(language);
const dateLabel = value=>{
  if (!/^\d{4}-\d{2}(?:-\d{2})?$/.test(value ?? '')) return value;
  const monthOnly=value.length===7;
  const date=new Date(value+(monthOnly?'-01':'')+'T12:00:00Z');
  return Number.isNaN(+date)?value:new Intl.DateTimeFormat(language,{
    timeZone:'UTC',year:'numeric',month:'short',...(!monthOnly && {day:'numeric'}),
  }).format(date);
};
const regions=new Intl.DisplayNames([language],{type:'region'});
const regionLabel=value=>/^[A-Z]{2}$/.test(value ?? '')?regions.of(value):value;
const protocolLabel=value=>english && value==='Observação oportunística'?'Opportunistic observation':value;
const amountLabel=value=>english?value:String(value).replace('.',',');
const today = ()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(new Date());
const stateLabels = {pending:'Em revisão',approved:'Aprovada',changes:'Ajustes solicitados'};
const easLink = uid => 'https://sepolia.easscan.org/attestation/view/'+encodeURIComponent(uid);
const button = (label,action,attributes='')=>'<button class="button secondary compact" data-action="'+action+'" '+attributes+'>'+label+'</button>';
const empty = (title, text='', action='')=>'<div class="empty"><strong>'+title+'</strong>'+text+action+'</div>';
const areas = ['explorar','analise','registrar','meus','admin','metodo','pesquisa','biomas','bahia','bahia-pixels'];
const englishAreas=['explore','analysis','record','observations','admin','methodology','research','biomes','bahia','bahia-pixels'];
const pathFor=(area,inEnglish=english)=>inEnglish?englishAreas[areas.indexOf(area)]:area;
const viewFor=hash=>areas.includes(hash)?hash:areas[englishAreas.indexOf(hash)] || 'explorar';
const adminSignIn='/signin-with-chatgpt?return_to='+encodeURIComponent((english?'/en':'/')+'#admin');
let currentUser=null, bootstrap=false, automaticEmail=false, emailDelivery=null, page=0, toastTimer, myRecords=[], edit=null, walletLibrary, navVersion=0;

async function api(path, body) {
  const headers={'X-Atlas-Language':language};
  const response=await fetch('/api'+path,body===undefined?{headers}:{method:'POST',
    headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Operação indisponível.'),{status:response.status});
  return data;
}
async function wallet() {
  walletLibrary ??= import('/wallet.js').catch(error=>{walletLibrary=null;throw error;});
  return (await walletLibrary).waap();
}
function notice(text,isError=false) {
  clearTimeout(toastTimer);
  const toast=$('toast');
  toast.textContent=text; toast.hidden=false; toast.classList.toggle('err',isError);
  toastTimer=setTimeout(()=>toast.hidden=true,6500);
}
async function onAction(control, run) {
  control.disabled=true;
  try { await run(); } catch(error) { notice(error.message || 'Operação cancelada.',true); }
  finally { control.disabled=false; }
}
function reflectSession() {
  $('account').textContent=currentUser ? (currentUser.admin ? 'Sua conta · Admin' : 'Sua conta') : 'Conectar carteira';
  $('admin-link').hidden=!(currentUser?.admin || currentUser?.reviewer);
  if ($('profile').open) profile();
}
async function session() {
  ({user:currentUser,bootstrap,automaticEmail,delivery:emailDelivery}=await api('/session'));
  reflectSession();
}
const deliveryMessages = {
  ready:'Envie o código para o e-mail abaixo.',
  sent:'O serviço de e-mail aceitou o envio. Confira a caixa de entrada e o spam.',
  sender:'O Resend recusou o remetente. A equipe precisa verificar o domínio de envio.',
  failed:'O envio automático falhou. Tente novamente em alguns minutos ou solicite ajuda à equipe.',
  limited:'Limite de envio atingido. Use o código mais recente ou tente novamente mais tarde.',
  manual:'Peça à equipe o código de confirmação.',
  admin:'Este endereço é reservado à administração. Faça o primeiro acesso para vinculá-lo à carteira.',
};
function profile() {
  $('profile-content').innerHTML = currentUser ? `
    <p class="mono">${e(currentUser.wallet)}</p>
    ${currentUser.emailVerified ? '<p><span class="status">E-mail confirmado</span> '+e(currentUser.email)+'</p>' : `
      <p>Confirme o e-mail da sua conta. Autorize a human.tech a informar o endereço cadastrado na carteira.</p>
      ${bootstrap ? '<p class="muted">A administração é habilitada quando o e-mail compartilhado coincide com sua conta autenticada neste site.</p>' : ''}
      ${button(currentUser.email ? 'Atualizar e-mail da carteira' : 'Confirmar e-mail da carteira','email')}
      ${currentUser.email ? `<p class="muted">Aguardando confirmação de <strong>${e(currentUser.email)}</strong>.</p>
        <p id="delivery-status" role="status">${deliveryMessages[emailDelivery] || (automaticEmail?deliveryMessages.ready:deliveryMessages.manual)}</p>
        ${emailDelivery==='admin'?'<p><a href="'+adminSignIn+'" target="_top">Primeiro acesso da administração</a></p>':`
          ${automaticEmail?`<div class="actions">${button(emailDelivery==='sent'?'Reenviar código':'Enviar código por e-mail','send-email')}</div>`:''}
          <form id="check-email"><label>Código de confirmação<input name="code" maxlength="32" autocomplete="one-time-code" required></label><div class="actions"><button class="button primary compact">Validar código</button></div></form>
        `}` : ''}
    `}
    <div class="actions">${button('Sair da conta','logout')}</div>
  ` : `<p>Entre com e-mail ou rede social. A human.tech cria uma carteira integrada à sua conta.</p>${button('Entrar com human.tech','login')}`;
}
function openProfile() { profile(); if (!$('profile').open) $('profile').showModal(); }
async function connect() {
  const provider=await wallet();
  await provider.login();
  const [account]=await provider.request({method:'eth_requestAccounts'});
  if (!account) throw new Error('A human.tech não retornou uma carteira.');
  const challenge=await api('/auth/challenge',{wallet:account});
  const message='0x'+Array.from(new TextEncoder().encode(challenge.message),x=>x.toString(16).padStart(2,'0')).join('');
  const signature=await provider.request({method:'personal_sign',params:[message,account]});
  ({user:currentUser}=await api('/auth/connect',{id:challenge.id,signature}));
  reflectSession();
  await render();
}
async function requestEmail() {
  const provider=await wallet();
  const [active]=await provider.request({method:'eth_accounts'});
  if (active?.toLowerCase()!==currentUser.wallet) throw new Error('Reconecte a mesma carteira human.tech.');
  const email=await provider.requestEmail();
  if (!email) throw new Error('O e-mail não foi compartilhado.');
  ({user:currentUser,delivery:emailDelivery}=await api('/auth/email',{email}));
  reflectSession();
  await render();
}
function metrics(s={}) {
  return [['observations','Observações revisadas'],['taxa','Nomes científicos distintos'],['observers','Participantes com registros aprovados']].map(([key,label])=>'<div class="metric"><strong>'+count(s[key])+'</strong><span>'+label+'</span></div>').join('');
}
function record(r) {
  return `<article class="record"><div><h3>${e(r.vernacularName || r.scientificName)}</h3>
  ${r.vernacularName && r.scientificName ? '<p><i>'+e(r.scientificName)+'</i></p>' : ''}
  <p>${[dateLabel(r.eventDate),r.stateProvince,regionLabel(r.countryCode)].filter(Boolean).map(e).join(' · ')}</p>
  ${r.cell ? '<p class="muted">Célula Burin '+e(r.cell)+'</p>' : ''}
  ${r.easUID ? '<a href="'+easLink(r.easUID)+'" target="_blank" rel="noopener">Atestação Sepolia</a>' : ''}</div></article>`;
}
function analysisPanel(title, rows, formatLabel=value=>value) {
  const max = Math.max(1, ...rows.map(row=>row.quantity));
  return '<article class="panel"><h2>'+title+'</h2>'+
    (rows.length?rows.map(row=>'<div class="barrow"><span>'+e(formatLabel(row.label))+'</span><meter aria-label="'+e(formatLabel(row.label))+'" value="'+row.quantity+'" max="'+max+'"></meter><strong>'+count(row.quantity)+'</strong></div>').join(''):'<p class="muted">Aguardando registros revisados.</p>')+'</article>';
}
async function explore(analysis,version) {
  const data=await api('/explore?page='+page);
  if (version!==navVersion) return;
  if (analysis) {
    $('analysis-metrics').innerHTML=metrics(data.summary);
    $('analyses').innerHTML=analysisPanel('Registros por mês',[...data.months].reverse(),dateLabel)+analysisPanel('Registros por país',data.countries,regionLabel)+analysisPanel('Protocolo de coleta',data.protocols)+analysisPanel('Cobertura por célula Burin',data.cells);
    return;
  }
  $('metrics').innerHTML=metrics(data.summary);
  $('explore-list').innerHTML=data.records.length?data.records.map(record).join(''):empty('As primeiras observações estão a caminho.','Quando forem revisadas, elas aparecem aqui.');
  $('pager').hidden=!page&&!data.more; $('page-label').textContent='Página '+(page+1); $('prev').disabled=!page; $('next').disabled=!data.more;
}
function showForm() {
  const form=$('occurrence');
  form.reset();
  const date=form.elements.namedItem('eventDate');
  date.value=today();date.max=date.value;
  $('form-title').textContent=edit?'Corrigir observação':'Nova observação';
  $('form-message').textContent=currentUser?'':'Conecte sua carteira antes de enviar.';
  if (edit) for (const input of form.elements) {
    if (!Object.hasOwn(edit,input.name)) continue;
    if (input.type==='checkbox') input.checked=Boolean(edit[input.name]);
    else input.value=input.name==='samplingProtocol' && edit.samplingProtocol==='Observação oportunística'?'':edit[input.name] ?? '';
  }
}
async function mine(version) {
  $('mine').innerHTML='<div class="panel muted">Carregando registros…</div>';
  $('badges').innerHTML='';
  if (!currentUser) {
    $('mine').innerHTML='<div class="panel">'+empty('Conecte sua carteira.','Você poderá acompanhar os pareceres.', '<br>'+button('Conectar carteira','profile'))+'</div>';
    return;
  }
  const data=await api('/mine');
  if (version!==navVersion) return;
  myRecords=data.records;
  $('mine').innerHTML='<div class="panel">'+(data.records.length?data.records.map(r=>`<article class="record"><div><h3>${e(r.vernacularName || r.scientificName)}</h3><p>${e(dateLabel(r.eventDate))} · ${e(regionLabel(r.countryCode))}</p>
    ${r.feedback ? '<p><strong>Parecer</strong> '+e(r.feedback)+'</p>' : ''}
    ${r.eas_uid ? '<a href="'+easLink(r.eas_uid)+'" target="_blank" rel="noopener">Atestação Sepolia</a>' : ''}
    </div><div><span class="status ${e(r.state)}">${stateLabels[r.state]}</span>
    ${r.state==='approved'?'':'<div class="actions">'+button('Editar','edit','data-id="'+e(r.id)+'"')+'</div>'}
    </div></article>`).join(''):empty('Você ainda não tem observações.','Use o botão acima para começar.'))+'</div>';
  const badge=data.badge;
  const canRequest=data.records.some(row=>row.state==='approved') && currentUser.emailVerified;
  const badgeText=badge?.state==='issued'?'Selo emitido.':badge?.state==='pending'?'Seu pedido está em revisão.':
    badge?.eas_uid?'A retirada de consentimento aguarda revogação na Sepolia.':'Disponível após a primeira observação aprovada e a confirmação do e-mail.';
  $('badges').innerHTML=`<article class="panel"><h2>Selo da primeira contribuição</h2><p>${badgeText}</p>
  ${badge?.eas_uid?'<p><a href="'+easLink(badge.eas_uid)+'" target="_blank" rel="noopener">Ver selo na Sepolia</a></p>':''}
  ${['issued','pending'].includes(badge?.state)?'<div class="actions">'+button('Retirar consentimento','withdraw')+'</div>':
  (canRequest && !badge?.eas_uid?'<form id="badge-consent"><label class="check"><input type="checkbox" required> Autorizo publicar minha carteira na rede Sepolia em um selo intransferível.</label><div class="actions"><button class="button primary compact">Solicitar selo</button></div></form>':'')}</article>`;
}

const extensions=new Map();
let signingChoice='human', connectedSigner=null, signingMessage='', connecting=false, activeTransaction=false;
const externalOptions=()=>injectedChoices(window,extensions);
window.addEventListener('eip6963:announceProvider',event=>{
  const {info,provider}=event.detail ?? {};
  if (typeof info?.uuid!=='string' || typeof info?.name!=='string' || typeof provider?.request!=='function') return;
  const id='eip6963:'+info.uuid;
  extensions.set(id,{id,name:info.name.slice(0,80),provider});
  updateSigningOptions();
});
window.addEventListener('ethereum#initialized',updateSigningOptions);
function updateSigningOptions() {
  const picker=$('signing-wallet');
  if (!picker) return;
  const available=externalOptions();
  const options=[new Option('Human Wallet (human.tech)','human'),...available.map(item=>new Option(item.name,item.id))];
  picker.replaceChildren(...options);
  picker.value=options.some(option=>option.value===signingChoice)?signingChoice:'human';
  picker.disabled=connecting || activeTransaction;
  $('wallet-connect').disabled=connecting || activeTransaction || picker.value==='human';
  $('external-wallet-help').hidden=available.length>0 && window.self===window.top;
  $('signing-status').textContent=signingMessage || (picker.value==='human'
    ? 'Human Wallet selecionada.'
    : 'Clique em Conectar carteira externa e confirme na extensão.');
}
function discoverWallets() {
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  updateSigningOptions();
}
function logWalletIssue(phase,error) {
  if (currentUser?.admin) void api('/admin/wallet-event',{phase,reason:walletIssue(error)}).catch(()=>{});
}
async function connectSigningWallet() {
  const item=externalOptions().find(candidate=>candidate.id===signingChoice);
  if (!item) {discoverWallets();return;}
  const selection=signingChoice;
  connecting=true;
  signingMessage='Confirme a conexão na janela da carteira.';
  updateSigningOptions();
  try {
    const {account,chain}=await connectExternal(item.provider);
    if (selection!==signingChoice || !currentUser?.admin) return;
    connectedSigner={provider:item.provider,account};
    signingMessage=item.name+' conectada: '+account+' · '+(chain===sepoliaId
      ? 'Ethereum Sepolia.' : 'A troca para Sepolia será solicitada ao assinar.');
  } catch(error) {
    connectedSigner=null;
    signingMessage=walletErrorText(error);
    logWalletIssue('connect',error);
  } finally {
    connecting=false;
    updateSigningOptions();
  }
}
async function transactionWallet(external) {
  const usingExternal=external && signingChoice!=='human';
  try {
    if (usingExternal && !connectedSigner) throw new Error('Clique em Conectar carteira externa primeiro.');
    const provider=usingExternal?connectedSigner.provider:await wallet();
    const expected=usingExternal?connectedSigner.account:currentUser.wallet;
    const send=await sepoliaSigner(provider,expected,usingExternal);
    return async tx=>{
      try { return await send(tx); }
      catch(error) { logWalletIssue('sign',error);throw new Error(walletErrorText(error)); }
    };
  } catch(error) {
    logWalletIssue('prepare',error);
    throw new Error(walletErrorText(error));
  }
}
async function withTransaction(run) {
  if (activeTransaction || connecting) throw new Error('Conclua a solicitação aberta na carteira primeiro.');
  activeTransaction=true;
  updateSigningOptions();
  try { await run(); }
  finally { activeTransaction=false;updateSigningOptions(); }
}

const sponsor = (operation,fields={})=>api('/admin/sponsorship',{operation,...fields});
const sponsorButton = (label,operation)=>button(label,'sponsor','data-operation="'+operation+'"');
function sponsorshipPanel(data) {
  const panel=$('sponsor-content');
  if (!panel) return;
  if (!data.runner) {
    panel.textContent='A carteira da automação ainda precisa ser configurada.';
    return;
  }
  if (!data.address) {
    panel.innerHTML='<p>Implante o contrato na Sepolia com a carteira escolhida acima. Ela será a proprietária.</p>'+
      '<div class="actions">'+sponsorButton('Implantar contrato','deploy')+sponsorButton('Vincular implantação existente','bind')+'</div>';
    return;
  }
  panel.innerHTML=`<p><a href="https://sepolia.etherscan.io/address/${e(data.address)}" target="_blank" rel="noopener">Contrato na Sepolia</a> <span class="mono">${e(data.address)}</span></p>
    <p>Proprietário <span class="mono">${e(data.owner)}</span></p>
    <p><strong>${e(amountLabel(data.balance))} ETH</strong> no contrato · ${data.enrolled} de 100 carteiras no contrato · ${data.due} pagamentos cobertos e disponíveis agora.</p>
    <p>${data.eligible} das primeiras 100 contas estão com e-mail confirmado. Inclua as novas confirmações quando aparecerem.</p>
    <p>Carteira da automação <span class="mono">${e(data.runner)}</span> · <strong>${e(amountLabel(data.runnerBalance))} ETH</strong> para gás.</p>
    <form id="sponsor-fund"><label>Valor em ETH Sepolia<input name="amount" inputmode="decimal" required placeholder="0,01"></label>
      <div class="actions"><button class="button primary compact" value="fund">Financiar contrato</button>
      <button class="button secondary compact" value="fund-runner">Abastecer gás da automação</button></div></form>
    <div class="actions">${sponsorButton('Adicionar carteiras confirmadas','enroll')}
      ${sponsorButton(data.enabled?'Pausar patrocínio':'Ativar patrocínio',data.enabled?'pause':'enable')}
      ${data.enabled?'':sponsorButton('Retirar saldo do contrato','withdraw')}
      ${sponsorButton('Atualizar saldo','refresh')}</div>
    <p class="muted">Estado do contrato: ${data.enabled?'ativo':'pausado'}.</p>`;
}
async function loadSponsorship(version) {
  try {
    const data=await api('/admin/sponsorship');
    if (version===navVersion) sponsorshipPanel(data);
  } catch (error) {
    if (version===navVersion && $('sponsor-content')) $('sponsor-content').textContent=error.message;
  }
}
const sponsorHashKey = 'atlas-sponsor-deploy-hash';
async function onSponsor(operation,fields={}) {
  if (operation==='refresh') { await loadSponsorship(navVersion); return; }
  if (operation==='bind' || (operation==='deploy' && sessionStorage.getItem(sponsorHashKey))) {
    const stored=sessionStorage.getItem(sponsorHashKey);
    const hash=operation==='bind'?window.prompt('Hash da implantação na Sepolia',stored ?? '')?.trim():stored;
    if (!hash) return;
    try { await sponsor('bind',{hash}); }
    catch(error) {
      if (stored===hash && error.status===422) sessionStorage.removeItem(sponsorHashKey);
      throw error;
    }
    sessionStorage.removeItem(sponsorHashKey);
    notice('Contrato vinculado.');
    await render();
    return;
  }
  const send=await transactionWallet(true);
  const tx=await sponsor(operation,fields);
  const hash=await send(tx);
  if (operation==='deploy') {
    sessionStorage.setItem(sponsorHashKey,hash);
    notice('Implantação enviada. Aguarde a Sepolia e clique em Vincular implantação existente.');
  } else {
    notice('Transação enviada à Sepolia. Atualize o saldo depois da confirmação.');
  }
  await loadSponsorship(navVersion);
}

function chainControl(label,key,target='',operation='issue') {
  return button(label,'chain','data-key="'+key+'" data-target="'+e(target)+'" data-operation="'+operation+'"');
}
async function admin(version) {
  const root=$('admin-area');
  if (!currentUser?.admin && !currentUser?.reviewer) {
    const signIn = bootstrap ? '' : '<a class="button secondary compact" href="'+adminSignIn+'" target="_top">Primeiro acesso da administração</a>';
    root.innerHTML='<div class="panel">'+empty('Acesso administrativo restrito.', 'Entre com a carteira vinculada à sua conta autorizada.','<br>'+button('Abrir conta','profile')+' '+signIn)+'</div>';
    return;
  }
  const data=await api('/admin');
  if (version!==navVersion) return;
  const records=data.records.map(r=>`
    <article class="admin-record"><h3>${e(r.vernacularName || r.scientificName)}</h3>
    <p>${[r.scientificName,dateLabel(r.eventDate),regionLabel(r.countryCode),r.stateProvince,r.locality].filter(Boolean).map(e).join(' · ')}</p>
    <p class="muted">${e(protocolLabel(r.samplingProtocol))}${r.individualCount?' · '+e(r.individualCount)+' indivíduo(s)':''}${r.sensitive?' · Localização protegida':''}</p>
    ${r.decimalLatitude===null?'':'<p class="mono">'+e(r.decimalLatitude)+', '+e(r.decimalLongitude)+' · '+e(r.coordinateUncertaintyInMeters)+' m de incerteza</p>'}
    ${r.occurrenceRemarks?'<p>'+e(r.occurrenceRemarks)+'</p>':''}
    ${r.associatedMedia?'<p><a href="'+e(r.associatedMedia)+'" target="_blank" rel="noopener noreferrer">Abrir evidência</a></p>':''}
    ${r.state==='approved'?`<p><span class="status">Aprovada</span></p><div class="actions">${chainControl('Atestar na Sepolia','review',r.id)}${button('Vincular transação','tx','data-key="review" data-target="'+e(r.id)+'"')}</div>`:
    `<form data-review data-id="${e(r.id)}" data-revision="${r.revision}"><label>Parecer<textarea name="feedback" rows="2" maxlength="1800"></textarea></label>
    <label class="check"><input name="protect" type="checkbox" ${r.sensitive?'checked':''}> Restringir local e dia na publicação</label>
    <div class="actions"><button class="button primary compact" name="action" value="approved">Aprovar</button><button class="button secondary compact" name="action" value="changes">Pedir ajustes</button></div></form>`}
    </article>`).join('');
  const emails=data.emails.map(a=>`<div class="admin-record"><strong>${e(a.email)}</strong><p class="mono">${e(a.wallet)}</p>
    <div class="actions">${button('Gerar código manual','email-code','data-wallet="'+e(a.wallet)+'"')}
    </div><div class="email-code"></div></div>`).join('');
  const reviewers=(data.reviewers ?? []).map(a=>`<div class="admin-record"><strong>${e(a.email)}</strong><p class="mono">${e(a.wallet)}</p>
    <div class="actions">${button(a.is_reviewer?'Revogar permissão de revisão':'Autorizar revisão','reviewer','data-wallet="'+e(a.wallet)+'" data-enabled="'+(!a.is_reviewer)+'"')}</div></div>`).join('');
  const badges=data.badges.map(b=>`<div class="admin-record"><strong>Primeira contribuição</strong><p class="mono">${e(b.wallet)}</p><div class="actions">
    ${b.state==='withdrawn'?chainControl('Revogar selo','badge',b.wallet,'revoke') : chainControl('Emitir na Sepolia','badge',b.wallet)+
      button('Vincular transação','tx','data-key="badge" data-target="'+e(b.wallet)+'"')}</div></div>`).join('');
  root.innerHTML=`<article class="panel"><h2>Revisão de observações</h2>${records || '<p class="muted">Nenhum registro na fila.</p>'}</article>${currentUser.admin?`
    <article class="panel"><h2>Confirmação de e-mail</h2>${emails || '<p class="muted">Nenhuma confirmação pendente.</p>'}</article>
    <article class="panel"><h2>Revisores</h2>${reviewers || '<p class="muted">Contas confirmadas aparecem aqui.</p>'}</article>
    <article class="panel"><h2>Carteira para implantação</h2>
    <label>Carteira de assinatura<select id="signing-wallet"></select></label>
    <div class="actions">${button('Conectar carteira externa','connect-signing','id="wallet-connect"')}
      ${button('Buscar carteiras','discover-wallets')}</div>
    <p id="signing-status" class="muted" role="status"></p>
    <p id="external-wallet-help" class="muted">Se a extensão não aparecer, <a href="${english?'/en':'/'}#admin" target="_blank" rel="noopener">abra o Atlas Vivo em uma nova aba</a> no navegador em que a carteira está instalada e habilitada para o site.</p>
    <p class="muted">A escolha vale para os esquemas EAS e o contrato de patrocínio. Seu login continua na human.tech.</p></article>
    <article class="panel"><h2>Esquemas EAS · Ethereum Sepolia</h2><p class="muted">O registro inicial usa gás de teste. A carteira solicita aprovação antes de enviar.</p>
    ${['review','badge'].map(key=>`<div class="admin-record"><strong>${key==='review'?'Revisão de observação':'Selo de contribuição'}</strong>
    ${data.schemas[key]?'<p class="mono">'+e(data.schemas[key])+'</p>':'<div class="actions">'+chainControl('Registrar esquema',key,'','schema')+button('Conferir esquema','schema-check','data-key="'+key+'"')+'</div>'}</div>`).join('')}</article>
    <article class="panel"><h2>Patrocínio semanal · Ethereum Sepolia</h2>
    <p>Distribuição de 0,001 ETH de teste por semana para até 100 carteiras.</p>
    <div id="sponsor-content" role="region" aria-label="Contrato de patrocínio">Carregando patrocínio…</div></article>
    <article class="panel"><h2>Selos solicitados</h2>${badges || '<p class="muted">Nenhum pedido de emissão ou revogação.</p>'}</article>`:''}`;
  if (currentUser.admin) {
    discoverWallets();
    $('signing-wallet').addEventListener('change',event=>{
      signingChoice=event.target.value;
      connectedSigner=null;
      signingMessage='';
      updateSigningOptions();
    });
    void loadSponsorship(version);
  }
}

async function render() {
  const version=++navVersion;
  const active=viewFor(location.hash.slice(1));
  for (const link of document.querySelectorAll('[data-language]')) {
    const linkEnglish=link.lang==='en';
    link.href=(linkEnglish?'/en':'/')+(location.hash?'#'+pathFor(active,linkEnglish):'');
  }
  for(const area of areas) {
    const view=$('view-'+area);
    view.hidden=area!==active;
    view.querySelector('h1')?.setAttribute('tabindex','-1');
  }
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    const hash=link.getAttribute('href').slice(1);
    if (areas.includes(hash)) link.href='#'+pathFor(hash);
  }
  for(const link of document.querySelectorAll('[data-nav]')) {
    if(link.dataset.nav===(['biomas','bahia','bahia-pixels'].includes(active)?'pesquisa':active)) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  try {
    if (active==='explorar'||active==='analise') await explore(active==='analise',version);
    if (active==='registrar') showForm();
    if (active==='meus') await mine(version);
    if (active==='admin') await admin(version);
    if (active==='pesquisa') await showResearch();
    if (active==='biomas') await showBrazil();
    if (active==='bahia') await showBahia();
    if (active==='bahia-pixels') await showBahiaPixels();
  } catch(error) {
    if (version!==navVersion) return;
    notice(error.message,true);
    if(active==='explorar') $('explore-list').textContent='Falha ao carregar os dados. Atualize para tentar novamente.';
    if(active==='meus') $('mine').textContent='Falha ao carregar suas observações.';
    if(active==='admin') $('admin-area').textContent='Falha ao carregar a área administrativa.';
  }
}
async function showResearch() {
  const status=$('research-loading'), retry=$('research-retry');
  retry.hidden=true;
  status.textContent='Carregando dados globais…';
  try { await loadResearch(); }
  catch {
    status.textContent='Não foi possível carregar os dados globais.';
    retry.hidden=false;
  }
}
$('research-retry').addEventListener('click',()=>void showResearch());

function chainPayload(control) {
  const {key,target}=control.dataset;
  return {key,[key==='review'?'id':'wallet']:target};
}
const chain = (operation,payload)=>api('/admin/chain/'+operation,payload);
const storageKey = payload => 'atlas-tx-'+(payload.id ?? payload.wallet);
async function confirmChain(operation,payload) {
  let error;
  for(let attempt=0;attempt<5;attempt++) {
    try { return await chain(operation,payload); }
    catch (reason) { if(reason.status && reason.status!==409) throw reason; error=reason; if(attempt<4) await new Promise(resolve=>setTimeout(resolve,3500)); }
  }
  throw error;
}
async function onChain(control) {
  const payload=chainPayload(control);
  const operation=control.dataset.operation;
  const action=operation==='schema'?'schema':operation==='revoke'?'revoke':null;
  const confirm=action?action+'-confirm':'confirm';
  const key=action==='schema'?'atlas-schema-'+payload.key:!action?storageKey(payload):null;
  let hash=key?sessionStorage.getItem(key):null;
  if (!hash) {
    const tx=await chain(action?action+'-plan':'plan',payload);
    if (tx.uid) {notice('Esquema já registrado na Sepolia.');await render();return;}
    const send=await transactionWallet(action==='schema');
    hash=await send(tx);
    if (key) sessionStorage.setItem(key,hash);
  }
  notice('Transação enviada. Aguardando a Sepolia.');
  try { await confirmChain(confirm,{...payload,hash}); }
  catch(error) {
    if (key && error.status===422) sessionStorage.removeItem(key);
    throw error;
  }
  if (key) sessionStorage.removeItem(key);
  notice('Operação confirmada na Sepolia.');
  await render();
}

$('account').addEventListener('click',openProfile);
$('close-account').addEventListener('click',()=>$('profile').close());
const navigation=$('primary-nav'), navToggle=$('nav-toggle');
function setNavigation(open) {
  navigation.toggleAttribute('data-open',open);
  navToggle.setAttribute('aria-expanded',String(open));
}
navToggle.addEventListener('click',()=>setNavigation(navToggle.getAttribute('aria-expanded')!=='true'));
$('primary-nav').addEventListener('keydown',event=>{
  if (event.key==='Escape' && navigation.hasAttribute('data-open')) {setNavigation(false);navToggle.focus();}
});
document.querySelector('.skip').addEventListener('click',event=>{event.preventDefault();$('main').focus();});
window.addEventListener('hashchange',()=>{
  const active=viewFor(location.hash.slice(1));
  if(active!=='registrar') edit=null;
  setNavigation(false);
  void render();
  $('view-'+active).querySelector('h1')?.focus({preventScroll:true});
  window.scrollTo(0,0);
});
$('prev').addEventListener('click',()=>{page--;void render();});
$('next').addEventListener('click',()=>{page++;void render();});
$('locate').addEventListener('click',()=> {
  if(!navigator.geolocation) return notice('Seu navegador não oferece localização.',true);
  navigator.geolocation.getCurrentPosition(position=>{
    const {latitude,longitude,accuracy}=position.coords, form=$('occurrence').elements;
    form.namedItem('decimalLatitude').value=latitude.toFixed(6);
    form.namedItem('decimalLongitude').value=longitude.toFixed(6);
    form.namedItem('coordinateUncertaintyInMeters').value=Math.max(1,Math.ceil(accuracy));
    notice('Localização preenchida.');
  },()=>notice('Localização indisponível. Você pode inserir os dados manualmente.',true),{enableHighAccuracy:true,timeout:12000});
});

document.addEventListener('click',event=>{
  const control=event.target.closest('[data-action]');
  if(!control) return;
  void onAction(control,async()=>{
    const {action}=control.dataset;
    if(action==='profile') openProfile();
    if(action==='login') {
      $('profile').close();
      try { await connect(); } catch(error) {openProfile();throw error;}
      openProfile();
    }
    if(action==='logout') {
      await api('/auth/logout',{});
      currentUser=null;emailDelivery=null;myRecords=[];edit=null;signingChoice='human';connectedSigner=null;signingMessage='';
      reflectSession(); $('profile').close();
      try {await (await wallet()).logout();} catch {}
      await render();
    }
    if(action==='email') {
      $('profile').close();
      try {await requestEmail();} finally {openProfile();}
    }
    if(action==='send-email') {
      const status=$('delivery-status');
      status.textContent='Solicitando o envio…';
      try {
        ({user:currentUser,delivery:emailDelivery}=await api('/auth/email-code',{}));
        reflectSession();
        $('profile-content').querySelector('[data-action="send-email"]')?.focus();
      } catch (error) {
        status.textContent=error.message;
      }
    }
    if(action==='edit') {
      edit=myRecords.find(r=>r.id===control.dataset.id);
      location.hash=pathFor('registrar');
    }
    if(action==='withdraw') {await api('/badge/request',{consent:false});notice('Consentimento retirado.');await render();}
    if(action==='email-code') {
      const {code,email}=await api('/admin/email',{wallet:control.dataset.wallet});
      const message='Use este código na tela Sua conta do Atlas Vivo. O código expira em 24 horas: '+code;
      control.closest('.admin-record').querySelector('.email-code').innerHTML='<p class="mono">'+e(code)+'</p><p><a href="mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('Confirme seu e-mail no Atlas Vivo')+'&body='+encodeURIComponent(message)+'">Preparar mensagem no seu e-mail</a></p>';
    }
    if(action==='reviewer') {await api('/admin/reviewer',{wallet:control.dataset.wallet,enabled:control.dataset.enabled==='true'});notice('Permissão atualizada.');await render();}
    if(action==='discover-wallets') discoverWallets();
    if(action==='connect-signing') await connectSigningWallet();
    if(action==='chain') await withTransaction(()=>onChain(control));
    if(action==='sponsor') await withTransaction(()=>onSponsor(control.dataset.operation));
    if(action==='schema-check') {await chain('schema-confirm',chainPayload(control));notice('Esquema confirmado.');await render();}
    if(action==='tx') {
      const payload=chainPayload(control);
      const hash=window.prompt('Hash da transação confirmada na Sepolia',sessionStorage.getItem(storageKey(payload)) ?? '')?.trim();
      if(!hash) return;
      await chain('confirm',{...payload,hash});
      sessionStorage.removeItem(storageKey(payload));
      notice('Atestação vinculada.');
      await render();
    }
  });
});
document.addEventListener('submit',event=>{
  const form=event.target;
  if(!['occurrence','check-email','badge-consent','sponsor-fund'].includes(form.id)&&!form.matches('[data-review]')) return;
  event.preventDefault();
  const control=event.submitter || form.querySelector('button[type=submit],button');
  void onAction(control,async()=>{
    const body=Object.fromEntries(new FormData(form));
    if(form.id==='occurrence') {
      if(!currentUser) {openProfile();return;}
      body.consent=form.elements.namedItem('consent').checked;
      body.sensitive=form.elements.namedItem('sensitive').checked;
      if(edit) {body.id=edit.id;body.revision=edit.revision;}
      await api('/observations',body);
      edit=null; notice('Observação enviada para revisão.');location.hash=pathFor('meus');
    }
    if(form.id==='sponsor-fund') await withTransaction(()=>onSponsor(control.value,{amount:body.amount.trim().replace(',','.') }));
    if(form.id==='check-email') {
      ({user:currentUser}=await api('/auth/confirm',body));
      reflectSession();notice('E-mail confirmado.');await render();
    }
    if(form.id==='badge-consent') {await api('/badge/request',{consent:true});notice('Selo solicitado.');await render();}
    if(form.matches('[data-review]')) {
      await api('/admin/review',{...body,action:control.value,protect:body.protect==='on',id:form.dataset.id,revision:Number(form.dataset.revision)});
      notice(control.value==='approved'?'Observação publicada.':'Ajustes solicitados.');await render();
    }
  });
});
session().catch(error=>notice(error.message,true)).finally(render);
