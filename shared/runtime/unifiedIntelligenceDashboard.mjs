import { flywheelLearningEngine } from './flywheelLearningEngine.mjs';
import { conversationMemory } from './conversationMemory.mjs';

/**
 * Unified Intelligence Dashboard - DELUXE EDITION
 *
 * Combines memory effectiveness, learning metrics, and cross-system bridge performance
 * into a single visible intelligence score on the launcher.
 *
 * This is the "deluxe" upgrade that shows combined Stephanos AI + Flywheel Agent
 * effectiveness in real-time.
 *
 * @version 1.0.0 DELUXE
 * @since 2026-12-23
 */

// Update interval for dashboard refresh (ms)
const UPDATE_INTERVAL_MS = 15_000; // Every 15 seconds
let interval=null, currentDashboard=null, updating=false;
let latestMetrics=null;

/**
 * Dashboard configuration and styling
 */
const DASHBOARD_CONFIG = Object.freeze({
  selector: '.unified-intelligence-dashboard',
  maxDisplayWidth: '800px',
  colors: {
    primary: '#06b6d4', // Cyan for intelligence score
    secondary: '#f59e0b', // Amber for warnings
    success: '#10b981', // Green for healthy metrics
    background: 'rgba(17, 24, 39, 0.95)', // Dark translucent
    border: 'rgba(6, 182, 212, 0.3)',
  },
});

/**
 * Create and inject unified intelligence dashboard into launcher
 */
const INTELLIGENCE_PROJECT = Object.freeze({ id:'unified-intelligence', name:'Intelligence', icon:'&#x1F9E0;' });
let stylesheetInstalled=false;
export function configureIntelligenceTile(container) {
  if (!container) return null;
  if (!container.__launcherIntelligenceTile) {
    container.__launcherIntelligenceTile = {
      project: INTELLIGENCE_PROJECT,
      withProjects(projects) {
        const list=Array.isArray(projects)?projects:[];
        return list.some(p=>String(p?.id||p?.folder||p?.name||'').trim().toLowerCase()===INTELLIGENCE_PROJECT.id) ? list : [...list,INTELLIGENCE_PROJECT];
      },
      mount(tile) {
        tile.classList.add('intelligence-project-tile');
        tile.setAttribute('aria-haspopup','dialog');
        const body=document.createElement('div');
        body.className='unified-intelligence-dashboard intelligence-tile-summary';
        body.setAttribute('aria-live','polite');
        tile.appendChild(body);
        if (!stylesheetInstalled) {
          const style=document.createElement('style');
          style.textContent=getDashboardStyles();
          document.head.appendChild(style);
          stylesheetInstalled=true;
        }
        updateDashboardDisplay(body,latestMetrics||{loading:true});
        startUnifiedIntelligenceUpdates(body);
      },
      open(tile) { openIntelligenceWorkspace(tile); },
    };
  }
  return container.__launcherIntelligenceTile;
}
export function createUnifiedIntelligenceDashboard() {
  return document.querySelector('#project-registry .intelligence-tile-summary');
}

/**
 * Start unified intelligence dashboard updates
 */
export function startUnifiedIntelligenceUpdates(dashboard = createUnifiedIntelligenceDashboard()) {
  if (!dashboard) return null;

  if (currentDashboard === dashboard && interval !== null) return dashboard;
  currentDashboard=dashboard;
  if(interval !== null) clearInterval(interval);
  const tick=async()=>{ if(updating || currentDashboard!==dashboard || dashboard.isConnected===false) return; updating=true; try{await updateDashboardWithLiveMetrics(dashboard)}finally{updating=false} };
  interval=setInterval(tick, UPDATE_INTERVAL_MS);
  void tick();
  return dashboard;
}

/**
 * Update dashboard with live metrics from all systems
 */
async function updateDashboardWithLiveMetrics(dashboard) {
  try {
    // Collect metrics from all sources
    const metrics = await collectUnifiedIntelligenceMetrics();

    // Update display
    latestMetrics=metrics;
    updateDashboardDisplay(dashboard, metrics);
    if (document.querySelector(".intelligence-workspace-dialog")?.open) refreshIntelligenceWorkspace();
  } catch (error) {
    console.warn('Failed to update unified intelligence dashboard:', error.message);
    updateDashboardDisplay(dashboard, { error: error.message });
  }
}

