import { useMemo, useState } from 'react';
import CollapsiblePanel from './CollapsiblePanel';
import { CAPABILITY_RADAR_SOURCES } from '../../../shared/capability-radar/capabilitySources.mjs';
import { CAPABILITY_RADAR_CANDIDATES } from '../../../shared/capability-radar/capabilityCandidates.mjs';
import { buildCapabilityHandoff, scoreCapabilityCandidate } from '../../../shared/capability-radar/capabilityScoring.mjs';

const FILTERS = ['all', 'high-fit', 'zero-cost', 'local-first', 'needs-review', 'risk-flagged', 'agent-related', 'memory-rag', 'openclaw-related', 'vr-xr-related', 'external-scout'];

const EXTERNAL_SCOUT_DOMAINS = [
  { id: 'mcp-servers', name: 'MCP Servers Registry', description: 'Model Context Protocol server implementations', url: 'https://github.com/modelcontextprotocol/servers', category: 'protocols', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'mcpservers-org', name: 'mcpservers.org Directory', description: 'Curated MCP servers discovery and documentation', url: 'https://mcpservers.org', category: 'directories', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'openclaw-ecosystem', name: 'OpenClaw Ecosystem', description: 'ClawHub skills, plugins, MCP servers, A2A capabilities', url: 'https://github.com/openclaw', category: 'platforms', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'openai-showcases', name: 'OpenAI Showcases', description: 'Official GPTs showcase and custom actions examples', url: 'https://gpt-openai-com.ghost.io/category/showcase/', category: 'showcases', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'github-trending-ai', name: 'GitHub Trending AI/ML', description: 'Trending repositories filtered for AI/machine learning topics', url: 'https://github.com/topics?q=artificial-intelligence&sort=trending', category: 'repositories', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'huggingface-spaces', name: 'Hugging Face Spaces', description: 'Demo spaces showcasing machine learning applications', url: 'https://huggingface.co/spaces', category: 'demos', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'huggingface-models', name: 'Hugging Face Models', description: 'Model hub with thousands of pretrained models', url: 'https://huggingface.co/models', category: 'models', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'langgraph', name: 'LangGraph Framework', description: 'Stateful multi-agent orchestration framework', url: 'https://github.com/langchain-ai/langgraph', category: 'frameworks', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'llama-index', name: 'LlamaIndex Framework', description: 'RAG and data framework for LLM applications', url: 'https://github.com/run-llama/llama_index', category: 'frameworks', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'ollama', name: 'Ollama Local Inference', description: 'Local-first LLM inference runtime', url: 'https://github.com/ollama/ollama', category: 'runtimes', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'awesome-agents-2026', name: 'Awesome AI Agents 2026', description: 'Curated list of AI agent frameworks and tools (2026 edition)', url: 'https://github.com/caramaschiHG/awesome-ai-agents-2026', category: 'curated-lists', sovereigntyClass: 'unknown', freshness: 'unknown' },
  { id: 'vr-xr-webxr', name: 'WebXR & VR Assets', description: 'WebXR repositories and immersive computing topics', url: 'https://github.com/topics/webxr', category: 'immersive', sovereigntyClass: 'unknown', freshness: 'unknown' },
];

