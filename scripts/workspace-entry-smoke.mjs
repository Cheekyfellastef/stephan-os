import { pathToFileURL } from 'node:url';
export const entries=Object.freeze([
  ['Launcher','/index.html'],
  ['Cockpit','/apps/stephanos/dist/index.html?surface=cockpit'],
  ['Autonomous Agents','/apps/stephanos/dist/index.html?surface=agents'],
  ['Flywheel','/apps/stephanos/dist/index.html?surface=flywheel'],
  ['Mission Console','/apps/stephanos/dist/index.html?surface=mission-console&destination=mission-console'],
  ['OpenClaw','/apps/stephanos/dist/index.html?surface=openclaw&destination=openclaw'],
  ['Capability Discovery','/apps/stephanos/dist/index.html?surface=capability-radar&destination=capability-radar'],
  ['Stephanos OS','/apps/stephanos/dist/index.html'],
  ['Stephanos AI','/apps/stephanos-ai/index.html'],
  ['Goal Dashboard','/apps/goal-dashboard/index.html'],
  ['Control Tower','/apps/control-tower/index.html'],
  ['Spatial Workspace','/apps/spatial-bridge/index.html'],
]);
const origin='http://127.0.0.1:4173';
export async function checkEntries(read=fetch){
  const results=[];
  for (const [name,entry] of entries){
    try{
      const r=await read(origin+entry,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500)});
      const body=await r.text();
      const guard=/STEPHANOS UI rebuild required|SERVED_BUILD_IDENTITY_UNPROVEN|SERVED_BUILD_SOURCE_MISMATCH|SERVED_SOURCE_HEAD_UNPROVEN/i.test(body);
      const html=r.headers.get('content-type')?.includes('text/html')===true;
      results.push({name,http:r.status,state:guard?'BUILD_BLOCKED':r.ok&&html?'ENTRY_REACHABLE':'ENTRY_UNAVAILABLE',visual:'NOT_CHECKED',liveData:'NOT_CHECKED'});
    }catch{results.push({name,http:null,state:'ENTRY_UNAVAILABLE',visual:'NOT_CHECKED',liveData:'NOT_CHECKED'});}
  }
  return {allEntriesReachable:results.every(r=>r.state==='ENTRY_REACHABLE'),releaseProof:false,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=await checkEntries();
  console.log(JSON.stringify(report,null,2));
  process.exitCode=report.allEntriesReachable?0:1;
}
