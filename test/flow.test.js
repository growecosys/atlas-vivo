import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts';
import {encodeEventTopics, parseAbi, zeroAddress, zeroHash} from 'viem';
import worker from '../dist/server/index.js';
import {atlas_cell} from '../dist/generated/burin.js';
import {localDB} from '../scripts/local-db.mjs';
import {EAS, proofData, schemaUID, verifyAttestation} from '../src/eas.js';

const origin='https://atlas.test';
const adminEmail='admin@example.test';
const identity=()=>privateKeyToAccount(generatePrivateKey());

function fixture(config={}) {
  const env={DB:localDB(),ADMIN_EMAIL:adminEmail,...config};
  const req=(path,{body,cookie,admin,originOverride}={})=>{
    const headers={...cookie&&{cookie}};
    if(admin) Object.assign(headers,{'oai-authenticated-user-email':adminEmail,'oai-authenticated-user-id':'trusted-subject'});
    if(body!==undefined) Object.assign(headers,{origin:originOverride ?? origin,'content-type':'application/json'});
    return worker.fetch(new Request(origin+path,{headers,method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body)}),env);
  };
  const post=(path,body,cookie,admin=false)=>req('/api'+path,{body,cookie,admin});
  const signIn=async account=>{
    const r=await post('/auth/challenge',{wallet:account.address});
    assert.equal(r.status,200);
    const {id,message}=await r.json();
    const signature=await account.signMessage({message});
    const connected=await post('/auth/connect',{id,signature});
    assert.equal(connected.status,200);
    assert.equal((await post('/auth/connect',{id,signature})).status,401);
    const setCookie=connected.headers.get('set-cookie');
    assert.match(setCookie,/HttpOnly; Secure/);
    return setCookie.split(';')[0];
  };
  return {req,post,signIn};
}

test('signed sessions, verified admin, review, privacy, export and badges',async()=>{
  const {req,post,signIn}=fixture();
  const person=identity(), operator=identity(), reviewer=identity();
  const personCookie=await signIn(person), adminCookie=await signIn(operator), reviewerCookie=await signIn(reviewer);
  assert.equal((await req('/api/admin',{cookie:personCookie})).status,403);
  assert.equal((await req('/api/observations',{cookie:personCookie,body:{},originOverride:'https://invalid.test'})).status,403);
  assert.equal((await (await post('/auth/email',{email:adminEmail},personCookie)).json()).user.admin,false);
  const bootstrap=await post('/auth/email',{email:adminEmail},adminCookie,true);
  assert.deepEqual((await bootstrap.json()).user,{wallet:operator.address.toLowerCase(),email:adminEmail,emailVerified:true,admin:true,reviewer:false});
  assert.equal((await post('/auth/email',{email:adminEmail},personCookie,true)).status,409);
  for(const [account,cookie,email] of [[person,personCookie,'person@example.test'],[reviewer,reviewerCookie,'reviewer@example.test']]) {
    await post('/auth/email',{email},cookie);
    assert.equal((await post('/auth/confirm',{code:'c'.repeat(32)},cookie)).status,400);
    const response=await post('/admin/email',{wallet:account.address},adminCookie);
    assert.equal(response.status,200);
    const {code}=await response.json();
    assert.equal((await post('/auth/confirm',{code},cookie)).status,200);
    assert.equal((await post('/auth/confirm',{code},cookie)).status,400);
  }
  assert.equal((await post('/admin/reviewer',{wallet:reviewer.address,enabled:true},adminCookie)).status,200);
  assert.equal((await post('/admin/email',{wallet:person.address},reviewerCookie)).status,403);
  const observation={eventDate:'2026-05-12',scientificName:'Turdus rufiventris',countryCode:'BR',
    stateProvince:'Bahia',locality:'localização restrita',decimalLatitude:-14.7,decimalLongitude:-39.01,
    coordinateUncertaintyInMeters:60,associatedMedia:'https://example.test/private.jpg',occurrenceRemarks:'nota restrita',consent:true,sensitive:false};
  assert.equal((await post('/observations',{...observation,eventDate:'2024-02-30'},personCookie)).status,400);
  assert.equal((await post('/observations',{...observation,decimalLongitude:''},personCookie)).status,400);
  const submitted=await post('/observations',observation,personCookie);
  assert.equal(submitted.status,201);
  const {id}=await submitted.json();
  assert.equal((await (await req('/api/explore')).json()).records.length,0);
  const changes=await post('/admin/review',{id,revision:0,action:'changes',feedback:'Confira a identificação.'},reviewerCookie);
  assert.equal(changes.status,200);
  const own=await (await req('/api/mine',{cookie:personCookie})).json();
  assert.equal(own.records[0].state,'changes');
  assert.equal(own.records[0].feedback,'Confira a identificação.');
  assert.equal((await post('/observations',{...observation,id,revision:0},personCookie)).status,409);
  assert.equal((await post('/observations',{...observation,id,revision:1},personCookie)).status,200);
  assert.equal((await post('/admin/review',{id,revision:2,action:'approved',protect:true},reviewerCookie)).status,200);
  const {records,summary}=await (await req('/api/explore')).json();
  assert.equal(summary.observations,1);
  assert.equal(records[0].eventDate,'2026-05');
  assert.equal(records[0].basisOfRecord,'HumanObservation');
  for(const k of ['stateProvince','locality','decimalLatitude','decimalLongitude','occurrenceRemarks','associatedMedia']) assert.equal(records[0][k],'');
  assert.equal(records[0].cell,null);
  const csv=await (await req('/api/darwin-core.csv')).text();
  assert.match(csv,/^occurrenceID,basisOfRecord,eventDate/);
  assert.doesNotMatch(csv,/14\.7|Bahia|private\.jpg|nota restrita|@example/);
  assert.equal((await post('/badge/request',{consent:true},personCookie)).status,200);
  assert.equal((await post('/badge/request',{consent:true},personCookie)).status,409);
  assert.equal((await post('/badge/request',{consent:false},personCookie)).status,200);
  assert.equal((await post('/auth/logout',{},personCookie)).status,200);
  assert.equal((await req('/api/mine',{cookie:personCookie})).status,401);
});

