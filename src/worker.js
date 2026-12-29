import { SponsorError, runSponsorship, sponsorAction, sponsorStatus } from './sponsor.js';
import { resendConfig, sendVerification } from './resend.js';
import { verifyMessage } from 'viem';
import { csv, InputError, normalize, publicRecord } from './dwc.js';
import { attestation, isRegistered, isRevoked, registration, revocation, rpc, schemaUID, verifyAttestation } from './eas.js';
import { atlas_cell } from './burin.generated.js';
import page from './page.html';
import researchSnapshot from '../data/research-snapshot.json';
import researchContext from '../data/research-context.json';
import researchGeography from '../data/research-geography.json';
import researchAtlas from '../data/research-atlas.json';
import researchBrazil from '../data/research-brazil.json';
import researchBahia from '../data/research-bahia.json';
import pixelMetadata from '../data/bahia-pixels.json';
import pixelTiles from '../data/bahia-pixels.bin';

const {tiles: pixelTileIndex,...pixelManifest}=pixelMetadata;
import englishPage from './page-en.generated.js';
import englishBrowser from './browser-en.generated.js';
import { exportRecord, requestLanguage, translated } from './locale.js';
import browser from './browser.generated.js';
import styles from './ui.css';
import walletBundle from './wallet.generated.js';
import photo from '../public/serra.jpg';

