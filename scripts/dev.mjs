import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {localDB} from './local-db.mjs';

execFileSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});
const {default:worker}=await import('../dist/server/index.js');
const args=process.argv.slice(2);
const option=(name,fallback)=>args.includes(name) ? args[args.indexOf(name)+1] : fallback;
const env={...process.env,DB:localDB()};
createServer(async (incoming,outgoing)=>{
  try {
    const headers=new Headers(incoming.headers);
    headers.delete('oai-authenticated-user-id');
    headers.delete('oai-authenticated-user-email');
    const host=headers.get('host') || 'localhost';
    const origin=headers.get('origin');
    const protocol=origin && new URL(origin).host===host && origin.startsWith('https:') ? 'https' : 'http';
    const request=new Request(protocol+'://'+host+incoming.url,{
      method:incoming.method,headers,body:incoming.method==='POST'?incoming:undefined,duplex:'half',
    });
    const response=await worker.fetch(request,env);
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500);outgoing.end('Falha na execução local.');
  }
}).listen(Number(option('--port',process.env.PORT||3000)),option('--host','0.0.0.0'));
