export const sepoliaId='0xaa36a7';
const addressPattern=/^0x[0-9a-f]{40}$/i;
const hashPattern=/^0x[0-9a-f]{64}$/i;

export function walletIssue(error) {
  const code=Number(error?.data?.originalError?.code ?? error?.cause?.code ?? error?.code);
  const message=String(error?.message ?? error ?? '');
  if (/prepared transaction has expired/i.test(message)) return 'expired';
  if (/insufficient funds|funds for gas/i.test(message)) return 'funds';
  if (code===4001 || error?.code==='ACTION_REJECTED') return 'rejected';
  if (code===-32002) return 'pending';
  if ([4100,4900,4901].includes(code)) return 'unavailable';
  if (code===4902) return 'network_missing';
  return 'other';
}

const issueText={
  expired:'A preparação expirou na Human Wallet. Abra uma nova solicitação ou use uma carteira externa.',
  funds:'A carteira selecionada precisa de ETH Sepolia para pagar o gás.',
  rejected:'Solicitação cancelada na carteira.',
  pending:'Já há uma solicitação aberta. Abra a extensão e confirme ou cancele essa solicitação.',
  unavailable:'A carteira não autorizou o acesso. Desbloqueie-a e permita o acesso ao site.',
  network_missing:'Adicione a rede Ethereum Sepolia na carteira e conecte novamente.',
};

export function walletErrorText(error) {
  return issueText[walletIssue(error)] ?? (error instanceof Error ? error.message : 'A carteira retornou um erro.');
}

export function injectedChoices(host,announced) {
  const result=[...announced.values()];
  const legacy=host.ethereum;
  const providers=Array.isArray(legacy?.providers) && legacy.providers.length?legacy.providers:[legacy];
  for (const [index,provider] of providers.entries()) {
    if (typeof provider?.request!=='function' || result.some(x=>x.provider===provider)) continue;
    const name=provider.isRabby?'Rabby':provider.isCoinbaseWallet?'Coinbase Wallet':
      provider.isMetaMask?'MetaMask':providers.length===1?'Carteira do navegador':'Carteira do navegador '+(index+1);
    if (!result.some(choice=>choice.name===name)) result.push({id:'injected:'+index,name,provider});
  }
  return result;
}

async function readConnection(provider) {
  const [accounts,chain]=await Promise.all([
    provider.request({method:'eth_accounts'}),provider.request({method:'eth_chainId'}),
  ]);
  return {account:accounts?.[0],chain:String(chain).toLowerCase()};
}

export async function connectExternal(provider) {
  // Invoke this directly from the click handler, before any application or RPC round trip.
  const accounts=await provider.request({method:'eth_requestAccounts'});
  if (!addressPattern.test(accounts?.[0] ?? '')) throw new Error('A carteira não retornou uma conta. Desbloqueie-a e tente novamente.');
  return readConnection(provider);
}

export async function sepoliaSigner(provider,expected,external) {
  const start=await readConnection(provider);
  if (!addressPattern.test(start.account ?? '') || start.account.toLowerCase()!==expected?.toLowerCase()) {
    throw new Error('A conta mudou ou foi desconectada. Conecte a carteira novamente.');
  }
  if (start.chain!==sepoliaId) {
    const switchNetwork=()=>provider.request({method:'wallet_switchEthereumChain',params:[{chainId:sepoliaId}]});
    try { await switchNetwork(); }
    catch(error) {
      if (!external || walletIssue(error)!=='network_missing') throw error;
      await provider.request({method:'wallet_addEthereumChain',params:[{
        chainId:sepoliaId,chainName:'Ethereum Sepolia',nativeCurrency:{name:'Sepolia ETH',symbol:'ETH',decimals:18},
        rpcUrls:['https://ethereum-sepolia-rpc.publicnode.com'],blockExplorerUrls:['https://sepolia.etherscan.io'],
      }]});
      if (String(await provider.request({method:'eth_chainId'})).toLowerCase()!==sepoliaId) await switchNetwork();
    }
  }
  return async tx=>{
    const {account,chain}=await readConnection(provider);
    if (account?.toLowerCase()!==start.account.toLowerCase() || chain!==sepoliaId)
      throw new Error('A conta ou a rede mudou. Confira a carteira e tente novamente.');
    if (tx.from && tx.from.toLowerCase()!==account.toLowerCase())
      throw new Error('Selecione a carteira proprietária do contrato.');
    const hash=await provider.request({method:'eth_sendTransaction',params:[{
      from:account,...(tx.to && {to:tx.to}),...(tx.data && {data:tx.data}),value:tx.value || '0x0',
    }]});
    if (typeof hash!=='string' || !hashPattern.test(hash))
      throw new Error('A carteira ainda não retornou um hash. Confira a atividade nela antes de tentar novamente.');
    return hash;
  };
}