const COOKIE = '__Host-atlas';
const walletPattern = /^0x[a-f\d]{40}$/i;
const hashPattern = /^0x[a-f\d]{64}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const now = () => new Date().toISOString();
const epoch = () => Math.floor(Date.now()/1000);
const query = (db, sql, ...args) => db.prepare(sql).bind(...args);
const hex = bytes => [...bytes].map(byte => byte.toString(16).padStart(2,'0')).join('');
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async text => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))));
const walletOf = input => {
  if (typeof input !== 'string' || !walletPattern.test(input)) throw new InputError('Carteira inválida.');
  return input.toLowerCase();
};
const emailOf = input => {
  const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (email.length > 254 || !emailPattern.test(email)) throw new InputError('Informe um e-mail válido.');
  return email;
};
function cell(longitude, latitude) { return atlas_cell(longitude,latitude) || null; }
const headers = {
  'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
  'permissions-policy':'geolocation=(self)',
};
const json = (body, status=200, extra={}) => Response.json(body,{status,headers:{...headers,'cache-control':'no-store',...extra}});
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const require = (valid,status,message) => { if (!valid) throw new HttpError(status,message); };
const cookie = (value, seconds) => COOKIE+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds;
async function read(request) {
  require(request.headers.get('content-type')?.startsWith('application/json'),415,'Envie JSON.');
  require(request.body,400,'Envie o corpo da solicitação.');
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (reader) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 32768) { await reader.cancel(); throw new HttpError(413,'Dados acima do limite.'); }
    chunks.push(value);
  }
  let body;
  try { body = JSON.parse(await new Blob(chunks).text()); } catch {}
  require(body && typeof body === 'object' && !Array.isArray(body),400,'JSON inválido.');
  return body;
}
function cookieToken(request) {
  const value = request.headers.get('cookie')?.split('; ').find(part=>part.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
  return /^[a-f0-9]{64}$/.test(value ?? '') ? value : null;
}
async function account(db, request) {
  const t = cookieToken(request);
  return t ? query(db,'SELECT a.* FROM accounts a JOIN sessions s ON a.wallet=s.wallet WHERE s.token=? AND s.expires>?',await digest(t),epoch()).first() : null;
}
function viewer(row) {
  return row && {wallet:row.wallet,email:row.email,emailVerified:!!row.email_verified,admin:!!row.is_admin,reviewer:!!row.is_reviewer};
}
function ownRecord(row) { return {...row,...JSON.parse(row.data),data:undefined}; }

async function authRoutes(path,request,env,user,body,language) {
  const { DB } = env;
  if (path === '/api/auth/challenge') {
    const wallet = walletOf(body.wallet), id=crypto.randomUUID(), issued=now(), expires=epoch()+300;
    const address = new URL(request.url).origin;
    const expiresAt=new Date(expires*1000).toISOString();
    const message = language==='en'
      ? 'Sign in to Atlas Vivo\n\nDomain: '+address+'\nWallet: '+wallet+'\nChallenge: '+id+'\nIssued: '+issued+'\nExpires: '+expiresAt
      : 'Entrar no Atlas Vivo\n\nDomínio: '+address+'\nCarteira: '+wallet+'\nDesafio: '+id+'\nEmitido: '+issued+'\nExpira: '+expiresAt;
    await DB.batch([
      query(DB,'DELETE FROM challenges WHERE expires<=?',epoch()),
      query(DB,'INSERT INTO challenges (id,wallet,message,expires) VALUES (?,?,?,?)',id,wallet,message,expires),
    ]);
    return json({id,message});
  }
  if (path === '/api/auth/connect') {
    require(UUID.test(body.id ?? '') && typeof body.signature==='string' && /^0x[a-f\d]{130}$/i.test(body.signature),400,'Assinatura inválida.');
    const challenge = await query(DB,'SELECT * FROM challenges WHERE id=? AND expires>?',body.id,epoch()).first();
    require(challenge,401,'Desafio expirado. Conecte a carteira novamente.');
    const verified = await verifyMessage({address:challenge.wallet,message:challenge.message,signature:body.signature}).catch(()=>false);
    require(verified,401,'Assinatura da carteira não confirmada.');
    const consumed = await query(DB,'DELETE FROM challenges WHERE id=? AND expires>? RETURNING id',body.id,epoch()).first();
    require(consumed,409,'Desafio já utilizado.');
    const t = token(), previous = cookieToken(request);
    const operations = [
      query(DB,'INSERT OR IGNORE INTO accounts (wallet,created) VALUES (?,?)',challenge.wallet,now()),
      query(DB,'DELETE FROM sessions WHERE expires<=?',epoch()),
      query(DB,'INSERT INTO sessions VALUES (?,?,?)',await digest(t),challenge.wallet,epoch()+86400),
    ];
    if (previous) operations.push(query(DB,'DELETE FROM sessions WHERE token=?',await digest(previous)));
    await DB.batch(operations);
    return json({user:viewer(await query(DB,'SELECT * FROM accounts WHERE wallet=?',challenge.wallet).first())},200,{'set-cookie':cookie(t,86400)});
  }
  if (path==='/api/auth/logout') {
    const t=cookieToken(request);
    if (t) await query(DB,'DELETE FROM sessions WHERE token=?',await digest(t)).run();
    return json({},200,{'set-cookie':cookie('',0)});
  }
  require(user,401,'Conecte sua carteira.');
  if (path==='/api/auth/email') {
    const email = emailOf(body.email);
    const platform = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
    // The WaaP response reaches this endpoint via the browser. Only the hosted
    // platform identity or a code delivered to the claimed inbox verifies it.
    require(!user.email_verified || user.email===email,409,'O e-mail confirmado já está vinculado a esta carteira.');
    if (email===env.ADMIN_EMAIL?.trim().toLowerCase() && email===platform && request.headers.get('oai-authenticated-user-id')) {
      const updated = await query(DB,`UPDATE accounts SET email=?,email_verified=1,is_admin=1 WHERE wallet=?
        AND NOT EXISTS(SELECT 1 FROM accounts WHERE wallet<>? AND (is_admin=1 OR (email=? AND email_verified=1))) RETURNING *`,
      email,user.wallet,user.wallet,email).first();
      require(updated,409,'A administração já está vinculada a outra carteira.');
      return json({user:viewer(updated)});
    }
    await DB.batch([
      query(DB,'UPDATE accounts SET email=? WHERE wallet=? AND email_verified=0',email,user.wallet),
      query(DB,'DELETE FROM email_codes WHERE wallet=? AND email<>?',user.wallet,email),
    ]);
    const account=await query(DB,'SELECT * FROM accounts WHERE wallet=?',user.wallet).first();
    return json({user:viewer(account),delivery:emailDeliveryMode(env,account)});
  }
  if (path==='/api/auth/email-code' || path==='/api/auth/resend') {
    require(user.email && !user.email_verified,409,'Você precisa de um e-mail pendente de confirmação.');
    return verificationReply(env,user.wallet,user.email,language);
  }
  if (path==='/api/auth/confirm') {
    require(typeof body.code==='string' && /^[a-f\d]{32}$/i.test(body.code.trim()),400,'Código de confirmação inválido.');
    const code = await digest(body.code.trim().toLowerCase());
    const updated = await query(DB,`UPDATE accounts SET email_verified=1 WHERE wallet=? AND email_verified=0
      AND EXISTS (SELECT 1 FROM email_codes c WHERE c.wallet=accounts.wallet AND c.email=accounts.email AND c.digest=? AND c.expires>?)
      AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.wallet<>accounts.wallet AND a.email=accounts.email AND a.email_verified=1)
      RETURNING *`, user.wallet,code,epoch()).first();
    require(updated,400,'Código inválido, expirado ou e-mail já confirmado.');
    await query(DB,'DELETE FROM email_codes WHERE wallet=?',user.wallet).run();
    return json({user:viewer(updated)});
  }
  return null;
}

async function publicRows(db, offset, take) {
  const {results} = await query(db,'SELECT id,data,updated,eas_uid FROM observations WHERE state=\'approved\' ORDER BY created DESC,id LIMIT ? OFFSET ?',take,offset).all();
  return results.map(row=>publicRecord(row,cell));
}
async function analytics(db) {
  const results = await analyticsQueries(db);
  const unpack = index => results[index].results;
  return {summary:unpack(0)[0],months:unpack(1),countries:unpack(2),protocols:unpack(3),cells:unpack(4)};
}
function analyticsQueries(db) {
  return db.batch([
    query(db,`SELECT COUNT(*) AS observations, COUNT(DISTINCT NULLIF(json_extract(data,'$.scientificName'),'')) AS taxa,
       COUNT(DISTINCT wallet) AS observers FROM observations WHERE state='approved'`),
    query(db,`SELECT substr(json_extract(data,'$.eventDate'),1,7) AS label,COUNT(*) AS quantity FROM observations
       WHERE state='approved' GROUP BY label ORDER BY label DESC LIMIT 12`),
    query(db,`SELECT json_extract(data,'$.countryCode') AS label,COUNT(*) AS quantity FROM observations
       WHERE state='approved' GROUP BY label ORDER BY quantity DESC,label LIMIT 20`),
    query(db,`SELECT CASE WHEN json_extract(data,'$.samplingProtocol')='Observação oportunística' THEN 'Oportunístico' ELSE 'Outro protocolo' END AS label,
       COUNT(*) AS quantity FROM observations WHERE state='approved' GROUP BY label`),
    query(db,`SELECT public_cell AS label,COUNT(*) AS quantity FROM observations
       WHERE state='approved' AND public_cell IS NOT NULL GROUP BY public_cell ORDER BY quantity DESC,label LIMIT 15`),
  ]);
}

async function route(request,env,language) {
  const {DB}=env, url=new URL(request.url), path=url.pathname, method=request.method;
  if (method==='GET' && ['/', '/en','/en/'].includes(path)) {
    const english=path!=='/';
    return new Response(english?englishPage:page,{headers:{...headers,'content-language':english?'en':'pt-BR','content-type':'text/html; charset=utf-8'}});
  }
  if (method==='GET' && ['/atlas.js','/atlas.en.js'].includes(path)) {
    return new Response(path==='/atlas.en.js'?englishBrowser:browser,{headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  }
  if (method==='GET' && path==='/atlas.css') return new Response(styles,{headers:{...headers,'content-type':'text/css; charset=utf-8'}});
  if (method==='GET' && path==='/wallet.js') return new Response(walletBundle,{headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  if (method==='GET' && path==='/serra.jpg') return new Response(photo,{headers:{...headers,'content-type':'image/jpeg','cache-control':'public, max-age=86400'}});
  if (method==='GET' && path==='/api/research/bahia-pixels/v1') {
    return Response.json({...pixelManifest,tiles:Object.keys(pixelTileIndex)},
      {headers:{...headers,'cache-control':'public, max-age=86400'}});
  }
  const pixelTile=path.match(/^\/api\/research\/bahia-pixels\/v1\/tile\/(\d+\/\d+\/\d+)$/);
  if (method==='GET' && pixelTile) {
    const tile=pixelTileIndex[pixelTile[1]];
    if (!tile) return new Response(null,{status:404,headers});
    const [offset,length]=tile;
    return new Response(pixelTiles.subarray(offset,offset+length),{
      headers:{...headers,'content-type':'application/octet-stream','cache-control':'public, max-age=604800'},
    });
  }
  if (method==='GET' && path==='/api/research/bahia/v1') {
    return Response.json(researchBahia,{headers:{...headers,'cache-control':'public, max-age=86400'}});
  }
  if (method==='GET' && path==='/api/research/brazil/v1') {
    return Response.json(researchBrazil,{headers:{...headers,'cache-control':'public, max-age=86400'}});
  }
  if (method==='GET' && path==='/api/research/atlas/v1') {
    return Response.json(researchAtlas,{headers:{...headers,'cache-control':'public, max-age=86400'}});
  }
  if (method==='GET' && ['/api/research/data','/api/research/data/v2'].includes(path)) {
    return Response.json({...researchSnapshot,context:researchContext,geography:researchGeography},{headers:{...headers,'cache-control':'public, max-age=3600'}});
  }
  require(path.startsWith('/api/'),404,'Página não encontrada.');
  require(DB,503,'Banco indisponível.');
  // This fixed-action endpoint can only run the owner-enabled, bounded Sepolia
  // payout. It accepts no caller-supplied addresses, values or transaction data.
  if (path==='/api/sponsorship/weekly' && method==='POST') return json(await chainCall(()=>runSponsorship(env)));
  const user=await account(DB,request);
  if (method==='GET') return getRoute(path,url,env,user,request,language);
  require(method==='POST',405,'Método indisponível.');
  require(request.headers.get('origin')===url.origin,403,'Origem inválida.');
  const body=await read(request);
  if (path.startsWith('/api/auth/')) {
    const response = await authRoutes(path,request,env,user,body,language);
    if (response) return response;
  }
  require(user,401,'Conecte sua carteira para continuar.');
  if (path==='/api/observations') return saveObservation(DB,user,body);
  if (path==='/api/badge/request') return requestBadge(DB,user,body);
  if (path==='/api/admin/review') {
    require(user.is_admin || user.is_reviewer,403,'Permissão de revisão necessária.');
    return review(DB,user,body);
  }
  if (path.startsWith('/api/admin/chain/') && body.key==='review' && ['/plan','/confirm'].some(s=>path.endsWith(s))) {
    require(user.is_admin || user.is_reviewer,403,'Permissão de revisão necessária.');
    return chainAction(path,env,user,body);
  }
  require(user.is_admin,403,'Acesso administrativo restrito.');
  if (path==='/api/admin/sponsorship') return json(await chainCall(()=>sponsorAction(env,body)));
  if (path==='/api/admin/wallet-event') {
    require(['connect','prepare','sign'].includes(body.phase) &&
      ['expired','funds','rejected','pending','unavailable','network_missing','other'].includes(body.reason),400,'Evento inválido.');
    console.info('Wallet event',body.phase,body.reason);
    return json({});
  }
  if (path==='/api/admin/email') return issueCode(DB,body);
  if (path==='/api/admin/reviewer') {
    require(typeof body.enabled==='boolean',400,'Permissão inválida.');
    const reviewer=await query(DB,'UPDATE accounts SET is_reviewer=? WHERE wallet=? AND is_admin=0 AND email_verified=1 RETURNING wallet',
      Number(body.enabled),walletOf(body.wallet)).first();
    require(reviewer,404,'Conta confirmada não encontrada.');
    return json({});
  }
  if (path.startsWith('/api/admin/chain/')) return chainAction(path,env,user,body);
  throw new HttpError(404,'Operação não encontrada.');
}

async function getRoute(path,url,env,user,request,language) {
  const {DB}=env;
  if (path==='/api/session') return json({user:viewer(user),automaticEmail:!!resendConfig(env),delivery:emailDeliveryMode(env,user),
    bootstrap: !!env.ADMIN_EMAIL && env.ADMIN_EMAIL.toLowerCase()===request.headers.get('oai-authenticated-user-email')?.toLowerCase()});
  if (path==='/api/explore') {
    const page=Math.min(100000,Math.max(0,Number.parseInt(url.searchParams.get('page') ?? '0',10)||0));
    const [rows,stats] = await Promise.all([publicRows(DB,page*24,25),analytics(DB)]);
    const protocols=stats.protocols.map(row=>({...row,label:translated(language,row.label)}));
    return json({...stats,protocols,records:rows.slice(0,24).map(row=>exportRecord(language,row)),more:rows.length>24});
  }
  if (path==='/api/metadata') {
    const t = text=>translated(language,text);
    return json({
      project:{title:'Atlas Vivo',description:t('Registros cidadãos de biodiversidade'),language},
      dataset:{title:t('Observações revisadas do Atlas Vivo'),license:'https://creativecommons.org/licenses/by/4.0/',
        format:'text/csv',download:'/api/darwin-core.csv'+(language==='en'?'?lang=en':''),
        quality:t('Revisão humana, com retorno aos observadores'),sampling:t('Observação oportunística por padrão'),
        privacy:t('Coordenadas e evidências restritas')},
      observation:{standard:'https://dwc.tdwg.org/terms/',basisOfRecord:'HumanObservation'},
    },200,{'content-language':language,'vary':'X-Atlas-Language'});
  }
  if (path==='/api/darwin-core.csv') {
    const rows=await publicRows(DB,0,10001);
    require(rows.length<=10000,422,'O conjunto excede o limite desta exportação.');
    return new Response(csv(rows.map(row=>exportRecord(language,row))),{headers:{...headers,'content-language':language,vary:'X-Atlas-Language','content-type':'text/csv; charset=utf-8',
      'content-disposition':'attachment; filename="atlas-vivo-darwin-core.csv"'}});
  }
  if (path==='/api/mine') {
    require(user,401,'Conecte sua carteira para acessar seus registros.');
    const [rows,badge] = await DB.batch([
      query(DB,'SELECT * FROM observations WHERE wallet=? ORDER BY created DESC LIMIT 100',user.wallet),
      query(DB,'SELECT * FROM badges WHERE wallet=?',user.wallet),
    ]);
    return json({records:rows.results.map(ownRecord),badge:badge.results[0] ?? null});
  }
  if (path==='/api/admin/sponsorship') {
    require(user?.is_admin,403,'Acesso administrativo restrito.');
    return json(await chainCall(()=>sponsorStatus(env)));
  }
  if (path==='/api/admin') {
    require(user?.is_admin || user?.is_reviewer,403,'Acesso administrativo restrito.');
    const {results:observations}=await query(DB,`SELECT * FROM observations
      WHERE (state='pending' AND wallet<>?) OR (state='approved' AND eas_uid IS NULL AND reviewed_by=?)
      ORDER BY (state='pending') DESC, created ASC LIMIT 100`,user.wallet,user.wallet).all();
    if (!user.is_admin) return json({records:observations.map(ownRecord),emails:[],reviewers:[],badges:[]});
    const [emails,reviewers,badges,settings] = await DB.batch([
      query(DB,'SELECT wallet,email FROM accounts WHERE is_test=0 AND email IS NOT NULL AND email_verified=0 AND email<>? ORDER BY created LIMIT 100',env.ADMIN_EMAIL ?? ''),
      query(DB,'SELECT wallet,email,is_reviewer FROM accounts WHERE email_verified=1 AND is_admin=0 ORDER BY is_reviewer DESC,created LIMIT 100'),
      query(DB,`SELECT * FROM badges WHERE state='pending' OR (state='withdrawn' AND eas_uid IS NOT NULL) ORDER BY updated LIMIT 100`),
      query(DB,`SELECT key,value FROM settings WHERE key IN ('review','badge')`),
    ]);
    return json({records:observations.map(ownRecord),emails:emails.results,reviewers:reviewers.results,badges:badges.results,
      schemas:Object.fromEntries(settings.results.map(x=>[x.key,x.value]))});
  }
  throw new HttpError(404,'Página não encontrada.');
}

async function saveObservation(db,user,body) {
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(new Date());
  const data=JSON.stringify(normalize(body,day));
  if (body.id) {
    require(UUID.test(body.id) && Number.isInteger(body.revision),400,'Revisão inválida.');
    const row=await query(db,`UPDATE observations SET data=?,state='pending',updated=?,revision=revision+1
      WHERE id=? AND wallet=? AND state<>'approved' AND revision=? RETURNING id`,data,now(),body.id,user.wallet,body.revision).first();
    require(row,409,'O registro foi atualizado. Recarregue antes de editar.');
    return json(row);
  }
  const id=crypto.randomUUID(), date=now();
  await query(db,'INSERT INTO observations (id,wallet,data,created,updated) VALUES (?,?,?,?,?)',id,user.wallet,data,date,date).run();
  return json({id},201);
}

async function review(db,user,body) {
  const {id,revision,action}=body;
  require(UUID.test(id ?? '') && Number.isInteger(revision) && ['approved','changes'].includes(action),400,'Parecer inválido.');
  const feedback=typeof body.feedback==='string' ? body.feedback.trim() : '';
  require(feedback.length<=1800 && (action!=='changes' || feedback.length>=5),400,'Informe o motivo do pedido de ajustes.');
  const pending=await query(db,`SELECT data FROM observations WHERE id=? AND revision=? AND state='pending' AND wallet<>?`,
    id,revision,user.wallet).first();
  require(pending,409,'Registro atualizado ou de sua autoria. A revisão exige outra pessoa.');
  const data=JSON.parse(pending.data);
  const publicCell=action==='approved' && body.protect!==true && !data.sensitive && data.decimalLatitude!==null
    ? cell(data.decimalLongitude,data.decimalLatitude) : null;
  const result=await query(db,`UPDATE observations SET state=?,feedback=?,reviewed_by=?,reviewed_at=?,updated=?,public_cell=?,
    data=CASE WHEN ?=1 THEN json_set(data,'$.sensitive',json('true')) ELSE data END, revision=revision+1
    WHERE id=? AND revision=? AND state='pending' AND wallet<>? RETURNING id`,
    action,feedback,user.wallet,now(),now(),publicCell,Number(body.protect===true),id,revision,user.wallet).first();
  require(result,409,'Registro atualizado ou de sua autoria. A revisão exige outra pessoa.');
  return json(result);
}

async function createEmailCode(db,wallet,email) {
  const code=token().slice(0,32);
  const result=await query(db,`INSERT INTO email_codes (wallet,email,digest,expires)
    SELECT wallet,email,?,? FROM accounts WHERE wallet=? AND email=? AND email_verified=0
    ON CONFLICT(wallet) DO UPDATE SET email=excluded.email,digest=excluded.digest,expires=excluded.expires
    RETURNING wallet`,await digest(code),epoch()+86400,wallet,email).first();
  return result ? code : null;
}

async function issueCode(db,body) {
  const wallet=walletOf(body.wallet);
  const target=await query(db,'SELECT email FROM accounts WHERE wallet=? AND email_verified=0 AND email IS NOT NULL',wallet).first();
  require(target,404,'Solicitação em aberto não encontrada.');
  const code=await createEmailCode(db,wallet,target.email);
  require(code,409,'A solicitação mudou.');
  return json({code,email:target.email});
}

function emailDeliveryMode(env,account) {
  if (!account?.email || account.email_verified) return null;
  if (account.email===env.ADMIN_EMAIL?.trim().toLowerCase()) return 'admin';
  return resendConfig(env) ? 'ready' : 'manual';
}

async function verificationReply(env,wallet,email,language) {
  const {DB}=env;
  const account=await query(DB,'SELECT * FROM accounts WHERE wallet=?',wallet).first();
  const config=resendConfig(env);
  let delivery=emailDeliveryMode(env,account);
  if (account.email_verified) return json({user:viewer(account)});
  require(account.email===email,409,'O endereço mudou. Confira os dados da conta.');
  if (delivery==='ready' && config) {
    const date=epoch(), recent=date-86400, requestId=crypto.randomUUID(), recipientHash=await digest(email);
    await query(DB,'DELETE FROM email_delivery WHERE requested_at<=?',recent).run();
    const reservation=await query(DB,`INSERT INTO email_delivery (id,wallet,recipient_hash,requested_at)
      SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM email_delivery WHERE wallet=? AND requested_at>?)
        AND (SELECT COUNT(*) FROM email_delivery WHERE wallet=? AND requested_at>?)<5
        AND (SELECT COUNT(*) FROM email_delivery WHERE recipient_hash=? AND requested_at>?)<5
        AND (SELECT COUNT(*) FROM email_delivery WHERE requested_at>?)<100
      RETURNING id`,requestId,wallet,recipientHash,date,wallet,date-60,wallet,recent,recipientHash,recent,recent).first();
    if (!reservation) delivery='limited';
    else {
      const code=await createEmailCode(DB,wallet,email);
      require(code,409,'A solicitação mudou. Confira os dados da conta.');
      delivery=await sendVerification(config,email,code,requestId,language);
    }
  }
  return json({user:viewer(account),delivery});
}

async function requestBadge(db,user,body) {
  require(user.email_verified,403,'Confirme seu e-mail para solicitar o selo.');
  if (body.consent===false) {
    await query(db,`UPDATE badges SET state='withdrawn',updated=? WHERE wallet=? AND state<>'withdrawn'`,now(),user.wallet).run();
    return json({});
  }
  require(body.consent===true,400,'Confirme a publicação da carteira na Sepolia.');
  const approved=await query(db,`SELECT id FROM observations WHERE wallet=? AND state='approved' LIMIT 1`,user.wallet).first();
  require(approved,409,'O selo fica disponível depois que uma observação for aprovada.');
  const result=await query(db,`INSERT INTO badges (wallet,consent_id,updated) VALUES (?,?,?)
    ON CONFLICT(wallet) DO UPDATE SET state='pending',consent_id=excluded.consent_id,updated=excluded.updated
    WHERE badges.state='withdrawn' AND badges.eas_uid IS NULL RETURNING wallet`,user.wallet,crypto.randomUUID(),now()).first();
  require(result,409,'Já existe uma solicitação ou uma revogação pendente.');
  return json({});
}

async function chainAction(path,env,user,body) {
  const {DB}=env, client=rpc(env.SEPOLIA_RPC_URL), operation=path.split('/').at(-1), {key}=body;
  require(['review','badge'].includes(key),400,'Esquema inválido.');
  if (operation==='schema-plan') {
    if (await isRegistered(client,key).catch(()=>false)) {
      await query(DB,'INSERT OR REPLACE INTO settings VALUES (?,?)',key,schemaUID(key)).run();
      return json({uid:schemaUID(key)});
    }
    return json(registration(key));
  }
  if (operation==='schema-confirm') {
    if (!await chainCall(()=>isRegistered(client,key))) {
      if (hashPattern.test(body.hash ?? '')) {
        const receipt=await client.getTransactionReceipt({hash:body.hash}).catch(()=>null);
        require(receipt?.status!=='reverted',422,'A transação foi revertida. Você pode tentar novamente.');
      }
      throw new HttpError(409,'Esquema ainda ausente na Sepolia. Confira novamente em alguns segundos.');
    }
    await query(DB,'INSERT OR REPLACE INTO settings VALUES (?,?)',key,schemaUID(key)).run();
    return json({uid:schemaUID(key)});
  }
  const configured=await query(DB,'SELECT value FROM settings WHERE key=?',key).first();
  require(configured,409,'Registre ou confira o esquema Sepolia primeiro.');
  if (key==='review') require(UUID.test(body.id ?? ''),400,'Observação inválida.');
  const row = key==='review'
    ? await query(DB,`SELECT * FROM observations WHERE id=? AND reviewed_by=? AND state='approved'`,body.id,user.wallet).first()
    : await query(DB,'SELECT * FROM badges WHERE wallet=?',walletOf(body.wallet)).first();
  require(row,404,'Registro elegível não encontrado.');
  const recipient = key==='review' ? '0x0000000000000000000000000000000000000000' : row.wallet;
  const claim = key==='review' ? await digest(JSON.stringify({...publicRecord(row,cell),easUID:null})) : row.consent_id;
  const uid = row.eas_uid;
  if (operation.startsWith('revoke')) {
    require(key==='badge' && row.state==='withdrawn' && uid && row.issuer===user.wallet,409,'Revogação indisponível.');
    if (operation==='revoke-plan') return json(revocation(key,uid));
    require(operation==='revoke-confirm' && await chainCall(()=>isRevoked(client,uid,key,user.wallet,recipient,claim)),409,'Revogação ainda não confirmada.');
    await query(DB,'UPDATE badges SET eas_uid=NULL,issuer=NULL,updated=? WHERE wallet=? AND eas_uid=?',now(),row.wallet,uid).run();
    return json({});
  }
  if (uid && operation==='confirm') return json({uid});
  require(!uid,409,'Atestação já vinculada.');
  if (operation==='plan') {
    require(key!=='badge' || row.state==='pending',409,'O consentimento foi retirado.');
    return json(attestation(key,recipient,claim));
  }
  require(operation==='confirm' && typeof body.hash==='string' && hashPattern.test(body.hash),400,'Informe o hash da transação Sepolia.');
  const verified=await chainCall(()=>verifyAttestation(client,body.hash,key,user.wallet,recipient,claim));
  require(verified,422,'A transação não corresponde à solicitação.');
  if (key==='review') {
    await query(DB,'UPDATE observations SET eas_uid=? WHERE id=? AND eas_uid IS NULL',verified,row.id).run();
  } else {
    await query(DB,`UPDATE badges SET eas_uid=?,issuer=?,state=CASE WHEN state='pending' THEN 'issued' ELSE state END,updated=?
      WHERE wallet=? AND consent_id=? AND eas_uid IS NULL`,verified,user.wallet,now(),row.wallet,row.consent_id).run();
  }
  return json({uid:verified});
}
async function chainCall(run) {
  try { return await run(); }
  catch (error) { if (error instanceof SponsorError) throw error; throw new HttpError(409,'A Sepolia ainda não confirmou a operação ou o RPC está indisponível. Confira novamente.'); }
}

export default {
  async fetch(request,env) {
    const language=requestLanguage(request);
    try { return await route(request,env,language); }
    catch (error) {
      if (error instanceof InputError) return json({error:translated(language,error.message)},400);
      if (error instanceof HttpError || error instanceof SponsorError) return json({error:translated(language,error.message)},error.status);
      console.error('Atlas request failed:',error.name,error.code ?? '');
      return json({error:translated(language,'Ocorreu um erro ao processar a solicitação.')},500);
    }
  }
};
