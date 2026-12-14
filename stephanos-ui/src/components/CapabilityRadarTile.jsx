import { useMemo, useState } from 'react';
import CollapsiblePanel from './CollapsiblePanel';
import { CAPABILITY_RADAR_SOURCES, CAPABILITY_SOURCE_CATEGORIES, filterCapabilitySources } from '../../../shared/capability-radar/capabilitySources.mjs';
import { CAPABILITY_RADAR_CANDIDATES } from '../../../shared/capability-radar/capabilityCandidates.mjs';
import { buildCapabilityHandoff, scoreCapabilityCandidate } from '../../../shared/capability-radar/capabilityScoring.mjs';

const FILTERS = ['all', 'high-fit', 'zero-cost', 'local-first', 'needs-review', 'risk-flagged', 'agent-related', 'memory-rag', 'openclaw-related', 'vr-xr-related'];

export default function CapabilityRadarTile({ uiLayout, togglePanel, runtimeStatusModel }) {
  const [sourceQuery, setSourceQuery] = useState('');
  const [sourceCategory, setSourceCategory] = useState('all');
  const visibleSources = useMemo(() => filterCapabilitySources(CAPABILITY_RADAR_SOURCES, { query: sourceQuery, category: sourceCategory }), [sourceQuery, sourceCategory]);
  const [filter, setFilter] = useState('all');
  const [copiedId, setCopiedId] = useState('');
  const scored = useMemo(() => CAPABILITY_RADAR_CANDIDATES.map((candidate) => ({ ...candidate, scoreSummary: scoreCapabilityCandidate(candidate) })), []);
  const filtered = useMemo(() => scored.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'high-fit') return item.scoreSummary.score >= 75;
    if (filter === 'zero-cost') return item.costPosture === 'zero-cost';
    if (filter === 'local-first') return item.localFirst;
    if (filter === 'needs-review') return ['REVIEW', 'WATCH'].includes(item.scoreSummary.status);
    if (filter === 'risk-flagged') return String(item.riskLevel).includes('high') || item.securityPosture === 'risk-flagged';
    return (item.tags || []).includes(filter);
  }), [filter, scored]);

  const summary = useMemo(() => ({
    sourceCount: CAPABILITY_RADAR_SOURCES.length,
    candidateCount: scored.length,
    highFit: scored.filter((item) => item.scoreSummary.score >= 75).length,
    riskFlagged: scored.filter((item) => String(item.riskLevel).includes('high')).length,
    zeroCost: scored.filter((item) => item.costPosture === 'zero-cost').length,
  }), [scored]);
  const externalMindSources = runtimeStatusModel?.realityUpgradeOrchestrator?.candidateMindSources || runtimeStatusModel?.aiMindRegistry?.externalMindSourcesProjection || [];
  const externalSummary = runtimeStatusModel?.aiMindRegistry?.capabilityRadarSummary || {};

  function copyHandoff(candidate) {
    const text = buildCapabilityHandoff(candidate, candidate.scoreSummary);
    navigator.clipboard?.writeText(text);
    setCopiedId(candidate.id);
  }

  return <CollapsiblePanel panelId="capabilityRadarPanel" title="Capability Discovery" description="Explore applications, tools and assets that could help Stephanos." isOpen={uiLayout.capabilityRadarPanel !== false} onToggle={() => togglePanel('capabilityRadarPanel')} className="pane-span-2">
    <section className="capability-radar-banner">Browse curated sources for applications, code, AI tools and spatial assets. Check each project’s licence and compatibility before reusing it.</section>
    <section className="capability-scout-section" data-testid="capability-discovery-directory" aria-label="Capability source directory">
      <h4>Explore sources</h4>
      <p className="muted">These are curated links, not a live discovery feed. A checked link does not establish reuse rights for its contents.</p>
      <div className="capability-discovery-controls">
        <label htmlFor="capability-source-query">Search discoveries
          <input id="capability-source-query" type="search" placeholder="Search apps, models, VR and more" value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} />
        </label>
        <label htmlFor="capability-source-category">Source category
          <select id="capability-source-category" value={sourceCategory} onChange={(event) => setSourceCategory(event.target.value)}>
            <option value="all">All categories</option>
            {CAPABILITY_SOURCE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => { setSourceQuery(''); setSourceCategory('all'); }}>Reset filters</button>
      </div>
      <p className="muted" role="status">{visibleSources.length} of {CAPABILITY_RADAR_SOURCES.length} sources</p>
      {visibleSources.length === 0 ? <p>No sources match your search.</p> : (
        <div className="capability-scout-grid">
          {visibleSources.map((source) => <article key={source.id} className="capability-scout-card">
            <h5>{source.name}</h5>
            <p>{source.description || source.ecosystem}</p>
            <ul className="scout-metadata">
              <li><strong>Category:</strong> {source.category}</li>
              <li><strong>Reuse:</strong> {source.reuseStatus || 'Check individual project licences.'}</li>
              <li><strong>Link checked:</strong> {source.lastCheckedAt || 'Not checked'}</li>
            </ul>
            <div className="scout-actions">
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="primary-action" aria-label={`Browse ${source.name}`}>Browse source →</a>
            </div>
          </article>)}
        </div>
      )}
    </section>
    <section>
      <h4>External Mind Sources</h4>
      <p className="muted">Discovery does not imply approval. Connected does not imply route eligibility. Route eligibility does not imply OpenClaw access.</p>
      <ul className="capability-radar-watchlist">
        <li><strong>Discovered:</strong> {externalSummary.discoveredSources ?? externalMindSources.length}</li>
        <li><strong>Connected:</strong> {externalSummary.connectedSources ?? 0}</li>
        <li><strong>Sandboxed:</strong> {externalSummary.sandboxedSources ?? 0}</li>
        <li><strong>Pending approvals:</strong> {externalSummary.pendingApprovals ?? 0}</li>
        <li><strong>Recommended next action:</strong> {externalSummary.recommendedNextAction || 'Review provider setup steps'}</li>
      </ul>
      {externalMindSources.map((source) => <article key={source.sourceId} className="capability-radar-card">
        <h5>{source.displayName}</h5>
        <ul>
          <li><strong>Provider:</strong> {source.providerType}</li>
          <li><strong>Connection:</strong> {source.connectionStatus}</li>
          <li><strong>Approval:</strong> {source.approvalState}</li>
          <li><strong>Workflow:</strong> {source.onboardingWorkflowState}</li>
          <li><strong>Secret status:</strong> {source.secretStatus}</li>
          <li><strong>Risk:</strong> {source.riskLevel}</li>
          <li><strong>Route eligible:</strong> {source.routeEligible ? 'yes' : 'no'}</li>
          <li><strong>OpenClaw allowed:</strong> {source.openClawAllowed ? 'yes' : 'no'}</li>
        </ul>
        <div className="capability-radar-filters">
          {['View setup steps','Open provider setup page','Start guided onboarding','Add API key','Run sandbox test','Approve for selected roles','Block source','Remove stored key reference'].map((action) => <button key={action} type="button">{action}</button>)}
        </div>
      </article>)}
    </section>
    <section>
      <h4>Existing capability candidates</h4>
    <section className="capability-radar-summary-grid">{Object.entries(summary).map(([key, value]) => <article key={key}><strong>{value}</strong><span>{key}</span></article>)}</section>
    <section className="capability-radar-filters">{FILTERS.map((entry) => <button key={entry} type="button" className={filter === entry ? 'active' : ''} onClick={() => setFilter(entry)}>{entry}</button>)}</section>
      {filtered.length === 0 ? <p>No candidates match this filter yet.</p> : <div className="capability-radar-cards">{filtered.map((item) => <article key={item.id} className="capability-radar-card"><h5>{item.name}</h5><p>{item.why}</p><ul><li><strong>Category:</strong> {item.category}</li><li><strong>Source:</strong> {item.source}</li><li><strong>Cost posture:</strong> {item.costPosture}</li><li><strong>Local-first:</strong> {item.localFirst ? 'Yes' : 'No'}</li><li><strong>Integration difficulty:</strong> {item.integrationDifficulty}</li><li><strong>Risk level:</strong> {item.riskLevel}</li><li><strong>Suggested next action:</strong> {item.suggestedNextAction}</li><li><strong>Stephanos Fit Score:</strong> {item.scoreSummary.score} ({item.scoreSummary.status})</li></ul><button type="button" onClick={() => copyHandoff(item)}>{copiedId === item.id ? 'Handoff Copied' : 'Copy Codex Handoff'}</button></article>)}</div>}
    </section>
  </CollapsiblePanel>;
}
