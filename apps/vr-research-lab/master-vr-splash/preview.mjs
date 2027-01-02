// Isolated preview server: GET/HEAD-only, loopback, fixed asset allowlist, no native execution route.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root=dirname(fileURLToPath(import.meta.url));
const snapshotArg=process.argv.indexOf('--snapshot');
const snapshot=snapshotArg>=0?resolve(process.argv[snapshotArg+1]??''):null;
const portArg=process.argv.indexOf('--port');
const port=portArg>=0?Number(process.argv[portArg+1]):4179;
if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid port');
const files=new Map([['/','index.html'],['/cockpit.css','cockpit.css'],['/cockpit.mjs','cockpit.mjs'],['/registry.mjs','registry.mjs'],['/model.mjs','model.mjs']]);
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8'};
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
  if(!/^127\.0\.0\.1(?::\d+)?$/.test(req.headers.host??'')){res.writeHead(403);return res.end();}
  try{
    if(req.url==='/observation.json'){
      if(!snapshot || (await stat(snapshot)).size>1024*1024){res.writeHead(404);return res.end();}
      const bytes=await readFile(snapshot);if(bytes.length>1024*1024)throw Error();
      const data=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
      res.writeHead(200,{'Content-Type':'application/json'});return res.end(req.method==='HEAD'?undefined:JSON.stringify(data));
    }
    if(req.url==='/index.html'){res.writeHead(302,{Location:'https://github.com/Cheekyfellastef/stephan-os/tree/main/VR-Research-Lab'});return res.end();}
    const f=files.get(req.url);if(!f){res.writeHead(404);return res.end();}
    const bytes=await readFile(resolve(root,f));res.writeHead(200,{'Content-Type':types[f.split('.').at(-1)]});res.end(req.method==='HEAD'?undefined:bytes);
  }catch{res.writeHead(404);res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log('Isolated VR preview: http://127.0.0.1:'+server.address().port));