/**
 * Collect unified intelligence metrics from all systems
 */
const validCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
async function collectUnifiedIntelligenceMetrics() {
  const metrics = { loading:false, score:null, status:"unknown", statusText:"Local metrics available; combined score awaiting bridge evidence", learning:null, memory:null, bridge:null };
  try {
    const learning = flywheelLearningEngine.getImprovementStatus();
    metrics.learning = {patterns:validCount(learning?.patternsDetected), available:validCount(learning?.suggestionsAvailable), implemented:validCount(learning?.metrics?.suggestionsImplemented)};
  } catch { metrics.learning = null; }
  try {
    // Count existing session records; do not read or copy conversation contents.
    metrics.memory = {sessions:validCount(conversationMemory?.store?.size), topics:validCount(conversationMemory?.topicsIndex?.size)};
  } catch { metrics.memory = null; }
  // A separate bridge is not an authenticated live data source here. Do not initialize it or infer a score.
  if(!metrics.learning && !metrics.memory) metrics.statusText="Awaiting verified live metrics";
  return metrics;
}

/**
 * Update dashboard display with metrics
 */
function updateDashboardDisplay(dashboard,metrics) {
  const show=n=>Number.isSafeInteger(n)&&n>=0?String(n):'Not available';
  const row=(label,value)=>'<div class="intelligence-tile-value"><span>'+label+'</span><strong>'+value+'</strong></div>';
  const detail=metrics.loading?'Loading local metrics...':metrics.error?'Metrics temporarily unavailable':row('Learning patterns',show(metrics.learning?.patterns))+row('Remembered sessions',show(metrics.memory?.sessions))+row('Knowledge sharing','Awaiting data');
  dashboard.innerHTML='<div class="intelligence-tile-icon">&#x1F9E0;</div><div class="intelligence-tile-title">Intelligence</div><div class="intelligence-tile-detail">'+detail+'</div><div class="app-tile-action">Open Intelligence workspace &#8594;</div>';
}

function refreshIntelligenceWorkspace() {
  const dialog=document.querySelector(".intelligence-workspace-dialog");
  if (!dialog || !latestMetrics) return;
  const set=(key,val)=>{const node=dialog.querySelector("[data-intelligence-value=\""+key+"\"]");if(node)node.textContent=Number.isSafeInteger(val)&&val>=0?String(val):"Not available";};
  set("patterns",latestMetrics.learning?.patterns);set("available",latestMetrics.learning?.available);set("implemented",latestMetrics.learning?.implemented);
  set("sessions",latestMetrics.memory?.sessions);set("topics",latestMetrics.memory?.topics);
}
function openIntelligenceWorkspace(dashboard) {
  let dialog=document.querySelector(".intelligence-workspace-dialog");
  if (!dialog) {
    dialog=document.createElement("dialog");dialog.className="intelligence-workspace-dialog";
    dialog.setAttribute("aria-labelledby","intelligence-workspace-title");
    dialog.innerHTML=[
      "<div class=\"iw-header\"><div><p class=\"iw-kicker\">STEPHANOS INTELLIGENCE</p><h1 id=\"intelligence-workspace-title\">Intelligence workspace</h1><p>Explore measured learning, memory and shared knowledge. A result counts only when its evidence supports it.</p></div><button type=\"button\" class=\"iw-close\">Close</button></div>",
      "<div class=\"iw-grid\"><section><h2>Learning</h2><p class=\"iw-note\">Existing launcher learning engine, local activity counts.</p><dl><dt>Patterns detected</dt><dd data-intelligence-value=\"patterns\">Not available</dd><dt>Improvements available</dt><dd data-intelligence-value=\"available\">Not available</dd><dt>Improvements implemented</dt><dd data-intelligence-value=\"implemented\">Not available</dd></dl><a href=\"./apps/flywheel/learning-panel-v1.html\">Explore saved browser learning records &#8594;</a></section>",
      "<section><h2>Memory</h2><p class=\"iw-note\">Local session and topic counts, not proof of retained knowledge or recall.</p><dl><dt>Remembered sessions</dt><dd data-intelligence-value=\"sessions\">Not available</dd><dt>Topics</dt><dd data-intelligence-value=\"topics\">Not available</dd></dl><p>Evidence that lessons have been retrieved and reused: not yet connected.</p></section>",
      "<section><h2>Knowledge sharing</h2><p class=\"iw-note\">No verified cross-system metric feed in this launcher yet.</p><dl><dt>Combined score</dt><dd>Not available</dd><dt>Cross-system operations</dt><dd>Not available</dd></dl><p>Scores are not inferred from chat activity.</p></section></div>",
      "<section class=\"iw-evidence\"><h2>How growth will be proven</h2><ol><li>Identify a real problem and its evidence.</li><li>Test a correction and verify the original user-visible result.</li><li>Record the lesson and show a later verified reuse.</li></ol><p>Full Flywheel workspace is a separate canonical surface. Its guarded readiness currently needs verification; this local read-only view does not replace it.</p><a href=\"./apps/flywheel/index.html\">Open full Flywheel workspace (guarded) &#8594;</a></section>"
    ].join("");
    dialog.querySelector(".iw-close").addEventListener("click",()=>dialog.close());
    dialog.addEventListener("close",()=>document.querySelector("[data-tile-id=unified-intelligence]")?.focus());
    document.body.appendChild(dialog);
  }
  refreshIntelligenceWorkspace();
  if(!dialog.open)dialog.showModal();
}