test('Resend sends the code server-side, limits resends and preserves admin activation',async t=>{
  const payloads=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://api.resend.com/emails');
    assert.equal(options.headers.Authorization,'Bearer mock-key');
    assert.match(options.headers['Idempotency-Key'],/^atlas-vivo\/verify\//);
    const payload=JSON.parse(options.body);
    payloads.push(payload);
    if (payload.to[0]==='sender@example.test')
      return Response.json({name:'validation_error',message:'The domain is not verified.'},{status:403});
    if (payload.to[0]==='failed@example.test')
      return Response.json({name:'rate_limit_exceeded'},{status:429});
    return Response.json({id:'mail-id'});
  });

  const {post,req,signIn}=fixture({'resend-api':'mock-key',RESEND_FROM_EMAIL:'Atlas Vivo <atlas@example.test>'});
  const person=await signIn(identity()), operator=await signIn(identity()), failed=await signIn(identity());
  assert.equal((await (await req('/api/session')).json()).automaticEmail,true);
  assert.equal((await post('/auth/email-code',{})).status,401);
  assert.equal((await (await post('/auth/email',{email:adminEmail},person)).json()).delivery,'admin');
  assert.equal((await (await req('/api/session',{cookie:person})).json()).delivery,'admin');
  assert.equal((await (await post('/auth/email-code',{},person)).json()).delivery,'admin');
  assert.equal((await (await post('/auth/email',{email:adminEmail},operator,true)).json()).user.admin,true);
  assert.equal(payloads.length,0);
  assert.equal((await (await post('/auth/email',{email:'person@example.test'},person)).json()).delivery,'ready');
  assert.equal((await (await req('/api/session',{cookie:person})).json()).delivery,'ready');
  assert.equal(payloads.length,0);
  const [first,second]=await Promise.all([1,2].map(()=>post('/auth/email-code',{},person).then(r=>r.json())));
  assert.deepEqual([first.delivery,second.delivery].sort(),['limited','sent']);
  assert.equal(payloads.length,1);
  assert.equal(payloads[0].from,'Atlas Vivo <atlas@example.test>');
  assert.deepEqual(payloads[0].to,['person@example.test']);
  const code=payloads[0].text.match(/\b[a-f\d]{32}\b/)[0];
  assert.ok(!JSON.stringify(first).includes(code));
  assert.ok(!JSON.stringify(second).includes(code));
  assert.equal((await (await post('/auth/resend',{},person)).json()).delivery,'limited');
  assert.equal((await (await post('/auth/confirm',{code},person)).json()).user.emailVerified,true);
  assert.equal((await post('/auth/resend',{},person)).status,409);
  await post('/auth/email',{email:'failed@example.test'},failed);
  const rejected=await (await post('/auth/email-code',{},failed)).json();
  assert.equal(rejected.delivery,'failed');
  assert.equal(rejected.user.emailVerified,false);
  const sender=await signIn(identity());
  await post('/auth/email',{email:'sender@example.test'},sender);
  assert.equal((await (await post('/auth/email-code',{},sender)).json()).delivery,'sender');
  assert.equal(payloads.length,3);
});

test('compiled Burin agrees with the original WASM for spatial samples',async()=>{
  const wasm=await WebAssembly.instantiate(readFileSync(new URL('../geo/burin.wasm',import.meta.url)));
  for(const [lat,lon] of [[-14.78,-39.04],[-23.5,-46.6],[0,0],[-89,179],[89,-179],[-90,-180],[90,180]]) {
    const expected=wasm.instance.exports.atlas_cell(lon,lat);
    assert.ok(expected>=6561 && expected<10935);
    assert.equal(atlas_cell(lon,lat),expected);
  }
});

test('EAS rejects altered recipient or commitment',async()=>{
  const signer=identity().address.toLowerCase(), id='statement', uid='0x'+'a'.repeat(64);
  const schema=schemaUID('review');
  const abi=parseAbi(['event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schema)']);
  const receipt={status:'success',from:signer,logs:[{address:EAS,topics:encodeEventTopics({
    abi,eventName:'Attested',args:{recipient:zeroAddress,attester:signer,schema},
  }),data:uid}]};
  const data={uid,schema,attester:signer,recipient:zeroAddress,data:proofData('review',id),refUID:zeroHash,expirationTime:0n,revocable:true,revocationTime:0n};
  const client={getTransactionReceipt:async()=>receipt,readContract:async()=>data};
  assert.equal(await verifyAttestation(client,zeroHash,'review',signer,zeroAddress,id),uid);
  assert.equal(await verifyAttestation(client,zeroHash,'review',signer,signer,id),null);
  assert.equal(await verifyAttestation(client,zeroHash,'review',signer,zeroAddress,'changed'),null);
});
