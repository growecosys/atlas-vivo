import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { localize } from './localize.mjs';

await mkdir('dist/server',{recursive:true});
await mkdir('dist/generated',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
execFileSync(process.execPath,['scripts/sponsor-build.mjs'],{stdio:'inherit'});
execFileSync('node_modules/.bin/wasm2js',['geo/burin.wasm','--all-features','-o','dist/generated/burin.js'],{stdio:'inherit'});
await build({entryPoints:['src/wallet.js'],outfile:'dist/generated/wallet.js',bundle:true,minify:true,format:'esm',target:'es2022',platform:'browser',legalComments:'inline',define:{'process.env.NODE_ENV':'"production"'}});
const page=await readFile('src/page.html','utf8');
const catalog=async section=>JSON.parse(await readFile('src/locales/'+section+'.en.json','utf8'));
const englishPage=localize(page,await catalog('static'))
  .replace('<html lang="pt-BR">','<html lang="en">')
  .replace('/atlas.js','/atlas.en.js')
  .replaceAll('href="/api/darwin-core.csv"','href="/api/darwin-core.csv?lang=en"')
  .replace('href="/api/metadata"','href="/api/metadata?lang=en"')
  .replace('lang="pt-BR" aria-current="true"','lang="pt-BR"')
  .replace('lang="en">English','lang="en" aria-current="true">English');
await writeFile('dist/generated/page.en.html',englishPage);

const browserBuild={entryPoints:['src/browser.js'],bundle:true,format:'iife',target:'es2022',platform:'browser',external:['/wallet.js']};
await build({...browserBuild,outfile:'dist/generated/browser.js'});
const browserCatalog=await catalog('browser');
await build({...browserBuild,outfile:'dist/generated/browser.en.js',plugins:[{
  name:'english-interface',
  setup(api) {
    api.onLoad({filter: /[\\/](browser|signing)\.js$/},async args=>({
      contents:localize(await readFile(args.path,'utf8'),browserCatalog),loader:'js',
    }));
  },
}]});
const scripts = {
  './browser.generated.js':'dist/generated/browser.js',
  './browser-en.generated.js':'dist/generated/browser.en.js',
  './page-en.generated.js':'dist/generated/page.en.html',
  './wallet.generated.js':'dist/generated/wallet.js',
};
await build({
  entryPoints:['src/worker.js'],outfile:'dist/server/index.js',bundle:true,minify:true,format:'esm',
  target:'es2022',platform:'browser',legalComments:'inline',loader:{'.html':'text','.css':'text','.jpg':'binary','.bin':'binary'},
  plugins:[{name:'generated-assets',setup(api){
    api.onResolve({filter:/\.generated\.js$/},args=>({path:args.path,namespace:'generated'}));
    api.onLoad({filter:/.*/,namespace:'generated'},async args=>args.path==='./sponsor.generated.js' ?
      {contents:await readFile('dist/generated/sponsor.js','utf8'),loader:'js'} : args.path==='./burin.generated.js'?
      {contents:await readFile('dist/generated/burin.js','utf8'),loader:'js'}:
      {contents:await readFile(scripts[args.path],'utf8'),loader:'text'});
  }}],
});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
