import {createWalletClient,encodeDeployData,encodeFunctionData,formatEther,http,keccak256,parseEther,toHex} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {sepolia} from 'viem/chains';
import {rpc} from './eas.js';
import compiled from './sponsor.generated.js';

const {abi,bytecode,runtime}=compiled;
const runnerFor = env => env.SPONSOR_RUNNER_KEY ? privateKeyToAccount(env.SPONSOR_RUNNER_KEY) : null;
const get = (db,key) => db.prepare('SELECT value FROM settings WHERE key=?').bind(key).first();
const dbAddress = async db => (await get(db,'sponsor_contract'))?.value;
const contract = address => ({address,abi});
const same = (a,b) => a?.toLowerCase()===b?.toLowerCase();
const runnerURL = 'https://ethereum-sepolia-rpc.publicnode.com';
const read = (client,address,functionName) => client.readContract({...contract(address),functionName});
const data = (functionName,args=[]) => encodeFunctionData({abi,functionName,args});
const deployData = runner => encodeDeployData({abi,bytecode,args:[runner]});

export class SponsorError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
function ensure(valid,status,message) { if (!valid) throw new SponsorError(status,message); }

async function eligible(db) {
  const {results}=await db.prepare(
    'SELECT wallet FROM (SELECT wallet,email_verified FROM accounts WHERE is_test=0 ORDER BY created,wallet LIMIT 100) WHERE email_verified=1'
  ).bind().all();
  return results.map(row=>row.wallet);
}

export async function sponsorStatus(env) {
  const address=await dbAddress(env.DB);
  const wallets=await eligible(env.DB);
  const runner=runnerFor(env)?.address ?? null;
  if (!address) return {address:null,runner,eligible:wallets.length};
  const client=rpc(env.SEPOLIA_RPC_URL);
  const [owner,cohort,enabled,balance,runnerBalance,due]=await Promise.all([
    read(client,address,'owner'),read(client,address,'cohort'),read(client,address,'enabled'),
    client.getBalance({address}),runner ? client.getBalance({address:runner}) : 0n,read(client,address,'dueCount'),
  ]);
  return {address,runner,owner,enabled,balance:formatEther(balance),runnerBalance:formatEther(runnerBalance),
    enrolled:cohort.length,eligible:wallets.length,due:Number(due)};
}

export async function sponsorAction(env,body) {
  const {operation}=body, runner=runnerFor(env), db=env.DB;
  const client=rpc(env.SEPOLIA_RPC_URL), address=await dbAddress(db);
  if (operation==='deploy' || operation==='bind') {
    ensure(runner,503,'A carteira da automação ainda precisa ser configurada.');
    ensure(!address,409,'Já existe um contrato vinculado ao Atlas Vivo.');
    if (operation==='deploy') return {data:deployData(runner.address)};
    const hash=body.hash;
    ensure(typeof hash==='string' && /^0x[a-f\d]{64}$/i.test(hash),400,'Informe o hash da implantação na Sepolia.');
    const [receipt,tx]=await Promise.all([client.getTransactionReceipt({hash}),client.getTransaction({hash})]);
    ensure(receipt.status==='success' && receipt.contractAddress && tx.to===null && same(tx.input,deployData(runner.address)),
      422,'A transação não corresponde à implantação do contrato Atlas Vivo.');
    const deployed=receipt.contractAddress;
    const [code,owner,appointed]=await Promise.all([
      client.getCode({address:deployed}),read(client,deployed,'owner'),read(client,deployed,'runner'),
    ]);
    ensure(same(code,runtime) && same(owner,tx.from) && same(appointed,runner.address),422,'O contrato ou suas permissões são inválidos.');
    const saved=await db.prepare("INSERT OR IGNORE INTO settings VALUES ('sponsor_contract',?) RETURNING value").bind(deployed).first();
    ensure(saved || same(await dbAddress(db),deployed),409,'Já existe um contrato vinculado ao Atlas Vivo.');
    return {address:deployed};
  }
  ensure(address,409,'Implante e vincule o contrato primeiro.');
  if (operation==='fund' || operation==='fund-runner') {
    ensure(typeof body.amount==='string' && /^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(body.amount) && body.amount.length<=27,
      400,'Informe o valor em ETH Sepolia.');
    const amount=parseEther(body.amount);
    ensure(amount>0n,400,'O valor deve ser maior que zero.');
    const to=operation==='fund' ? address : await read(client,address,'runner');
    return {to,value:toHex(amount)};
  }
  const owner=await read(client,address,'owner');
  if (operation==='enroll') {
    const existing=new Set((await read(client,address,'cohort')).map(wallet=>wallet.toLowerCase()));
    const pending=(await eligible(db)).filter(wallet=>!existing.has(wallet)).slice(0,100-existing.size);
    ensure(pending.length,409,'Não há carteiras confirmadas para adicionar.');
    return {to:address,from:owner,data:data('enroll',[pending])};
  }
  if (operation==='enable' || operation==='pause') return {to:address,from:owner,data:data('setEnabled',[operation==='enable'])};
  if (operation==='withdraw') return {to:address,from:owner,data:data('withdraw')};
  throw new SponsorError(404,'Operação de patrocínio desconhecida.');
}

