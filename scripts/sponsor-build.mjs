import {readFile,writeFile} from 'node:fs/promises';
import solc from 'solc';

const contract='AtlasSponsor';
const filename=contract+'.sol';
const output=JSON.parse(solc.compile(JSON.stringify({
  language:'Solidity',
  sources:{[filename]:{content:await readFile('contracts/'+filename,'utf8')}},
  settings:{evmVersion:'paris',optimizer:{enabled:true,runs:200},
    outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}},
})));
const failures=output.errors?.filter(error=>error.severity==='error') ?? [];
if(failures.length) throw new Error(failures.map(error=>error.formattedMessage).join('\n'));
const {abi,evm}=output.contracts[filename][contract];
await writeFile('dist/generated/sponsor.js','export default '+JSON.stringify({
  abi,bytecode:'0x'+evm.bytecode.object,runtime:'0x'+evm.deployedBytecode.object,
})+';\n');
