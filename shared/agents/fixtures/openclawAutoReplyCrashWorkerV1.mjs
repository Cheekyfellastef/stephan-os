import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deliverToSingleRecipient } from '../openclawAutoReplyIntegrationV1.mjs';
import { input, adapter, acknowledgement, transport } from './openclawAutoReplyTestFixturesV1.mjs';

const [root,mode] = process.argv.slice(2);
const effects = join(root,'fixture-effects.jsonl');
const hanging = () => new Promise(() => {});
const {port} = adapter({
  send:async args => {
    await appendFile(effects,JSON.stringify({effectId:args.effectId})+'\n',{flush:true});
    if (mode === 'crash-after-effect') {
      process.send({type:'point',point:'after-effect'});
      await hanging();
    }
    return transport(args);
  },
  readAcknowledgement:async args => {
    if (mode === 'reconcile-ack') {
      const lines=(await readFile(effects,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
      if (lines.some(x=>x.effectId===args.effectId)) return acknowledgement(args);
    }
    return {status:'unknown'};
  },
});
if (mode === 'crash-before-effect') {
  let checks=0;
  port.isCurrent=async()=>{
    if (++checks===2) {
      process.send({type:'point',point:'before-effect'});
      await hanging();
    }
    return true;
  };
}
process.on('message',async message=>{
  if (message !== 'start') return;
  try {
    const result=await deliverToSingleRecipient(input(root,{recipientAdapter:port}));
    process.send({type:'done',result},()=>process.exit(0));
  } catch(error) {
    process.send({type:'error',error:error.message},()=>process.exit(1));
  }
});
process.send({type:'ready'});