export async function runSponsorship(env) {
  const address=await dbAddress(env.DB);
  if (!address) return {status:'awaiting_contract'};
  const runner=runnerFor(env);
  if (!runner) return {status:'awaiting_runner'};
  const url=env.SEPOLIA_RPC_URL || runnerURL, client=rpc(url);
  if (!await get(env.DB,'sponsor_tx') && !await read(client,address,'dueCount')) return {status:'nothing_due'};

  const date=Math.floor(Date.now()/1000), lease=String(date+180);
  const locked=await env.DB.prepare(`INSERT INTO settings VALUES ('sponsor_lease',?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(settings.value AS INTEGER)<=? RETURNING value`)
    .bind(lease,date).first();
  if (!locked) return {status:'already_running'};

  try {
    return await submitRound(env.DB,client,url,address,runner);
  } finally {
    await env.DB.prepare("DELETE FROM settings WHERE key='sponsor_lease' AND value=?").bind(lease).run();
  }
}

async function submitRound(db,client,url,address,runner) {
  const saved=await get(db,'sponsor_tx');
  if (saved?.value) {
    const {hash,nonce,serializedTransaction}=JSON.parse(saved.value);
    const receipt=await client.getTransactionReceipt({hash}).catch(error=>{
      if (error.name==='TransactionReceiptNotFoundError') return null;
      throw error;
    });
    if (!receipt && await client.getTransactionCount({address:runner.address})<=nonce) {
      await client.sendRawTransaction({serializedTransaction}).catch(()=>{});
      return {status:'pending',hash};
    }
    await db.prepare("DELETE FROM settings WHERE key='sponsor_tx' AND value=?").bind(saved.value).run();
    if (receipt?.status==='success' && !await read(client,address,'dueCount')) return {status:'confirmed',hash};
  }
  const [chainId,appointed,latest,pending,due]=await Promise.all([
    client.getChainId(),read(client,address,'runner'),
    client.getTransactionCount({address:runner.address,blockTag:'latest'}),
    client.getTransactionCount({address:runner.address,blockTag:'pending'}),read(client,address,'dueCount'),
  ]);
  ensure(chainId===sepolia.id && same(appointed,runner.address),503,'A carteira da automação ou rede é inválida.');
  if (latest!==pending) return {status:'pending'};
  if (!due) return {status:'nothing_due'};

  const request={...contract(address),functionName:'payDue',account:runner};
  const [gas,fees,balance]=await Promise.all([
    client.estimateContractGas(request),client.estimateFeesPerGas(),client.getBalance({address:runner.address}),
  ]);
  const gasLimit=gas*120n/100n;
  if (balance<gasLimit*fees.maxFeePerGas) return {status:'awaiting_runner_funds'};
  // Persist the signed transaction before sending. Retries rebroadcast the same nonce.
  const wallet=createWalletClient({account:runner,chain:sepolia,transport:http(url,{timeout:6000,retryCount:0})});
  const serializedTransaction=await wallet.signTransaction({
    to:address,data:data('payDue'),nonce:pending,gas:gasLimit,chain:sepolia,type:'eip1559',...fees,
  });
  const hash=keccak256(serializedTransaction);
  const record=JSON.stringify({hash,nonce:pending,serializedTransaction});
  await db.prepare("INSERT OR REPLACE INTO settings VALUES ('sponsor_tx',?)").bind(record).run();
  await client.sendRawTransaction({serializedTransaction});
  return {status:'submitted',hash};
}
