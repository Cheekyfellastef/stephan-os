import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const cache=new Map();
function bundle(n,ancestors=[]){
  if(!/^[a-z0-9-]+\.mjs$/.test(n)||ancestors.includes(n))throw Error('Unexpected module');
  if(cache.has(n))return cache.get(n);
  const src=readFileSync(resolve(root,n),'utf8').replace(/((?:from|import)\s*)['"]\.\/([a-z0-9-]+\.mjs)['"]/g,(_,prefix,key)=>prefix+JSON.stringify(bundle(key,[...ancestors,n])));
  const result='data:text/javascript;base64,'+Buffer.from(src).toString('base64');cache.set(n,result);return result;
}
if(!process.argv[2]||!basename(process.argv[2]).endsWith('.html'))throw Error('Supply a new preview .html output path');
writeFileSync(resolve(process.argv[2]),readFileSync(resolve(root,'shell.html'),'utf8').replace('__LOCAL_MODULE__',()=>JSON.stringify(bundle('preview-entry.mjs'))),{flag:'wx'});
