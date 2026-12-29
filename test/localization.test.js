import assert from 'node:assert/strict';
import {test} from 'node:test';
import worker from '../dist/server/index.js';
import {localDB} from '../scripts/local-db.mjs';

const origin='https://atlas.test';

test('English interface and API labels share locale while preserving Darwin Core fields',async()=>{
  const DB=localDB();
  const make=(route,options)=>worker.fetch(new Request(origin+route,options),{DB});
  const [english,portuguese,browser,metadata,restricted,csv,sponsor]=await Promise.all([
    make('/en'),
    make('/'),
    make('/atlas.en.js'),
    make('/api/metadata?lang=en'),
    make('/api/admin',{headers:{'X-Atlas-Language':'en'}}),
    make('/api/darwin-core.csv?lang=en'),
    make('/api/sponsorship/weekly',{method:'POST'}),
  ]);
  assert.equal(english.headers.get('content-language'),'en');
  assert.equal(portuguese.headers.get('content-language'),'pt-BR');
  assert.match(await english.text(),/<html lang="en">.*Download Darwin Core CSV/s);
  assert.match(await portuguese.text(),/<html lang="pt-BR">.*Baixar CSV Darwin Core/s);
  const script=await browser.text();
  for (const text of ['Send code by email','Observation review','Connect external wallet','Weekly sponsorship'])
    assert.ok(script.includes(text),text);
  assert.equal((await metadata.json()).project.language,'en');
  assert.deepEqual(await restricted.json(),{error:'Administrator access only.'});
  assert.equal(csv.headers.get('content-language'),'en');
  assert.match(await csv.text(),/^occurrenceID,basisOfRecord,eventDate,/);
  assert.deepEqual(await sponsor.json(),{status:'awaiting_contract'});
});

test('wallet challenge is written in the active interface language',async()=>{
  const DB=localDB(), wallet='0x0000000000000000000000000000000000000123';
  const response=await worker.fetch(new Request(origin+'/api/auth/challenge',{
    method:'POST',headers:{origin,'Content-Type':'application/json','X-Atlas-Language':'en'},
    body:JSON.stringify({wallet}),
  }),{DB});
  assert.equal(response.status,200);
  assert.match((await response.json()).message,/^Sign in to Atlas Vivo\n\nDomain: https:\/\/atlas\.test/);
});
