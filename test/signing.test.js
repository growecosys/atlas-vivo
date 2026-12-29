import assert from 'node:assert/strict';
import test from 'node:test';
import {connectExternal,injectedChoices,sepoliaId,sepoliaSigner,walletIssue} from '../src/signing.js';

const account='0x'+'a'.repeat(40);
const second='0x'+'b'.repeat(40);
const hash='0x'+'c'.repeat(64);

test('external connection requests wallet consent before network reads',async()=>{
  const calls=[];
  const provider={request:async ({method})=>{
    calls.push(method);
    return method==='eth_chainId'?'0x1':[account];
  }};
  const connection=connectExternal(provider);
  assert.deepEqual(calls,['eth_requestAccounts']);
  assert.deepEqual(await connection,{account,chain:'0x1'});
});

test('detects announced, legacy and late-injected wallets without duplicates',()=>{
  const meta={isMetaMask:true,request(){}};
  const rabby={isRabby:true,request(){}};
  const map=new Map([['meta',{id:'meta',name:'MetaMask',provider:meta}]]);
  assert.equal(injectedChoices({},new Map()).length,0);
  assert.deepEqual(injectedChoices({ethereum:{providers:[meta,rabby]}},map).map(x=>x.name),['MetaMask','Rabby']);
});

test('Sepolia signing adds an unknown network, respects the selected owner and rechecks the account',async()=>{
  const calls=[];
  let chain='0x1', selected=account;
  const provider={request:async ({method,params})=>{
    calls.push({method,params});
    if (method==='eth_accounts') return [selected];
    if (method==='eth_chainId') return chain;
    if (method==='wallet_switchEthereumChain') throw {code:-32603,data:{originalError:{code:4902}}};
    if (method==='wallet_addEthereumChain') chain=sepoliaId;
    if (method==='eth_sendTransaction') return hash;
  }};
  const send=await sepoliaSigner(provider,account,true);
  await assert.rejects(send({from:second,to:second}),/proprietária/);
  assert.equal(await send({to:second,value:'0x1'}),hash);
  assert.equal(calls.filter(x=>x.method==='wallet_switchEthereumChain').length,1);
  assert.deepEqual(calls.find(x=>x.method==='eth_sendTransaction').params,[{from:account,to:second,value:'0x1'}]);
  selected=second;
  await assert.rejects(send({to:second}),/conta ou a rede mudou/);
  assert.equal(walletIssue({code:-32002}),'pending');
  assert.equal(walletIssue(new Error('prepared transaction has expired')),'expired');
});