export default function CapabilityRadarTile({ uiLayout, togglePanel, runtimeStatusModel }) {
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
    if (filter === 'external-scout') return true; // Show all for external scout view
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

  return (
    <CollapsiblePanel 
      panelId="capabilityRadarPanel" 
      title="Capability Discovery Radar" 
      description="External Scout: browsable capability directory. Connects to live sources as available."
      isOpen={uiLayout.capabilityRadarPanel !== false} 
      onToggle={() => togglePanel('capabilityRadarPanel')} 
      className="pane-span-2"
    >
      {/* Banner */}
      <section className="capability-radar-banner">
        🔍 <strong>External Scout</strong> — Read-only discovery. No installs, clones, shell commands, credential access, repo mutation, or external actions occur from this tile. Requires operator approval for adoption.
      </section>

      {/* Summary Stats */}
      <section className="capability-radar-summary-grid">
        {Object.entries(summary).map(([key, value]) => (
          <article key={key}>
            <strong>{value}</strong>
            <span>{key.replace(/([A-Z])/g, ' $1').trim()}</span>
          </article>
        ))}
      </section>

      {/* External Scout: Browsable Capability Directory */}
      <section className="capability-scout-section">
        <h4>🔍 External Scout — Capability Directories</h4>
        <p className="muted">Browse curated capability sources. Dynamic discovery from observed gaps coming in phase 2.</p>
        <div className="capability-scout-grid">
          {EXTERNAL_SCOUT_DOMAINS.map((domain) => (
            <article key={domain.id} className="capability-scout-card">
              <h5>{domain.name}</h5>
              <p>{domain.description}</p>
              <ul className="scout-metadata">
                <li><strong>Category:</strong> {domain.category.charAt(0).toUpperCase() + domain.category.slice(1)}</li>
                <li><strong>Sovereignty Class:</strong> {domain.sovereigntyClass ? `unknown (verify: ${domain.url})` : 'unknown'}</li>
                <li><strong>Freshness:</strong> {domain.freshness || 'unknown'}</li>
                <li><strong>License/Reuse:</strong> unknown (curated link, verify per-source)</li>
              </ul>
              {/* Per-source External Mind Status Card */}
              <div className="external-mind-status-card">
                <h6>📊 Source Status</h6>
                <ul className="mind-status-list">
                  <li><strong>Discovered:</strong> ✓ Yes (curated)</li>
                  <li><strong>Connected:</strong> ✗ No (read-only links)</li>
                  <li><strong>Sandboxed:</strong> ✗ No</li>
                  <li><strong>Live feed:</strong> ✗ No (static curated list)</li>
                </ul>
              </div>
              <div className="scout-actions">
                <a href={domain.url} target="_blank" rel="noreferrer" className="primary-action">Browse Source →</a>
                <button type="button" className="secondary-action" onClick={() => setFilter('external-scout')}>View Candidates</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Filters */}
      <section className="capability-radar-filters">
        {FILTERS.map((entry) => (
          <button
            key={entry}
            type="button"
            className={filter === entry ? 'active' : ''}
            onClick={() => setFilter(entry)}
          >
            {entry.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
          </button>
        ))}
      </section>

      {/* Source Watchlist */}
      <section className="capability-sources-section">
        <h4>📡 Canonical Source Watchlist</h4>
        <p className="muted">Tracked ecosystems and repositories (static seed mode). Ledger connection: pending phase 2.</p>
        <ul className="capability-radar-watchlist">
          {CAPABILITY_RADAR_SOURCES.map((source) => (
            <li key={source.id} className="source-watchlist-item">
              <div className="source-info">
                <span className="source-name">{source.name}</span>
                <a href={source.url} target="_blank" rel="noreferrer" className="source-url">{source.ecosystem}</a>
              </div>
              {/* Per-source External Mind Status Card */}
              <div className="external-mind-status-card source-status">
                <span className={`status-badge ${source.externalMindStatus?.discovered ? 'discovered' : ''}`} title="Discovered">🔍 Discovered: {source.externalMindStatus?.discovered ? '✓' : '✗'}</span>
                <span className={`status-badge ${source.externalMindStatus?.connected ? 'connected' : ''}`} title="Connected">🔌 Connected: {source.externalMindStatus?.connected ? '✓' : '✗'}</span>
                <span className={`status-badge ${source.externalMindStatus?.sandboxed ? 'sandboxed' : ''}`} title="Sandboxed">🧪 Sandboxed: {source.externalMindStatus?.sandboxed ? '✓' : '✗'}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* External Mind Sources */}
      <section className="capability-scout-section">
        <h4>🔌 External Mind Sources</h4>
        <p className="muted">Discovery does not imply approval. Connected does not imply route eligibility.</p>
        <ul className="capability-radar-watchlist">
          <li><strong>Discovered:</strong> {externalSummary.discoveredSources ?? externalMindSources.length}</li>
          <li><strong>Connected:</strong> {externalSummary.connectedSources ?? 0}</li>
          <li><strong>Sandboxed:</strong> {externalSummary.sandboxedSources ?? 0}</li>
          <li><strong>Pending approvals:</strong> {externalSummary.pendingApprovals ?? 0}</li>
          <li><strong>Recommended next action:</strong> {externalSummary.recommendedNextAction || 'Review provider setup steps'}</li>
        </ul>
      </section>

      {/* Candidates */}
      <section className="capability-candidates-section">
        <h4>💡 Capability Candidates</h4>
        {filtered.length === 0 ? (
          <p>No candidates match this filter yet.</p>
        ) : (
          <div className="capability-radar-cards">
            {filtered.map((item) => (
              <article key={item.id} className="capability-radar-card">
                <h5>{item.name}</h5>
                <p>{item.why}</p>
                <ul>
                  <li><strong>Category:</strong> {item.category}</li>
                  <li><strong>Source:</strong> <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.source}</a></li>
                  <li><strong>Cost posture:</strong> {item.costPosture}</li>
                  <li><strong>Local-first:</strong> {item.localFirst ? '✓ Yes' : '✗ No'}</li>
                  <li><strong>Integration difficulty:</strong> {item.integrationDifficulty}</li>
                  <li><strong>Risk level:</strong> {item.riskLevel}</li>
                  <li><strong>Suggested next action:</strong> {item.suggestedNextAction}</li>
                  <li><strong>Stephanos Fit Score:</strong> {item.scoreSummary.score} ({item.scoreSummary.status})</li>
                </ul>
                <button type="button" onClick={() => copyHandoff(item)}>
                  {copiedId === item.id ? '✓ Handoff Copied' : 'Copy Codex Handoff'}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Phase 2: Ledger & Adoption */}
      <section className="capability-scout-phase2">
        <h4>📋 Phase 2 (Coming Soon)</h4>
        <ul className="scout-features">
          <li><strong>Durable Candidate Ledger:</strong> Remember evaluated candidates with version/date/evidence</li>
          <li><strong>Adoption Packets:</strong> Evidence-backed adoption recommendations</li>
          <li><strong>Dynamic Gap Discovery:</strong> Scout from observed capability gaps automatically</li>
          <li><strong>Revisit Triggers:</strong> Don't rediscover rejected candidates without triggers</li>
        </ul>
      </section>
    </CollapsiblePanel>
  );
}
