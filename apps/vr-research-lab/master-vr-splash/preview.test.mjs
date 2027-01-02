import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
test('preview serves only fixed local source; no launch route; missing observation is 404',async()=>{
 const child=spawn(process.execPath,[fileURLToPath(new URL('./preview.mjs',import.meta.url)),'--port','0'],{stdio:['ignore','pipe','pipe']});
 try {
  const [bytes]=await once(child.stdout,'data');
  const address=bytes.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]; assert(address);
  const home=await fetch(address);assert.equal(home.status,200);assert.match(await home.text(),/Master VR Splash/);
  assert.equal((await fetch(address+'/model.mjs')).status,200);
  assert.equal((await fetch(address+'/observation.json')).status,404);
  assert.equal((await fetch(address+'/launch',{method:'POST'})).status,405);
  assert.equal((await fetch(address+'/observe-windows.ps1')).status,404);
  assert.equal((await fetch(address+'/launch')).status,404);
 }finally{child.kill();await once(child,'exit');}
});
