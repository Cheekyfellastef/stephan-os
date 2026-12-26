const renderedSummaries=new WeakMap();

export function renderIntelligenceSummary(dashboard,metrics) {
  const show=n=>Number.isSafeInteger(n)&&n>=0?String(n):'Not available';
  const row=(label,value)=>'<div class="intelligence-tile-value"><span>'+label+'</span><strong>'+value+'</strong></div>';
  const detail=metrics.loading?'Loading local metrics...':metrics.error?'Metrics temporarily unavailable':row('Browser learning patterns',show(metrics.learning?.patterns))+row('Browser remembered sessions',show(metrics.memory?.sessions))+row('Project knowledge sharing','Awaiting data');
  const markup='<div class="intelligence-tile-icon">&#x1F9E0;</div><div class="intelligence-tile-title">Intelligence</div><div class="intelligence-tile-detail">'+detail+'</div><div class="app-tile-action">Open Intelligence workspace &#8594;</div>';
  const previous=renderedSummaries.get(dashboard);
  // Browser serialization decodes numeric character references and may normalize
  // markup; compare with the real serialization captured after the last write.
  // If another renderer has modified the DOM, restore the current summary.
  if(previous?.markup===markup && dashboard.innerHTML===previous.serialized) return false;
  dashboard.innerHTML=markup;
  renderedSummaries.set(dashboard,{markup,serialized:dashboard.innerHTML});
  return true;
}

export function updateIntelligenceMetricText(node,value) {
  const text=Number.isSafeInteger(value)&&value>=0?String(value):'Not available';
  if(node.textContent===text) return false;
  node.textContent=text;
  return true;
}
