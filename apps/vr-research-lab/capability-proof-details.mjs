const PROOF_STAGES=[
  ['design','Design / specification'],
  ['implementation','Implementation'],
  ['automatedProof','Automated proof'],
  ['runtimeProof','Runtime proof'],
  ['operatorAcceptance','Operator acceptance']
];

const text=value=>typeof value==='string' && value.trim() ? value : null;
const unavailable='Not available in canonical record';

export function buildCapabilityProofDetails(capability,readiness,now=Date.now()) {
  const updatedAt=text(readiness?.updatedAt);
  const validFormat=updatedAt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(updatedAt);
  const calendar=validFormat?Date.parse(updatedAt.slice(0,10)+'T00:00:00Z'):NaN;
  const validCalendar=Number.isFinite(calendar) && new Date(calendar).toISOString().slice(0,10)===updatedAt.slice(0,10);
  const explicitTimestamp=validCalendar?Date.parse(updatedAt):NaN;
  const limit=readiness?.staleAfterHours;
  const validLimit=Number.isSafeInteger(limit) && limit>0 && Number.isSafeInteger(limit*3600000);
  let freshness='Unknown — canonical timestamp or freshness limit unavailable';
  if(Number.isFinite(explicitTimestamp) && Number.isFinite(now) && validLimit) {
    if(now<explicitTimestamp) freshness='Unknown — canonical timestamp is in the future';
    else freshness=(now-explicitTimestamp>limit*3600000?'Stale':'Within recorded age limit')+' — canonical limit '+limit+'h';
  }
  return {
    updatedAt:Number.isFinite(explicitTimestamp)?updatedAt:unavailable,
    sourceHead:text(readiness?.sourceHead)||unavailable,
    freshness,
    stages:PROOF_STAGES.map(([key,label])=>{
      const stage=capability?.stages?.[key];
      const evidence=Array.isArray(stage?.evidence)?stage.evidence.filter(value=>text(value)!==null):[];
      return {key,label,status:text(stage?.status)||'Unknown — status not recorded',note:text(stage?.note)||unavailable,evidence};
    })
  };
}
