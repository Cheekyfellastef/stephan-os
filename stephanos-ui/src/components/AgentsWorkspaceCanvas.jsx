import { useEffect, useReducer, useState } from 'react';
import AgentRoleAvatar from './AgentRoleAvatar';
import { AVATAR_ROLES, avatarRole, avatarIdentity, selectedAvatarDesign, readAvatarPreferences, saveAvatarPreferences, normalizeAvatarPreferences, exceedsAvatarSelectionLimit } from './agentAvatarPreferences.mjs';

// Core dimension labels for capability vector
const DIMENSION_LABELS = Object.freeze({
  'reasoning-quality': 'Reason',
  'execution-reliability': 'Execute',
  'proof-quality': 'Proof',
  'recovery-ability': 'Recover',
  'tool-coverage': 'Tools',
  'operator-intervention': 'Operator',
  'calibration-readiness': 'Calibrate',
});

// Truth class utilities for status indicators
function truthClass(value = '') {
  const normalized = String(value || 'UNKNOWN').toUpperCase();
  if (['CURRENT', 'EVIDENCED', 'ACTING', 'ACTIVE', 'READY'].includes(normalized)) return 'current';
  if (normalized === 'STALE') return 'stale';
  if (['CONFLICTING', 'NEEDS_UPLIFT', 'BLOCKED', 'FAILED'].includes(normalized)) return 'attention';
  return 'unknown';
}


const countLabel = value => Number.isInteger(value) && value >= 0 ? value : 'UNKNOWN';
const evidenceCountLabel = (value, truth) => !Number.isInteger(value) || (value === 0 && !['CURRENT','EVIDENCED'].includes(truth)) ? 'UNKNOWN' : countLabel(value);

// Animated constellation node component
function AgentConstellationNode({ agent, isSelected, isActing, onClick, index, design }) {

  return (
    <button
      type="button"
      onClick={onClick}
      className={`agent-deluxe-node ${isSelected ? 'selected' : ''} ${isActing ? 'acting' : ''} ${truthClass(agent.sharedWorkspaceTruth)}`}
      style={{ '--orbit-delay': `${index * 0.4}s` }}
      data-agent-id={agent.agentId}
      aria-pressed={isSelected}
    >
      <span className="agent-deluxe-node__core"><AgentRoleAvatar agent={agent} design={design} /></span>
      {isActing && <span className="agent-deluxe-node__pulse" />}
      <span className="agent-deluxe-node__label">{agent.displayName}</span>
      <span className={`agent-deluxe-node__badge ${truthClass(agent.sharedWorkspaceTruth)}`}>
        {agent.sharedWorkspaceTruth || 'UNKNOWN'}
      </span>
    </button>
  );
}

