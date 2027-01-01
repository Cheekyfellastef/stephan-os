import { useMemo, useState } from 'react';
import CollapsiblePanel from './CollapsiblePanel';
import './CapabilityRadarTile.css';
import { CAPABILITY_RADAR_SOURCES, CAPABILITY_SOURCE_CATEGORIES, filterCapabilitySources } from '../../../shared/capability-radar/capabilitySources.mjs';
import { CAPABILITY_RADAR_CANDIDATES } from '../../../shared/capability-radar/capabilityCandidates.mjs';
import { buildCapabilityHandoff, scoreCapabilityCandidate } from '../../../shared/capability-radar/capabilityScoring.mjs';

const FILTERS = ['all', 'high-fit', 'zero-cost', 'local-first', 'needs-review', 'risk-flagged', 'agent-related', 'memory-rag', 'openclaw-related', 'vr-xr-related'];

const SOURCE_VISUALS = {
  all: ['All sources', '#79dcff', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
  'Apps & Websites': ['Apps & Sites', '#79dcff', 'M3 4h18v16H3zM3 9h18M6 7h.01M9 7h.01'],
  'Open Source': ['Open Source', '#91efbe', 'm8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16'],
  'AI Models & Tools': ['AI Models & Tools', '#bcadff', 'M12 2v4m0 12v4M2 12h4m12 0h4M6 6h12v12H6zM10 10h4v4h-4z'],
  'MCP & Plugins': ['MCP & Plugins', '#80dde0', 'M9 3v5m6-5v5M7 8h10v3a5 5 0 0 1-10 0V8zm5 8v5'],
  'Agents & Automation': ['Agents & Automation', '#ffd48b', 'm13 2-9 12h7l-1 8 10-12h-7l1-8z'],
  'VR & Spatial': ['VR & Spatial', '#ffabd1', 'M3 7h18l1 9H15l-3-3-3 3H2zm4 4h2m6 0h2'],
  '3D Assets': ['3D Assets', '#a2c2ff', 'm12 2 9 5v10l-9 5-9-5V7zm0 10 9-5M12 12 3 7m9 5v10'],
};

const BROWSE_CATEGORIES = ['all', ...CAPABILITY_SOURCE_CATEGORIES];
const SOURCE_COUNTS = Object.fromEntries(BROWSE_CATEGORIES.map((category) => [
  category, CAPABILITY_RADAR_SOURCES.filter((source) => category === 'all' || source.category === category).length,
]));

function SourceGlyph({ category }) {
  const [, color, path] = SOURCE_VISUALS[category] || SOURCE_VISUALS.all;
  return <span className="discovery-glyph" style={{ '--discovery-ink': color }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  </span>;
}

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
    if (candidate.researchOnly === true) return;
    const text = buildCapabilityHandoff(candidate, candidate.scoreSummary);
    navigator.clipboard?.writeText(text);
    setCopiedId(candidate.id);
  }

  return <CollapsiblePanel panelId="capabilityRadarPanel" title="Capability Discovery" description="Explore applications, tools and assets that could help Stephanos." isOpen={uiLayout.capabilityRadarPanel !== false} onToggle={() => togglePanel('capabilityRadarPanel')} className="pane-span-2">
    <section className="capability-scout-section discovery-directory" data-testid="capability-discovery-directory" aria-label="Capability source directory">
      <header className="discovery-heading">
        <div><span className="discovery-eyebrow">CURATED DIRECTORY</span><h4>Explore sources</h4></div>
        <span className="discovery-total"><strong>{CAPABILITY_RADAR_SOURCES.length}</strong> sources</span>
      </header>
      <div className="discovery-categories" role="group" aria-label="Browse by category">
        {BROWSE_CATEGORIES.map((category) => <button key={category} type="button"
          aria-pressed={sourceCategory === category} onClick={() => setSourceCategory(category)}>
          <SourceGlyph category={category} />
          <span className="discovery-category-name">{SOURCE_VISUALS[category]?.[0] || category}</span>
          <span className="discovery-count" aria-hidden="true">{SOURCE_COUNTS[category]}</span>
        </button>)}
      </div>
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
      <div className="discovery-results-heading">
        <p role="status">{visibleSources.length} of {CAPABILITY_RADAR_SOURCES.length} sources</p>
        <span>Curated links · check each licence before reuse</span>
      </div>
      {visibleSources.length === 0 ? <p>No sources match your search.</p> : (
        <div className="capability-scout-grid">
          {visibleSources.map((source) => <article key={source.id} className="capability-scout-card discovery-source-card">
            <div className="discovery-source-top">
              <SourceGlyph category={source.category} />
              <div className="discovery-source-name">
                <span>{source.category}</span>
                <h5>{source.name.split(/(?<=\/)/).map((part, index) => <span key={index}>{index > 0 && <wbr />}{part}</span>)}</h5>
              </div>
              <a href={source.url} target="_blank" rel="noopener noreferrer" aria-label={`Browse ${source.name}`}><span aria-hidden="true">↗</span></a>
            </div>
            <details className="discovery-source-detail">
              <summary>Details &amp; reuse</summary>
              <p>{source.description || source.ecosystem}</p>
              <p><strong>Reuse:</strong> {source.reuseStatus || 'Check individual project licences.'}</p>
              <p><strong>Link checked:</strong> {source.lastCheckedAt || 'Not checked'}</p>
            </details>
          </article>)}
        </div>
      )}
    </section>
    <details className="discovery-secondary">
      <summary>External Mind Sources <span>{externalSummary.discoveredSources ?? externalMindSources.length}</span></summary>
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
    </details>
    <details className="discovery-secondary">
      <summary>Existing capability candidates <span>{summary.candidateCount}</span></summary>
    <section className="capability-radar-summary-grid">{Object.entries(summary).map(([key, value]) => <article key={key}><strong>{value}</strong><span>{key}</span></article>)}</section>
    <section className="capability-radar-filters">{FILTERS.map((entry) => <button key={entry} type="button" className={filter === entry ? 'active' : ''} onClick={() => setFilter(entry)}>{entry}</button>)}</section>
      {filtered.length === 0 ? <p>No candidates match this filter yet.</p> : <div className="capability-radar-cards">{filtered.map((item) => <article key={item.id} className="capability-radar-card"><h5>{item.name}</h5><p>{item.why}</p><ul><li><strong>Category:</strong> {item.category}</li><li><strong>Source:</strong> {item.source}</li><li><strong>Cost posture:</strong> {item.costPosture}</li><li><strong>Local-first:</strong> {item.researchOnly === true ? 'Not qualified' : item.localFirst ? 'Yes' : 'No'}</li><li><strong>Integration difficulty:</strong> {item.integrationDifficulty}</li><li><strong>Risk level:</strong> {item.riskLevel}</li><li><strong>Suggested next action:</strong> {item.suggestedNextAction}</li><li><strong>Stephanos Fit Score:</strong> {item.scoreSummary.score} ({item.scoreSummary.status})</li></ul>{item.researchOnly === true ? <p>Research only — no handoff or installation available.</p> : <button type="button" onClick={() => copyHandoff(item)}>{copiedId === item.id ? 'Handoff Copied' : 'Copy Codex Handoff'}</button>}</article>)}</div>}
    </details>
  </CollapsiblePanel>;
}