/**
 * Get dashboard CSS styles
 */
function getDashboardStyles() {
  return `
    .unified-intelligence-dashboard {
      max-width: ${DASHBOARD_CONFIG.maxDisplayWidth};
      width: calc(100% - 24px);
      box-sizing: border-box;
      min-width: 0;
      margin: 10px auto;
      padding: 20px;
      background-color: ${DASHBOARD_CONFIG.colors.background};
      border: 1px solid ${DASHBOARD_CONFIG.colors.border};
      border-radius: 8px;
      box-shadow: 0 4px 6px rgba(0, 0, 0, 0.3);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
      color: #e5e7eb;
    }

    .intelligence-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid ${DASHBOARD_CONFIG.colors.border};
    }

    .intelligence-icon {
      font-size: 24px;
    }

    .intelligence-title {
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: 18px;
      font-weight: 600;
      color: ${DASHBOARD_CONFIG.colors.primary};
    }

    .intelligence-score {
      text-align: center;
      margin: 20px 0;
    }

    .score-value {
      font-size: 48px;
      font-weight: 700;
      color: ${DASHBOARD_CONFIG.colors.primary};
      text-shadow: 0 0 10px rgba(6, 182, 212, 0.5);
    }

    .intelligence-status {
      text-align: center;
      font-size: 16px;
      font-weight: 500;
      margin-bottom: 16px;
      padding: 8px 16px;
      border-radius: 4px;
      display: inline-block;
    }

    .intelligence-status[data-status='excellent'] {
      background-color: rgba(16, 185, 129, 0.2);
      color: #10b981;
    }

    .intelligence-status[data-status='good'] {
      background-color: rgba(6, 182, 212, 0.2);
      color: ${DASHBOARD_CONFIG.colors.primary};
    }

    .intelligence-status[data-status='developing'] {
      background-color: rgba(245, 158, 11, 0.2);
      color: ${DASHBOARD_CONFIG.colors.secondary};
    }

    .intelligence-breakdown {
      margin: 20px 0;
    }

    .breakdown-item {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 8px;
    }

    .breakdown-label {
      flex: 0 1 70px;
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: 14px;
      color: #9ca3af;
    }

    .breakdown-bar {
      flex: 1 1 auto;
      min-width: 0;
      height: 8px;
      background-color: rgba(255, 255, 255, 0.1);
      border-radius: 4px;
      overflow: hidden;
    }

    .breakdown-fill {
      height: 100%;
      transition: width 0.3s ease;
    }

    .breakdown-value {
      flex: 0 1 7.5rem;
      min-width: 0;
      overflow-wrap: anywhere;
      text-align: right;
      font-size: 14px;
      font-weight: 600;
    }

    .metric-source-state { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; font-size: 12px; color: #9ca3af; }

    .intelligence-details {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
      gap: 12px;
      margin: 20px 0;
      padding: 16px;
      background-color: rgba(255, 255, 255, 0.05);
      border-radius: 4px;
    }

    .detail-item {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }

    .detail-icon {
      font-size: 16px;
    }

    .detail-label {
      color: #9ca3af;
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .detail-value {
      font-weight: 600;
      color: ${DASHBOARD_CONFIG.colors.primary};
    }

    .intelligence-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 16px;
      padding-top: 12px;
      border-top: 1px solid ${DASHBOARD_CONFIG.colors.border};
      font-size: 12px;
      color: #6b7280;
    }

    .update-timer {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .deluxe-badge {
      background-color: rgba(245, 158, 11, 0.2);
      color: ${DASHBOARD_CONFIG.colors.secondary};
      padding: 4px 8px;
      border-radius: 4px;
      font-weight: 600;
    }

    .intelligence-project-tile .intelligence-tile-summary { width:100%; max-width:none; padding:0; margin:0; background:none; border:0; box-shadow:none; border-radius:0; }
    .intelligence-tile-icon {font-size:36px;line-height:1.2;} .intelligence-tile-title {margin-top:8px;font-size:inherit;font-weight:600;}
    .intelligence-tile-detail {display:grid;gap:6px;margin-top:12px;font-size:12px;text-align:left;} .intelligence-tile-value {display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;overflow-wrap:anywhere;} .intelligence-tile-value strong {color:#a5f3fc;}
    .intelligence-open { width:100%; box-sizing:border-box; background:rgba(6,182,212,.12); color:#a5f3fc; border:1px solid rgba(6,182,212,.5); border-radius:8px; cursor:pointer; text-align:center; font-size:15px; padding:12px 14px; font-weight:650; }
    .intelligence-open:hover,.intelligence-open:focus-visible { background:rgba(6,182,212,.22); outline:2px solid #67e8f9; outline-offset:2px; }
    .intelligence-workspace-dialog { width:min(940px,calc(100vw - 28px)); max-height:calc(100vh - 28px); padding:clamp(16px,3vw,32px); box-sizing:border-box; overflow:auto; color:#e5e7eb; background:#0e1b2d; border:1px solid #27788a; border-radius:14px; font-family:inherit; }
    .intelligence-workspace-dialog::backdrop { background:rgba(2,8,18,.77); }
    .iw-header { display:flex; justify-content:space-between; gap:16px; align-items:flex-start; flex-wrap:wrap; margin-bottom:18px; }
    .iw-header>div { flex:1; min-width:0; } .iw-header h1 { font-size:clamp(22px,4vw,34px); margin:6px 0; }
    .iw-kicker { color:#67e8f9; letter-spacing:.14em; font-size:11px; font-weight:700; margin:0; }
    .iw-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr)); gap:14px; }
    .iw-grid section,.iw-evidence { background:#14263a; border:1px solid #28475a; padding:16px; border-radius:10px; min-width:0; overflow-wrap:anywhere; }
    .iw-grid h2,.iw-evidence h2 { color:#67e8f9; font-size:18px; margin:0 0 10px; }
    .iw-note { color:#9ca3af; font-size:13px; } .iw-grid dl { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; } .iw-grid dt { min-width:0; } .iw-grid dd { margin:0; font-weight:700; color:#a5f3fc; }
    .iw-evidence { margin-top:14px; } .iw-evidence li { margin-bottom:7px; }
    .iw-close { border:1px solid #67e8f9; background:#1d4053; color:#e5e7eb; border-radius:8px; padding:10px 15px; cursor:pointer; }
    .intelligence-workspace-dialog a { color:#67e8f9; } .intelligence-workspace-dialog a:focus-visible,.iw-close:focus-visible { outline:2px solid #67e8f9; outline-offset:3px; }

    .intelligence-loading,
    .intelligence-error {
      text-align: center;
      padding: 20px;
      color: #9ca3af;
    }

    .intelligence-error {
      color: ${DASHBOARD_CONFIG.colors.secondary};
    }
  `;
}