// Agent card component for detailed view
function AgentCard({ agent, isSelected, onClick, design, motion, canChoose }) {
  return (
    <article
      className={`agent-deluxe-card ${isSelected ? 'selected' : ''} ${truthClass(agent.sharedWorkspaceTruth)}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      data-agent-id={agent.agentId}
      aria-pressed={isSelected}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat) onClick();
      }}
    >
      <header className="agent-deluxe-card__header">
        <div className="agent-deluxe-card__avatar">
          <AgentRoleAvatar agent={agent} design={design} animated={isSelected && motion} />
        </div>
        <div className="agent-deluxe-card__identity">
          <h4>{agent.displayName}</h4>
          <p>{agent.role} · {agent.state}</p>
          <small>{design ? (design.id.endsWith('.v1') ? `${design.label} · Legacy portrait` : design.label) : canChoose ? 'Choose avatar' : 'Avatar unassigned'}</small>
        </div>
      </header>

      <section className="agent-deluxe-card__body">
        {agent.latestMissionId && agent.latestMissionId !== 'UNKNOWN' ? (
          <div className="agent-deluxe-card__mission">
            <span className="agent-deluxe-card__label">Latest mission evidence</span>
            <code>{agent.latestMissionId}</code>
          </div>
        ) : null}

        {agent.blockers && agent.blockers.length > 0 ? (
          <div className="agent-deluxe-card__blockers">
            <span className="agent-deluxe-card__warning">⚠️ Blocked</span>
            <ul>
              {agent.blockers.slice(0, 2).map((blocker, i) => (
                <li key={i}>{blocker}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="agent-deluxe-card__proofs">
          {(agent.proofs || []).slice(0, 3).map((proof, i) => (
            <div key={i} className={`agent-deluxe-proof-chip ${truthClass(proof.status)}`}>
              {proof.type}: {proof.summary}
            </div>
          ))}
        </div>
      </section>

      <footer className="agent-deluxe-card__footer">
        <span className="agent-deluxe-stat">
          <strong>{evidenceCountLabel(agent.proofCount, agent.sharedWorkspaceTruth)}</strong> proofs
        </span>
        <span className="agent-deluxe-stat">
          <strong>{evidenceCountLabel(agent.capabilityGapCount, agent.sharedWorkspaceTruth)}</strong> gaps
        </span>
      </footer>
    </article>
  );
}

const CONVEYOR_SCHEMA = 'stephanos.goal-build-conveyor-overview.v1';
const FEED_SCHEMA = 'stephanos.shared-workspace-dashboard-feed.v1';
const STAGE_IDS = ['admission', 'select', 'claim', 'pickup', 'edit', 'test', 'commit', 'proof', 'merge'];
const GOAL_CLASSIFICATIONS = [
  ['open', 'Open'], ['eligible', 'Labelled eligible'], ['active', 'Active or selected'],
  ['held', 'Held'], ['dependency', 'Waiting on dependency'], ['approval', 'Waiting on approval'],
  ['unknown', 'Unclassified'],
];
const displayText = value => typeof value === 'string' ? value.trim().slice(0, 240) : '';
const time = value => typeof value === 'string' ? Date.parse(value) : NaN;
const validCount = value => Number.isInteger(value) && value >= 0 ? value : null;

// Same payload already read by AgentsTile. Display only; none of these fields
// can advance a goal, grant work, or attest a release.
export function readAgentsProgrammeEvidence(feed, now = Date.now()) {
  const dashboard = feed?.projection;
  const overview = dashboard?.goalBuildConveyorOverview;
  if (feed?.schemaVersion !== FEED_SCHEMA || feed.readOnly !== true
    || !['ready', 'stale'].includes(feed.state) || dashboard?.readOnly !== true
    || overview?.schemaVersion !== CONVEYOR_SCHEMA || overview.readOnly !== true) return null;
  if (!Array.isArray(overview.stages) || overview.stages.length !== STAGE_IDS.length
    || STAGE_IDS.some(id => overview.stages.filter(stage => stage?.id === id && displayText(stage.label)).length !== 1)) return null;

  const at = time(overview.generatedAtUtc);
  const maxAge = overview.maxAgeMs;
  if (!Number.isInteger(maxAge) || maxAge < 1000 || maxAge > 600000 || !Number.isFinite(at) || at > now) return null;
  const current = feed.state === 'ready' && now - at <= maxAge;
  const observedNow = expiry => current && Number.isFinite(time(expiry))
    && time(expiry) >= now && time(expiry) <= at + maxAge;
  const stages = overview.stages.map(stage => {
    const operational = stage.operational;
    const label = displayText(stage.label);
    let status = 'Unknown';
    if (['PROVEN', 'BLOCKED'].includes(stage.state)) {
      status = observedNow(stage.expiresAtUtc)
        ? (stage.state === 'PROVEN' ? 'Checkpoint evidenced' : 'Blocked checkpoint')
        : 'Stale checkpoint evidence';
    } else if (operational?.truth === 'CURRENT' && observedNow(operational.expiresAtUtc)
      && Number.isFinite(time(operational.observedAtUtc)) && time(operational.observedAtUtc) <= now) {
      status = displayText(operational.label) || 'Reported observation';
    } else if (operational || stage.state === 'STALE' || !current) {
      status = 'Current evidence unavailable';
    } else if (stage.state === 'DIAGNOSTIC' || stage.state === 'WAITING') {
      status = stage.state === 'DIAGNOSTIC' ? 'Diagnostic report only' : 'Waiting for prerequisite';
    }
    return { id: stage.id, label, status };
  });
  const blocker = overview.bottleneck;
  const currentBlocker = blocker && displayText(blocker.title)
    && ((Number.isInteger(blocker.gateId) && observedNow(blocker.expiresAtUtc))
      || (blocker.gateId === null && overview.buildLive === true && observedNow(overview.buildExpiresAtUtc)))
    ? { title: displayText(blocker.title), reason: displayText(blocker.reason), owner: displayText(blocker.owner) } : null;

  return {
    current,
    stages,
    classifications: GOAL_CLASSIFICATIONS.map(([key, label]) => ({
      label, count: validCount(overview.queueCounts?.[key]),
    })),
    uncertainGoalCount: validCount(overview.uncertainGoalCount),
    currentBlocker,
    historicalBlocker: displayText(overview.lastReportedBlocker),
    // These are published attention reasons, not severity or fleet-wide blockage.
    attention: Array.isArray(dashboard.operatorAttention?.blockers)
      ? [...new Set(dashboard.operatorAttention.blockers.map(displayText).filter(Boolean))].slice(0, 4) : [],
  };
}

/** Earliest inclusive evidence expiry plus one millisecond; display refresh only. */
export function nextAgentsProgrammeRefreshAt(feed, now = Date.now()) {
  const evidence = readAgentsProgrammeEvidence(feed, now);
  if (!evidence?.current) return null;
  const overview = feed.projection.goalBuildConveyorOverview;
  const globalExpiry = time(overview.generatedAtUtc) + overview.maxAgeMs;
  const deadlines = [globalExpiry];
  for (const stage of overview.stages) {
    if (['PROVEN', 'BLOCKED'].includes(stage.state)) deadlines.push(time(stage.expiresAtUtc));
    else if (stage.operational?.truth === 'CURRENT') deadlines.push(time(stage.operational.expiresAtUtc));
  }
  if (evidence.currentBlocker) {
    deadlines.push(Number.isInteger(overview.bottleneck.gateId)
      ? time(overview.bottleneck.expiresAtUtc) : time(overview.buildExpiresAtUtc));
  }
  const earliest = Math.min(...deadlines.filter(deadline => Number.isFinite(deadline)
    && deadline >= now && deadline <= globalExpiry));
  return Number.isFinite(earliest) ? Math.floor(earliest) + 1 : null;
}

// A browser document retains only the newest qualified display generation, not
// payloads or private data. Key by the source timestamp, not object identity:
// polling, an equivalent object, or a route remount cannot revive expired truth.
let latestProgrammeDisplayClock = null;
function observedProgrammeDisplayNow(feed) {
  const wallNow = Date.now();
  // No mutable clock shared between server-side renders or pure fixture calls.
  if (typeof window === 'undefined') return wallNow;
  const monotonicNow = performance.now();
  const generation = time(feed?.projection?.goalBuildConveyorOverview?.generatedAtUtc);
  const previous = latestProgrammeDisplayClock;
  const elapsedNow = previous
    ? previous.wallAt + Math.floor(Math.max(0, monotonicNow - previous.monotonicAt))
    : wallNow;
  const retainedNow = Math.max(wallNow, elapsedNow);

  // Accept a genuinely newer generation only at a valid local wall observation.
  // Do not let malformed or future-dated payloads advance the display clock.
  if (!previous || generation > previous.generation) {
    if (!readAgentsProgrammeEvidence(feed, wallNow)) return wallNow;
    latestProgrammeDisplayClock = { generation, wallAt: wallNow, monotonicAt: monotonicNow };
    return wallNow;
  }
  if (!readAgentsProgrammeEvidence(feed, retainedNow)) return wallNow;
  if (generation < previous.generation) {
    // The older generation has been superseded, so it can only be historical.
    // 600000 is the existing maximum accepted overview age.
    return Math.max(retainedNow, generation + 600001);
  }

  // Clock corrections cannot move a retained generation backward. Monotonic
  // elapsed time also ensures subsequent timers progress after a wall rollback.
  if (wallNow > elapsedNow) {
    latestProgrammeDisplayClock = { generation, wallAt: wallNow, monotonicAt: monotonicNow };
  }
  return retainedNow;
}

function useProgrammeEvidenceRefresh(feed) {
  const [, refresh] = useReducer(revision => revision + 1, 0);
  useEffect(() => {
    let timer = null;
    let disposed = false;
    const schedule = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (disposed) return;
      const now = observedProgrammeDisplayNow(feed);
      const deadline = nextAgentsProgrammeRefreshAt(feed, now);
      if (deadline !== null) timer = setTimeout(recheck, Math.max(1, deadline - now));
    };
    const recheck = () => {
      if (disposed) return;
      refresh();
      schedule();
    };
    // Refresh now in case a hidden/background tab missed a timer or the feed changed.
    recheck();
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      disposed = true;
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [feed]);
  return observedProgrammeDisplayNow(feed);
}
function CanonicalProgrammeStages({ evidence }) {
  const hasCounts = evidence.classifications.some(metric => metric.count !== null);
  return (
    <section className="conveyor-goal-track" data-testid="conveyor-goals">
      <div className="conveyor-goal-track__header">
        <span className="uplift-kicker">GOAL CONVEYOR</span>
        <h4>Programme handoffs</h4>
        <p>{evidence.current ? 'Reported checkpoint and cycle observations.' : 'Stale overview. No current handoffs established.'}</p>
      </div>
      {hasCounts ? (
        <div className="conveyor-goal-track__header">
          <strong>Durable goal classifications</strong>
          <p>Not worker queue depth or counts by stage. {countLabel(evidence.uncertainGoalCount)} stale or unverified records.</p>
          <dl>{evidence.classifications.map(metric => (
            <div key={metric.label}><dt>{metric.label}</dt><dd>{countLabel(metric.count)}</dd></div>
          ))}</dl>
        </div>
      ) : <p>Goal classifications unavailable.</p>}
      <div className="conveyor-goal-stages">
        {evidence.stages.map(stage => (
          <div key={stage.id} className="conveyor-stage" data-programme-stage={stage.id}>
            <div className="conveyor-stage__header">
              <strong>{stage.label}</strong><span className="conveyor-stage__count">{stage.status}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}


// Blocker impact radar component
function BlockerImpactRadar({ blockers }) {
  const severityLevels = {
    'critical': { color: '#ff6b6b', label: 'Critical' },
    'high': { color: '#ffd93d', label: 'High' },
    'medium': { color: '#6bcf7f', label: 'Medium' },
    'low': { color: '#4d90fe', label: 'Low' }
  };

  const groupedBlockers = blockers?.reduce((acc, blocker) => {
    (acc[blocker.severity] ||= []).push(blocker);
    return acc;
  }, {});

  return (
    <section className="blocker-impact-radar" data-testid="blocker-radar">
      <div className="uplift-section-heading">
        <div>
          <span className="uplift-kicker">BLOCKER RADAR</span>
          <h4>Impact Assessment</h4>
        </div>
        <span>{Array.isArray(blockers) ? blockers.length : 'UNKNOWN'} reported blockers</span>
      </div>

      <div className="blocker-impact-grid">
        {Object.entries(groupedBlockers || {}).map(([severity, items]) => (
          <div key={severity} className={`blocker-severity-group ${severity}`}>
            <h5 style={{ color: severityLevels[severity]?.color }}>
              {severityLevels[severity]?.label || severity}
            </h5>
            <ul>
              {items.slice(0, 3).map((blocker, i) => (
                <li key={i}>
                  <span className="blocker-title">{blocker.title}</span>
                  <span className="blocker-impact">Impact: {blocker.impact || 'Unknown'}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

// Proof ladder component

function ProofLadder({ proofs }) {
  // The current workspace projection has no authenticated release-stage
  // receipt contract. An arbitrary array (including source-only proofs) must
  // never promote review, installation, runtime or operator acceptance.
  const stages = ['Source reviewed', 'Merged', 'Installed', 'Live verified', 'Operator verified'];
  return (
    <section className="proof-ladder" data-testid="proof-ladder">
      <div className="uplift-section-heading">
        <div><span className="uplift-kicker">PROOF LADDER</span><h4>Release evidence</h4></div>
        <strong>{Array.isArray(proofs) ? proofs.length : 'UNKNOWN'} proof references</strong>
      </div>
      <div className="proof-ladder__track">
        {stages.map(stage => (
          <div key={stage} className="proof-ladder__rung">
            <span className="proof-ladder__label">{stage}</span>
            <span className="proof-ladder__threshold">UNPROVEN</span>
          </div>
        ))}
      </div>
      <p>Stage-specific release receipts are not connected. Reference count never verifies a stage.</p>
    </section>
  );
}

// Show canonical evidence without treating chronology as a completion receipt.
function EventTimelineFlywheel({ events }) {
  const displayed = events.slice(0, 8);
  return (
    <section className="event-timeline-flywheel" data-testid="event-timeline">
      <div className="uplift-section-heading">
        <div><span className="uplift-kicker">FLYWHEEL EVIDENCE</span><h4>Recent evidence timeline</h4></div>
        <span>{displayed.length > 0 ? `Showing ${displayed.length} of ${events.length} projected records` : 'Timeline unavailable'}</span>
      </div>
      {displayed.length > 0 ? (
        <div className="event-timeline">
          {displayed.map((event, i) => (
            <article key={i} className={`timeline-event ${truthClass(event.truth)}`}>
              <div className="timeline-event__marker" aria-hidden="true" />
              <div className="timeline-event__content">
                <header>
                  <strong>{event.type || 'Unknown record type'}</strong>
                  {event.at ? <time dateTime={event.at}>{event.at}</time> : <span>Time unknown</span>}
                </header>
                <p>{event.summary || 'Summary unavailable'}</p>
                <small>{event.participantId || 'UNKNOWN'} · {event.missionId || 'Mission unknown'} · {event.truth || 'UNKNOWN'} · {countLabel(event.proofCount)} proof references</small>
              </div>
            </article>
          ))}
        </div>
      ) : <p>No recent records are available in the current projection. This does not establish that no work happened.</p>}
    </section>
  );
}

// Executive overview component
function ExecutiveOverview({ stats, summary, programmeEvidence }) {
  const hasRuntimeRoster = Number.isInteger(stats.runtimeVisibleAgents) && stats.runtimeVisibleAgents > 0;
  const acting = hasRuntimeRoster && Number.isInteger(stats.actingAgents) && stats.actingAgents >= 0
    && stats.actingAgents <= stats.runtimeVisibleAgents ? stats.actingAgents : 'UNKNOWN';
  return (
    <section className="executive-overview" data-testid="executive-overview">
      <div className="executive-overview__grid">
        <article className="executive-stat-card">
          <span className="executive-stat-label">Runtime-visible agents</span>
          <strong className="executive-stat-value">{countLabel(stats.runtimeVisibleAgents)}</strong>
          <small>Reported acting: {acting}</small>
        </article>

        <article className="executive-stat-card">
          <span className="executive-stat-label">Open goal records</span>
          <strong className="executive-stat-value">{countLabel(programmeEvidence?.classifications[0]?.count)}</strong>
          <small>{programmeEvidence?.current ? 'durable goal classification' : 'current count not established'}</small>
        </article>

        <article className="executive-stat-card">
          <span className="executive-stat-label">Active Blockers</span>
          <strong className={`executive-stat-value ${stats.activeBlockers > 0 ? 'attention' : ''}`}>{countLabel(stats.activeBlockers)}</strong>
          <small>require attention</small>
        </article>

        <article className="executive-stat-card">
          <span className="executive-stat-label">Proof Accumulated</span>
          <strong className="executive-stat-value">{countLabel(stats.totalProofs)}</strong>
          <small>evidence units</small>
        </article>
      </div>

      {summary ? (
        <div className="executive-summary">
          <span className="uplift-kicker">MISSION STATUS</span>
          <p>{summary}</p>
        </div>
      ) : null}
    </section>
  );
}

// User-selected decorative design, retained locally by projected stable agent ID.
function avatarStorage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null; }
  catch { return null; }
}
function AgentAppearance({ agent, identity, preferences, onChange, saved }) {
  const role = avatarRole(agent);
  const selectedDesign = selectedAvatarDesign(agent, identity, preferences);
  const choices = AVATAR_ROLES[role].choices;
  const displayChoices = [...choices.filter(design => design.id.endsWith('.v2')), ...choices.filter(design => !design.id.endsWith('.v2'))];
  return <section className="agent-appearance" aria-label="Avatar appearance">
    <h5>Avatar design</h5>
    <p>Decorative {AVATAR_ROLES[role].label.toLowerCase()} concept only. Motion is not an activity signal; no 3D model is assigned.</p>
    {!identity ? <p>Unknown or ambiguous identity: designs are previews only.</p> :
      <p>{selectedDesign ? `Selected: ${selectedDesign.label}${selectedDesign.id.endsWith('.v1') ? ' · Legacy portrait' : ''}` : 'Choose avatar: no appearance has been selected for this agent.'}</p>}
    <div className="agent-appearance__choices">
      {displayChoices.map(design => <button key={design.id} type="button"
        className="agent-appearance__choice" aria-pressed={design.id === selectedDesign?.id}
        disabled={!identity} onClick={() => onChange({ ...preferences, selections: { [identity]: design.id,
          ...Object.fromEntries(Object.entries(preferences.selections).filter(([id]) => id !== identity)) } })}>
        <AgentRoleAvatar agent={agent} design={design} animated={preferences.motion && design.id === selectedDesign?.id} />
        <strong>{design.label}</strong><small>{design.id.endsWith('.v2') ? 'Refined full-body' : 'Legacy portrait'} · {design.silhouette} · {design.material}</small>
      </button>)}
    </div>
    <label className="agent-appearance__motion"><input type="checkbox" checked={preferences.motion}
      onChange={event => onChange({ ...preferences, motion: event.target.checked })} /> Animate avatar appearance</label>
    <small>System reduced-motion preference always wins. Selection is local to this browser.</small>
    {saved === false && <p role="status">Browser storage unavailable; this choice is temporary.</p>}
    {saved === 'capacity' && <p role="status">Avatar selection limit reached. Your existing choices are unchanged; you can still change an existing selection.</p>}
  </section>;
}

// Main component with deluxe animated interface
export default function AgentsWorkspaceCanvas({
  view,
  selectedAgentId = '',
  onSelectAgent,
  dashboardFeed,
}) {
  const agents = Array.isArray(view?.agents) ? view.agents : [];
  const selected = agents.find((agent) => agent.agentId === selectedAgentId)
    || agents.find((agent) => agent.acting)
    || agents[0]
    || null;
  const stats = view?.stats || {};
  const [avatarPreferences, setAvatarPreferences] = useState(() => readAvatarPreferences(avatarStorage()));
  const [avatarSaved, setAvatarSaved] = useState(null);
  const designFor = agent => selectedAvatarDesign(agent, avatarIdentity(agent, agents), avatarPreferences);
  const changeAppearance = value => {
    if (exceedsAvatarSelectionLimit(value)) { setAvatarSaved('capacity'); return; }
    const next = normalizeAvatarPreferences(value);
    setAvatarPreferences(next);
    setAvatarSaved(saveAvatarPreferences(avatarStorage(), next));
  };


  // Extract deluxe data from view
  const programmeNow = useProgrammeEvidenceRefresh(dashboardFeed);
  const programmeEvidence = readAgentsProgrammeEvidence(dashboardFeed, programmeNow);
  const blockers = Array.isArray(view?.blockers) ? view.blockers : null;
  const proofs = Array.isArray(view?.proofs) ? view.proofs : null;
  const timelineEvents = Array.isArray(view?.timeline) ? view.timeline : [];

  return (
    <section className="uplift-workspace uplift-workspace--agents uplift-workspace--deluxe" data-testid="agents-uplift-workspace-deluxe">
      {/* Animated background constellation */}
      <div className="agent-constellation-bg">
        {agents.slice(0, 12).map((agent, i) => (
          <AgentConstellationNode
            key={agent.agentId}
            agent={agent}
            isSelected={selected?.agentId === agent.agentId}
            isActing={agent.acting === true}
            onClick={() => onSelectAgent?.(agent.agentId)}
            index={i}
            design={designFor(agent)}
          />
        ))}
      </div>

      {/* Executive Overview Header */}
      <header className="uplift-workspace__hero uplift-hero--deluxe">
        <div>
          <span className="uplift-kicker">AGENT INTELLIGENCE OBSERVATORY</span>
          <h3>Mission Control Console</h3>
          <p>Agent constellation and available evidence for the goal conveyor, blockers, proof and Flywheel activity.</p>
        </div>
        <div className={`uplift-truth-orb ${truthClass(view?.sourceTruth)}`}>
          <span>Evidence Fabric</span>
          <strong>{view?.sourceTruth || 'UNKNOWN'}</strong>
        </div>
      </header>

      {/* Executive Overview Stats */}
      <ExecutiveOverview stats={stats} summary={view?.executiveSummary} programmeEvidence={programmeEvidence} />

      {/* Main content grid */}
      <div className="uplift-deluxe-grid">
        {/* Left column: Agent Cards */}
        <section className="uplift-deluxe-column" data-testid="agents-list">
          <div className="uplift-section-heading">
            <div>
              <span className="uplift-kicker">AGENT FLEET</span>
              <h4>Agent Constellation</h4>
            </div>
            <span>{agents.length} agents discovered</span>
          </div>

          <div className="agent-deluxe-card-grid">
            {agents.map((agent) => (
              <AgentCard
                key={agent.agentId}
                agent={agent}
                isSelected={selected?.agentId === agent.agentId}
                onClick={() => onSelectAgent?.(agent.agentId)}
                  design={designFor(agent)}
                  motion={avatarPreferences.motion}
                  canChoose={Boolean(avatarIdentity(agent, agents))}
              />
            ))}
          </div>
        </section>

        {/* Right column: Conveyor, Blockers, Proofs, Timeline */}
        <aside className="uplift-deluxe-sidebar">
          {programmeEvidence ? (
            <CanonicalProgrammeStages evidence={programmeEvidence} />
          ) : (
            <section className="conveyor-goal-track" data-testid="conveyor-evidence-unavailable">
              <div className="conveyor-goal-track__header">
                <span className="uplift-kicker">GOAL CONVEYOR</span>
                <h4>Stage evidence unavailable</h4>
                <p>Programme stage assignments and counts are not published in this Agents view.</p>
              </div>
            </section>
          )}

          {blockers?.length > 0 ? (
            <BlockerImpactRadar blockers={blockers} />
          ) : (
            <section className="blocker-impact-radar" data-testid="blocker-evidence-summary">
              <div className="uplift-section-heading"><div>
                <span className="uplift-kicker">BLOCKER RADAR</span>
                <h4>Fleet-wide severity evidence unavailable</h4>
              </div></div>
              <p>Agent gap reports do not establish fleet-wide blocker severity.</p>
              {programmeEvidence?.currentBlocker ? (
                <div><strong>Current programme bottleneck: {programmeEvidence.currentBlocker.title}</strong>
                  <p>{programmeEvidence.currentBlocker.reason || 'Reason unavailable'} · {programmeEvidence.currentBlocker.owner || 'Owner unknown'}</p>
                </div>
              ) : <p>Current programme bottleneck unverified.</p>}
              {programmeEvidence?.historicalBlocker ? <p>Last reported build blocker (historical): {programmeEvidence.historicalBlocker}</p> : null}
              {programmeEvidence?.attention.length > 0 ? (
                <div><strong>{programmeEvidence.current ? 'Reported operator attention reasons' : 'Historical operator attention reasons'}</strong>
                  <ul>{programmeEvidence.attention.map(reason => <li key={reason}>{reason}</li>)}</ul>
                </div>
              ) : null}
              {selected?.currentGaps?.length > 0 ? (
                <div><strong>{selected.displayName}: reported gaps</strong>
                  <ul>{selected.currentGaps.slice(0, 3).map((gap, index) => (
                    <li key={index}>{gap.summary || 'Gap details unavailable'}</li>
                  ))}</ul>
                </div>
              ) : <p>No current gap report for the selected agent is available here.</p>}
            </section>
          )}

          <ProofLadder proofs={proofs} />
          {proofs === null && selected ? (
            <p className="muted" data-testid="agent-proof-reference-summary">
              {selected.displayName}: {evidenceCountLabel(selected.proofCount, selected.sharedWorkspaceTruth)} reported proof references.
              See Shared Workspace Proof Index for available claims; references do not verify release stages.
            </p>
          ) : null}

          <EventTimelineFlywheel events={timelineEvents} />
        </aside>
      </div>

      <details className="agents-deluxe-canonical-evidence">
        <summary>Inspect canonical agent evidence</summary>
        <CanonicalAgentEvidence view={view} selectedAgentId={selectedAgentId} onSelectAgent={onSelectAgent} />
      </details>
      {/* Selected agent detail panel */}
      {selected ? (
        <section className="uplift-deluxe-detail-panel" data-testid="agent-detail-panel">
          <header className="uplift-section-heading">
            <div>
              <span className="uplift-kicker">AGENT DETAILED INTELLIGENCE</span>
              <h4>{selected.displayName}</h4>
            </div>
            <span className={`uplift-status-chip ${truthClass(selected.sharedWorkspaceTruth)}`}>
              {selected.sharedWorkspaceTruth}
            </span>
          </header>

            <AgentAppearance agent={selected} identity={avatarIdentity(selected, agents)} preferences={avatarPreferences}
              onChange={changeAppearance} saved={avatarSaved} />

          <div className="agent-detail-grid">
            <dl className="agent-detail-info">
              <div><dt>Role</dt><dd>{selected.role}</dd></div>
              <div><dt>Runtime State</dt><dd>{selected.state}</dd></div>
              <div><dt>Latest mission evidence</dt><dd>{selected.latestMissionId || 'UNKNOWN'}</dd></div>
              <div><dt>Proof References</dt><dd>{evidenceCountLabel(selected.proofCount, selected.sharedWorkspaceTruth)}</dd></div>
              <div><dt>Capability Gaps</dt><dd>{evidenceCountLabel(selected.capabilityGapCount, selected.sharedWorkspaceTruth)}</dd></div>
              <div><dt>Operator Interventions</dt><dd>{evidenceCountLabel(selected.operatorInterventionCount, selected.sharedWorkspaceTruth)}</dd></div>
              <div className="wide"><dt>Latest Evidence Summary</dt><dd>{selected.latestSummary || 'No summary available'}</dd></div>
              <div className="wide"><dt>Runtime Reason</dt><dd>{selected.stateReason || 'No reason provided'}</dd></div>
            </dl>

            {selected.dimensions && selected.dimensions.length > 0 ? (
              <div className="agent-detail-capability-vector">
                <h5>Capability Vector Analysis</h5>
                <div className="agent-capability-vector">
                  {Object.entries(DIMENSION_LABELS).map(([id, label]) => {
                    const dimension = selected.dimensions.find((entry) => entry.id === id);
                    return (
                      <div className="agent-vector-row" key={id}>
                        <span>{label}</span>
                        <div className={`agent-vector-track ${truthClass(dimension?.status)}`}><i /></div>
                        <strong>{dimension?.status || 'UNKNOWN'}</strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Next action indicator */}
      <div className="uplift-next-action">
        <span>Next Fleet Move</span>
        <strong>{view?.exactNextAction || 'Awaiting next directive'}</strong>
      </div>
    </section>
  );
}

const EVIDENCE_DIMENSION_LABELS = Object.freeze({
  'reasoning-quality': 'Reasoning quality',
  'execution-reliability': 'Execution reliability',
  'proof-quality': 'Proof quality',
  'recovery-ability': 'Recovery ability',
  'tool-coverage': 'Tool coverage',
  'operator-intervention': 'Operator independence',
  'calibration-readiness': 'Calibration readiness',
});

function evidenceTruthClass(value = '') {
  const normalized = String(value || 'UNKNOWN').toUpperCase();
  if (['CURRENT', 'EVIDENCED', 'ACTING', 'ACTIVE', 'READY'].includes(normalized)) return 'current';
  if (normalized === 'STALE' || normalized === 'WATCH') return 'stale';
  if (['CONFLICTING', 'NEEDS_UPLIFT', 'BLOCKED', 'FAILED', 'CRITICAL', 'HIGH', 'MEDIUM'].includes(normalized)) return 'attention';
  return 'unknown';
}

function display(value, fallback = 'UNKNOWN') {
  const out = String(value ?? '').trim();
  return out || fallback;
}

function agentInitials(agent) {
  return String(agent?.displayName || agent?.agentId || '?')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1).toUpperCase())
    .join('');
}

function DimensionChips({ values = [], tone = 'unknown' }) {
  if (!values.length) return <span className="agent-empty-copy">None evidenced.</span>;
  return (
    <div className="agent-dimension-chips">
      {values.map((value) => <span className={tone} key={value}>{EVIDENCE_DIMENSION_LABELS[value] || value}</span>)}
    </div>
  );
}

function CanonicalAgentEvidence({ view, selectedAgentId = '', onSelectAgent }) {
  const agents = Array.isArray(view?.agents) ? view.agents : [];
  const upliftQueue = Array.isArray(view?.upliftQueue) ? view.upliftQueue : [];
  const selected = agents.find((agent) => agent.agentId === selectedAgentId)
    || agents.find((agent) => agent.acting)
    || upliftQueue[0]
    || agents[0]
    || null;
  const stats = view?.stats || {};
  const selectedTimeline = selected?.evidenceTimeline || [];

  return (
    <section className="uplift-workspace uplift-workspace--agents agents-intelligence-observatory" data-testid="agents-uplift-workspace">
      <header className="uplift-workspace__hero agents-observatory-hero">
        <div>
          <span className="uplift-kicker">AGENT FABRIC · FLYWHEEL · SHARED WORKSPACE</span>
          <h3>Agents Intelligence Observatory</h3>
          <p>See who every evidence-bearing agent is, what it can currently do, why the Flywheel wants to lift it, who owns the gap, and what capability frontier comes next.</p>
        </div>
        <div className={'uplift-truth-orb ' + evidenceTruthClass(view?.sourceTruth)}>
          <span>Evidence fabric</span>
          <strong>{view?.sourceTruth || 'UNKNOWN'}</strong>
        </div>
      </header>

      <div className="uplift-stat-deck agent-stat-deck">
        <article><span>Runtime agents</span><strong>{stats.runtimeVisibleAgents ?? 0}</strong><small>Visible to Stephanos now</small></article>
        <article className={stats.agentsNeedingUplift ? 'attention' : ''}><span>Need uplift</span><strong>{evidenceCountLabel(stats.agentsNeedingUplift, view?.sourceTruth)}</strong><small>{view?.sourceTruth === 'CURRENT' ? 'Current Flywheel red set' : 'Current Flywheel state unproven'}</small></article>
        <article><span>Reported gaps</span><strong>{evidenceCountLabel(stats.currentGapSignals, view?.sourceTruth)}</strong><small>Unresolved capability signals</small></article>
        <article><span>Resolved history</span><strong>{stats.resolvedHistoricalGaps ?? 0}</strong><small>Still visible, no false red</small></article>
        <article><span>Evidence-backed</span><strong>{evidenceCountLabel(stats.evidencedAgents, view?.sourceTruth)}</strong><small>No current uplift signal</small></article>
        <article><span>Unknown</span><strong>{stats.unknownAgents ?? 0}</strong><small>Needs measurement, not guessing</small></article>
      </div>

      <section className="uplift-deck-card agent-uplift-queue" data-testid="agents-uplift-queue">
        <div className="uplift-section-heading">
          <div><span className="uplift-kicker">FLYWHEEL UPLIFT QUEUE</span><h4>Who needs help, and why?</h4></div>
          <span>{view?.sourceTruth === 'CURRENT' ? upliftQueue.length + ' reported participant(s)' : 'Current participation unproven'}</span>
        </div>
        {upliftQueue.length ? (
          <div className="agent-uplift-queue-grid">
            {upliftQueue.map((agent) => (
              <button
                type="button"
                key={agent.agentId}
                className={'agent-uplift-queue-card ' + evidenceTruthClass(agent.upliftPriority) + (agent.agentId === selected?.agentId ? ' selected' : '')}
                onClick={() => onSelectAgent?.(agent.agentId)}
              >
                <div className="agent-uplift-queue-head">
                  <span className="agent-constellation-avatar">{agentInitials(agent)}</span>
                  <div>
                    <strong>{agent.displayName}</strong>
                    <small>{display(agent.role)} · {display(agent.state)}</small>
                  </div>
                  <b className={'agent-priority-pill ' + evidenceTruthClass(agent.upliftPriority)}>{display(agent.upliftPriority)}</b>
                </div>
                <div className="agent-uplift-queue-metrics">
                  <span>{agent.upliftNeedCount ?? 0} weak dimension(s)</span>
                  <span>{agent.capabilityGapCount ?? 0} current gap(s)</span>
                  <span>{agent.proofCount ?? 0} proof ref(s)</span>
                </div>
                <p><b>Why uplift?</b> {agent.currentGaps?.[0]?.summary || agent.latestSummary || 'The scorecard contains an unresolved uplift signal.'}</p>
                <small className="agent-uplift-next">{display(agent.nextUpliftAction, 'No next uplift action published.')}</small>
              </button>
            ))}
          </div>
        ) : (
          <div className="agent-empty-state">
            <strong>{view?.sourceTruth === 'CURRENT' ? 'No current Flywheel uplift queue.' : 'Current Flywheel uplift queue is unknown.'}</strong>
            <span>Historical failures remain visible below, but none are allowed to pin a false red state without a current unresolved signal.</span>
          </div>
        )}
      </section>

      <section className="uplift-deck-card" data-testid="agents-constellation">
        <div className="uplift-section-heading">
          <div><span className="uplift-kicker">WHO IS HERE?</span><h4>Agent Constellation</h4></div>
          <span>Acting: {view?.actingAgentId || 'UNKNOWN'}</span>
        </div>
        <div className="agent-constellation-grid">
          {agents.map((agent) => (
            <button
              type="button"
              key={agent.agentId}
              onClick={() => onSelectAgent?.(agent.agentId)}
              className={'agent-constellation-card ' + evidenceTruthClass(agent.sharedWorkspaceTruth) + (agent.agentId === selected?.agentId ? ' selected' : '') + (agent.acting ? ' acting' : '')}
              data-agent-id={agent.agentId}
            >
              <span className="agent-constellation-avatar">{agentInitials(agent)}</span>
              <span className="agent-constellation-copy">
                <strong>{agent.displayName}</strong>
                <small>{agent.role} · {agent.state}</small>
                <em>{agent.latestMissionId && agent.latestMissionId !== 'UNKNOWN' ? agent.latestMissionId : 'No mission evidence in this view'}</em>
              </span>
              <span className="agent-constellation-badges">
                <b className={evidenceTruthClass(agent.upliftState)}>{display(agent.upliftState)}</b>
                <b>{agent.proofCount ?? 0} proof</b>
                <b>{evidenceCountLabel(agent.capabilityGapCount, agent.sharedWorkspaceTruth)} reported gaps</b>
                <b>{agent.resolvedGapCount ?? 0} resolved</b>
              </span>
            </button>
          ))}
        </div>
      </section>

      {selected ? (
        <>
          <section className="uplift-deck-card agent-passport" data-testid="agents-selected-evidence">
            <div className="uplift-section-heading">
              <div>
                <span className="uplift-kicker">AGENT PASSPORT</span>
                <h4>{selected.displayName}</h4>
              </div>
              <div className="agent-passport-status">
                <span className={'uplift-status-chip ' + evidenceTruthClass(selected.sharedWorkspaceTruth)}>{selected.sharedWorkspaceTruth}</span>
                <span className={'uplift-status-chip ' + evidenceTruthClass(selected.upliftPriority)}>{display(selected.upliftPriority)}</span>
              </div>
            </div>
            <div className="agent-passport-grid">
              <article><span>Identity</span><strong>{selected.agentId}</strong><small>{selected.role}</small></article>
              <article><span>Runtime state</span><strong>{selected.state}</strong><small>{selected.stateReason}</small></article>
              <article><span>Latest mission evidence</span><strong>{selected.latestMissionId || 'UNKNOWN'}</strong><small>{selected.acting === true ? 'Runtime reports acting; mission association not established' : 'Runtime does not report this agent acting'}</small></article>
              <article><span>Flywheel verdict</span><strong>{display(selected.upliftState)}</strong><small>{selected.upliftNeedCount ?? 0} weak dimension(s)</small></article>
              <article><span>Evidence</span><strong>{selected.evidenceCount ?? 0} records</strong><small>{selected.proofCount ?? 0} proof refs · {selected.calibrationVerdict || 'UNKNOWN'} calibration</small></article>
              <article><span>Gap history</span><strong>{selected.capabilityGapCount ?? 0} live</strong><small>{selected.resolvedGapCount ?? 0} resolved of {selected.historicalGapCount ?? 0} historical</small></article>
            </div>

            <div className="agent-passport-band">
              <div>
                <span className="uplift-kicker">WHAT CAN THIS AGENT DO NOW?</span>
                {selected.capabilities?.length ? (
                  <div className="agent-capability-pills">{selected.capabilities.map((capability) => <b key={capability}>{capability}</b>)}</div>
                ) : <span className="agent-empty-copy">No runtime capabilities are published for this identity. Stephanos will not invent them.</span>}
              </div>
              <div>
                <span className="uplift-kicker">LATEST EVIDENCE</span>
                <p>{selected.latestSummary}</p>
                <small>{selected.latestEvidenceAt || 'Evidence time unknown'}</small>
              </div>
            </div>
          </section>

          <div className="uplift-workspace__split agent-analysis-split">
            <section className="uplift-deck-card" data-testid="agents-selected-uplift-profile">
              <div className="uplift-section-heading">
                <div><span className="uplift-kicker">AGENT SCORECARD</span><h4>Capability Vector · what the Flywheel can prove</h4></div>
                <span>{selected.upliftNeedCount ?? 0} uplift signal(s)</span>
              </div>
              <div className="agent-capability-vector agent-capability-vector--detailed">
                {Object.entries(EVIDENCE_DIMENSION_LABELS).map(([id, label]) => {
                  const dimension = (selected.dimensions || []).find((entry) => entry.id === id);
                  return (
                    <div className="agent-vector-row agent-vector-row--detailed" key={id}>
                      <span>{label}</span>
                      <div className={'agent-vector-track ' + evidenceTruthClass(dimension?.status)}><i /></div>
                      <strong>{dimension?.status || 'UNKNOWN'}</strong>
                      <small>{dimension?.detail || 'No evidence-backed dimension detail is published.'}</small>
                      <em>+{dimension?.positiveSignals ?? 0} / -{dimension?.negativeSignals ?? 0}</em>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="uplift-deck-card agent-growth-frontier" data-testid="agents-growth-frontier">
              <div className="uplift-section-heading">
                <div><span className="uplift-kicker">GROWTH FRONTIER</span><h4>Who this agent can become next</h4></div>
                <span>Evidence-bound, not authority expansion</span>
              </div>
              <div className="agent-frontier-grid">
                <div>
                  <span className="uplift-kicker">EVIDENCED STRENGTHS</span>
                  <DimensionChips values={selected.evidencedDimensions} tone="current" />
                </div>
                <div>
                  <span className="uplift-kicker">NEEDS UPLIFT</span>
                  <DimensionChips values={selected.dimensionsNeedingUplift} tone="attention" />
                </div>
                <div>
                  <span className="uplift-kicker">UNKNOWN / UNMEASURED</span>
                  <DimensionChips values={selected.unknownDimensions} tone="unknown" />
                </div>
              </div>
              <div className="uplift-next-action agent-next-uplift">
                <span>Next capability move</span>
                <strong>{display(selected.nextUpliftAction)}</strong>
              </div>
              <p className="agent-frontier-note">The frontier describes the next evidence-backed capability to teach or prove. It never grants new authority by itself.</p>
            </section>
          </div>

          <section className="uplift-deck-card agent-flywheel-diagnosis" data-testid="agents-flywheel-diagnosis">
            <div className="uplift-section-heading">
              <div><span className="uplift-kicker">FLYWHEEL DIAGNOSIS</span><h4>Current gaps vs resolved history</h4></div>
              <span>{evidenceCountLabel(selected.capabilityGapCount, selected.sharedWorkspaceTruth)} reported · {selected.resolvedGapCount ?? 0} resolved</span>
            </div>
            <div className="agent-gap-columns">
              <div>
                <span className="uplift-kicker">CURRENT GAPS · WHY UPLIFT?</span>
                {selected.currentGaps?.length ? (
                  <div className="agent-gap-list">
                    {selected.currentGaps.map((gap) => (
                      <article className="agent-gap-card attention" key={gap.gapId}>
                        <div><strong>{gap.capabilityId}</strong><span>{display(gap.state, 'OPEN')}</span></div>
                        <p>{gap.summary}</p>
                        <small>Owner: {gap.owner} · observed {gap.observedAtUtc || 'time unknown'} · proof {gap.proofRefs?.length ?? 0}</small>
                      </article>
                    ))}
                  </div>
                ) : <span className="agent-empty-copy">No unresolved capability gap is currently evidenced.</span>}
              </div>
              <div>
                <span className="uplift-kicker">RESOLVED HISTORY · STILL REMEMBERED</span>
                {selected.resolvedGaps?.length ? (
                  <div className="agent-gap-list">
                    {selected.resolvedGaps.slice(0, 8).map((gap) => (
                      <article className="agent-gap-card current" key={gap.gapId}>
                        <div><strong>{gap.capabilityId}</strong><span>RESOLVED</span></div>
                        <p>{gap.summary}</p>
                        <small>Recovered {gap.resolvedAtUtc || 'time unknown'} · recovery proof {gap.resolvedByProofRefs?.length ?? 0}</small>
                      </article>
                    ))}
                  </div>
                ) : <span className="agent-empty-copy">No superseded historical gap is published for this agent.</span>}
              </div>
            </div>
          </section>

          <section className="uplift-deck-card agent-evidence-timeline" data-testid="agents-evidence-timeline">
            <div className="uplift-section-heading">
              <div><span className="uplift-kicker">EVIDENCE TIMELINE</span><h4>What has actually happened to this agent</h4></div>
              <span>{selectedTimeline.length} recent matching record(s)</span>
            </div>
            {selectedTimeline.length ? (
              <ol className="uplift-timeline">
                {selectedTimeline.map((entry, index) => (
                  <li className={evidenceTruthClass(entry.truth)} key={(entry.at || 'unknown') + '-' + index}>
                    <span className="uplift-timeline-marker" aria-hidden="true" />
                    <div>
                      <div className="uplift-timeline-meta"><strong>{entry.type}</strong><span>{entry.missionId || 'mission unknown'}</span><span>{entry.at || 'time unknown'}</span></div>
                      <p>{entry.summary}</p>
                      <small>{entry.proofCount ?? 0} proof ref(s)</small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : <span className="agent-empty-copy">No recent matching timeline record is present in the current projection.</span>}
          </section>
        </>
      ) : null}

      <div className="uplift-next-action">
        <span>Fleet next move</span>
        <strong>{view?.exactNextAction || 'No next action published.'}</strong>
      </div>
    </section>
  );
}
