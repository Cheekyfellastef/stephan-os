import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const aiConsolePath = new URL('../stephanos-ui/src/components/AIConsole.jsx', import.meta.url);
const stylesPath = new URL('../stephanos-ui/src/styles.css', import.meta.url);
const flywheelPanelPath = new URL('../stephanos-ui/src/components/FlywheelPanel.jsx', import.meta.url);

const missionConsoleTilePath = new URL('../stephanos-ui/src/components/MissionConsoleTile.jsx', import.meta.url);
const appPath = new URL('../stephanos-ui/src/App.jsx', import.meta.url);
const missionCommandDeckPath = new URL('../stephanos-ui/src/components/MissionCommandDeck.jsx', import.meta.url);

async function read(fileUrl) {
  return fs.readFile(fileUrl, 'utf8');
}

test('protected canon: command deck composer/input/execute selectors are present for DOM proof', async () => {
  const source = await read(aiConsolePath);
  assert.match(source, /data-testid="command-deck-root"/);
  assert.match(source, /data-testid="command-deck-body"/);
  assert.match(source, /data-testid="command-deck-answer-history"/);
  assert.match(source, /data-testid="command-deck-composer"/);
  assert.match(source, /data-testid="command-deck-input"/);
  assert.match(source, /data-testid="command-deck-execute"/);
});

test('protected canon: layout diagnostics include visibility and non-zero-height verdict fields', async () => {
  const source = await read(aiConsolePath);
  assert.match(source, /resolveVisibleCommandDeckRoot/);
  assert.match(source, /commandDeckComposerBottomWithinView/);
  assert.match(source, /commandDeckInputVisible/);
  assert.match(source, /commandDeckExecuteButtonVisible/);
  assert.match(source, /commandDeckLayoutVerdict/);
  assert.match(source, /commandDeckLayoutBlocker/);
  assert.match(source, /viewPaneHeight/);
  assert.match(source, /latestAssistantAnswerDomFound/);
  assert.match(source, /answerViewportFitsLatestAnswer/);
  assert.match(source, /answerViewportFitVerdict/);
  assert.match(source, /standardAnswerFitTarget/);
  assert.match(source, /standardTenItemAnswerFitVerdict/);
  assert.match(source, /answerViewportTooSmallReason/);
  assert.match(source, /latestAssistantVisualProof/);
  assert.match(source, /latestAssistantVisibilityBlocker/);
  assert.match(source, /deriveLatestAssistantVisibilityBlocker/);
  assert.match(source, /outerRevealRequested/);
  assert.match(source, /outerRevealSkipped/);
  assert.match(source, /outerRevealSkipReason/);
  assert.match(source, /pageJumpPrevented/);
  assert.match(source, /innerHistoryScrollCompleted/);
});



test('protected canon: support snapshot keeps missing visible command deck diagnostics as hard failures', async () => {
  const source = await read(new URL('../stephanos-ui/src/state/supportSnapshot.js', import.meta.url));
  assert.match(source, /Visible Deck Root Found:/);
  assert.match(source, /History Container Found:/);
  assert.match(source, /Composer Found:/);
  assert.match(source, /Input Found:/);
  assert.match(source, /Execute Found:/);
  assert.match(source, /Answer Pane Count:/);
  assert.match(source, /Command Deck Render Proof Source:/);
  assert.match(source, /Latest Assistant DOM Proof Source:/);
  assert.match(source, /Answer Delivery Rendered Zero Pane Explanation:/);
  assert.match(source, /Latest Assistant Visual Proof:/);
  assert.match(source, /Latest Assistant Visibility Blocker:/);
  assert.match(source, /Latest Assistant Text Length Drift:/);
  assert.match(source, /\[data-answer-role=\"assistant\"\]\[data-answer-final=\"true\"\]\[data-assistant-answer-id\]/);
  assert.match(source, /render-proof-from-local-ref/);
  assert.match(source, /Command Deck Ownership Instance Count:/);
  assert.match(source, /Command Deck DOM Fallback Root Found:/);
});

test('protected canon: answer history scrolls while composer is fixed in flow and non-shrinking', async () => {
  const styles = await read(stylesPath);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history[\s\S]*overflow-y:\s*auto;/m);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history[\s\S]*flex:\s*1\s+1\s+auto;/m);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history[\s\S]*min-height:\s*clamp\(20rem,\s*46vh,\s*34rem\);/m);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history[\s\S]*max-height:\s*clamp\(28rem,\s*66vh,\s*50rem\);/m);
  assert.match(styles, /\.mission-console-input,[\s\S]*\.mission-console__composer[\s\S]*flex-shrink:\s*0;/m);
});

test('protected canon: composer sits after answer history inside command deck and before lower status/tools surfaces', async () => {
  const source = await read(aiConsolePath);
  const historyIndex = source.lastIndexOf('data-testid="command-deck-answer-history"');
  const composerIndex = source.lastIndexOf('data-testid="command-deck-composer"');
  const executeIndex = source.lastIndexOf('data-testid="command-deck-execute"');
  assert.ok(historyIndex >= 0);
  assert.ok(composerIndex > historyIndex);
  assert.ok(executeIndex > composerIndex);
});

test('protected canon: dev-mode inline failure marker exists if composer contract breaks', async () => {
  const source = await read(aiConsolePath);
  assert.match(source, /Command Deck composer missing — protected canon failure\./);
  assert.match(source, /setComposerContractFailure\(/);
});


test('protected canon: no silent none scroll reason after final assistant answer render path', async () => {
  const source = await read(aiConsolePath);
  assert.match(source, /skipReason: 'already-revealed-current-answer'/);
  assert.match(source, /requestReason: 'missing-target-diagnostic-failure'/);
  assert.match(source, /requestReason: 'missing-container-diagnostic-failure'/);
  assert.match(source, /requestReason: 'reveal-skipped-by-policy'/);
  assert.doesNotMatch(source, /same-answer-signature-already-scrolled'\s*\}\)/);
});


test('protected canon: mission brain top-3 stays inside existing operator relief surface with no parallel command deck framework', async () => {
  const source = await read(missionConsoleTilePath);
  assert.match(source, /title="Operator Relief v2 · Mission Brain"/);
  assert.match(source, /Top 3 Problems \/ Next Moves/);
  assert.match(source, /<div data-testid="mission-console-inner-command-deck">/);
  assert.match(source, /<MissionCommandDeck/);
  assert.match(source, /<AIConsole/);
  assert.doesNotMatch(source, /mission-console-duplicate-pane/i);
  assert.doesNotMatch(source, /parallel-pane-framework/i);

  const aiConsoleMatches = source.match(/<AIConsole/g) || [];
  const commandDeckMatches = source.match(/<MissionCommandDeck/g) || [];
  assert.equal(aiConsoleMatches.length, 1);
  assert.equal(commandDeckMatches.length, 1);

  const top3Index = source.indexOf('Top 3 Problems / Next Moves');
  const operatorReliefIndex = source.indexOf('mission-console-section--operator-relief');
  assert.ok(top3Index > operatorReliefIndex);
});


test('protected canon: render sites pass canonical and non-canonical AIConsole identities', async () => {
  const appSource = await read(appPath);
  const missionSource = await read(missionConsoleTilePath);
  assert.match(appSource, /<AIConsole[\s\S]*surfaceOwnerKey="commandDeck-pane"[\s\S]*panelId="commandDeck"/m);
  assert.match(appSource, /submissionSource: 'stephanos-command-deck'/);
  assert.match(missionSource, /<AIConsole[\s\S]*surfaceOwnerKey="mission-console-section"[\s\S]*panelId="aiCoreMissionConsolePanel"/m);
  assert.match(missionSource, /submissionSource: 'stephanos-mission-console'/);
});

test('protected canon: agent reality loop repair stays on existing projection path without scroll/autoscroll changes', async () => {
  const hookSource = await read(new URL('../stephanos-ui/src/hooks/useAIConsole.js', import.meta.url));
  const missionSource = await read(missionConsoleTilePath);
  assert.match(hookSource, /submitRuntimeContextWithOperatorReliefBridge/);
  assert.match(hookSource, /createAgentRealityLoopDeterministicResult/);
  assert.match(hookSource, /agent_reality_loop_unavailable_claim_suppressed: 'yes'/);
  assert.match(missionSource, /data-mission-console-registration-callback-invoked=\{registrationTraceState\.callbackInvoked\}/);
  assert.doesNotMatch(hookSource, /manual-scroll suppression/i);
});

test('protected canon: builder harness stays inside Operator Relief and keeps Codex fallback-only', async () => {
  const source = await read(missionConsoleTilePath);
  assert.match(source, /title="Operator Relief v2 · Mission Brain"/);
  assert.match(source, /panelId="missionConsoleBuilderHarnessPanel"/);
  assert.match(source, /OpenClaw Builder Harness V1/);
  assert.match(source, /Copy Local AI Review Packet/);
  assert.match(source, /Copy OpenClaw Patch Plan Packet/);
  assert.match(source, /Copy GitHub PR Inspection Packet/);
  assert.match(source, /Copy Codex Fallback Packet/);
  assert.match(source, /fallback\/specialist only/);
  assert.match(source, /fallback-specialist-only/);
  assert.doesNotMatch(source, /builder-harness-duplicate-pane/i);
  assert.match(source, /No auto-merge:/);

  const builderHarnessIndex = source.indexOf('missionConsoleBuilderHarnessPanel');
  const operatorReliefIndex = source.indexOf('mission-console-section--operator-relief');
  const commandDeckIndex = source.indexOf('data-testid="mission-console-inner-command-deck"');
  assert.ok(builderHarnessIndex > operatorReliefIndex);
  assert.ok(builderHarnessIndex > commandDeckIndex);
});

test('protected canon: Mission Console internal boxes use pane canon without duplicate AI Core nesting', async () => {
  const missionConsoleSource = await read(missionConsoleTilePath);
  const appSource = await read(appPath);
  assert.match(missionConsoleSource, /missionConsoleAssistantCommandConsolePanel/);
  assert.match(missionConsoleSource, /getMissionConsoleMoveControls\('missionConsoleOperatorOverviewPanel'\)/);
  assert.match(missionConsoleSource, /getMissionConsoleMoveControls\('missionConsoleGuardrailsPanel'\)/);
  assert.match(missionConsoleSource, /getMissionConsoleSectionOrderStyle\('missionConsoleConversationWorkspacePanel'\)/);
  assert.match(appSource, /const operationalPaneIds = \[\];/);
  assert.match(appSource, /missionConsoleCanonicalSectionPaneIds/);
});

test('protected canon: compact Mission Console feed panes preserve Command Deck answer surface boundaries', async () => {
  const missionConsoleSource = await read(missionConsoleTilePath);
  const commandDeckSource = await read(missionCommandDeckPath);
  const styles = await read(stylesPath);
  assert.match(commandDeckSource, /panelId="missionConsoleMissionCommandDeckActivityPanel"/);
  assert.match(missionConsoleSource, /panelId="missionConsoleBrowserProofChecklistPanel"/);
  assert.match(missionConsoleSource, /panelId="missionConsoleRuntimeEvidenceWarningsPanel"/);
  assert.match(missionConsoleSource, /compact-feed-row compact-feed-row--empty/);
  assert.match(styles, /\.compact-feed-row,[\s\S]*min-height:\s*0;/m);
  assert.match(styles, /\.openclaw-prompt-box,[\s\S]*max-height:\s*14rem;/m);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history[\s\S]*overflow-y:\s*auto;/m);
});

test('protected canon: Mission Command Deck packs packet support and activity cards with compact Agent Assignment Matrix', async () => {
  const commandDeckSource = await read(missionCommandDeckPath);
  const styles = await read(stylesPath);

  assert.match(commandDeckSource, /mission-deck-card--compact-matrix/);
  assert.match(commandDeckSource, /mission-deck-assignment-row--compact/);
  assert.match(commandDeckSource, /mission-deck-assignment-facts/);
  assert.match(commandDeckSource, /summarizeList\(row\.allowedActions, 2\)/);
  assert.match(commandDeckSource, /summarizeList\(row\.blockedActions, 2\)/);
  assert.match(commandDeckSource, /mission-deck-grid-command-packet/);
  assert.match(commandDeckSource, /mission-deck-grid-support-snapshot/);
  assert.match(commandDeckSource, /mission-deck-grid-activity-feed/);
  assert.match(commandDeckSource, /panelId="missionConsoleMissionCommandDeckActivityPanel"/);
  assert.match(commandDeckSource, /togglePanel\('missionConsoleMissionCommandDeckActivityPanel'\)/);

  assert.match(styles, /\.mission-command-deck-grid\s*\{[\s\S]*grid-auto-flow:\s*dense;/m);
  assert.match(styles, /\.mission-command-deck-grid\s*\{[\s\S]*grid-auto-rows:\s*minmax\(0, auto\);/m);
  assert.match(styles, /\.mission-deck-card\.mission-deck-card--compact-matrix\s*\{[\s\S]*padding:\s*8px;/m);
  assert.match(styles, /\.mission-deck-assignment-row\.mission-deck-assignment-row--compact\s*\{[\s\S]*line-height:\s*1\.22;/m);
});

test('protected canon: nested Mission Console Agent Assignment Matrix keeps compact rows without losing move or collapse persistence', async () => {
  const missionConsoleSource = await read(missionConsoleTilePath);
  const styles = await read(stylesPath);

  assert.match(missionConsoleSource, /panelId="missionConsoleAgentAssignmentMatrixPanel"/);
  assert.match(missionConsoleSource, /onToggle=\{\(\) => dispatchPanelToggle\('missionConsoleAgentAssignmentMatrixPanel'\)\}/);
  assert.match(missionConsoleSource, /actions=\{getMissionConsoleMoveControls\('missionConsoleAgentAssignmentMatrixPanel'\)\}/);
  assert.match(missionConsoleSource, /style=\{getMissionConsoleSectionOrderStyle\('missionConsoleAgentAssignmentMatrixPanel'\)\}/);
  assert.match(missionConsoleSource, /mission-console-compact-summary-grid/);
  assert.match(missionConsoleSource, /mission-console__status-list mission-console-agent-matrix-list/);
  assert.match(missionConsoleSource, /mission-console-agent-matrix-row/);

  assert.match(styles, /\.mission-console-agent-matrix-row\s*\{[\s\S]*font-size:\s*0\.75rem;[\s\S]*line-height:\s*1\.22;/m);
  assert.match(styles, /\.mission-console-workspace \.mission-console-agent-matrix-list\s*\{[\s\S]*grid-template-columns:\s*repeat\(auto-fit, minmax\(min\(20rem, 100%\), 1fr\)\);/m);
});

test('protected canon: builder mesh stays in Builder Harness and uses deterministic answer finalization path', async () => {
  const missionConsoleSource = await read(missionConsoleTilePath);
  const useAIConsoleSource = await read(new URL('../stephanos-ui/src/hooks/useAIConsole.js', import.meta.url));
  const supportSnapshotSource = await read(new URL('../stephanos-ui/src/state/supportSnapshot.js', import.meta.url));
  assert.match(missionConsoleSource, /panelId="missionConsoleBuilderHarnessPanel" title="OpenClaw Builder Harness V1"/);
  assert.match(missionConsoleSource, /panelId="missionConsoleBuilderMeshPanel" title="Zero-Cost Builder Mesh V1"/);
  assert.doesNotMatch(missionConsoleSource, /mission-console-section--builder-mesh/);
  assert.match(useAIConsoleSource, /createBuilderMeshDeterministicResult/);
  assert.match(useAIConsoleSource, /providerDispatchResult = routeUnavailableOutcome \|\| identityRecallDeterministicResult \|\| agentRealityLoopDeterministicResult \|\| builderMeshDeterministicResult \|\| operatorExplanationDeterministicResult \|\| await sendPrompt/);
  assert.match(useAIConsoleSource, /return upsertCommandHistoryById\(prev, entry, streamEntryId\);/);
  assert.match(supportSnapshotSource, /Builder Mesh Projection Available:/);
  assert.match(supportSnapshotSource, /Builder Mesh Projection Source:/);
  assert.match(supportSnapshotSource, /Builder Mesh Metadata Source:/);
  assert.match(supportSnapshotSource, /Builder Mesh Deterministic Answer Used:/);
  assert.match(supportSnapshotSource, /Builder Mesh Projection Drop Boundary:/);
  assert.match(supportSnapshotSource, /Builder Workbench Projection Source:/);
  assert.match(supportSnapshotSource, /Builder Workbench Metadata Source:/);
  assert.match(supportSnapshotSource, /Builder Workbench Deterministic Answer Used:/);
  assert.match(supportSnapshotSource, /Builder Workbench Projection Drop Boundary:/);
  assert.match(supportSnapshotSource, /Local AI Runner Status:/);
  assert.match(supportSnapshotSource, /Local AI Runner Selected Model:/);
  assert.match(supportSnapshotSource, /Local AI Runner Last Run Result:/);
  assert.match(supportSnapshotSource, /Local AI Runner Last Run Blocked Reason:/);
  assert.match(supportSnapshotSource, /Local AI Runner Dispatch Attempted:/);
  assert.match(supportSnapshotSource, /Local AI Runner Request Sent:/);
  assert.match(supportSnapshotSource, /Local AI Runner Parse Attempted:/);
  assert.match(supportSnapshotSource, /Local AI Runner Parsed Result Present:/);
  assert.match(supportSnapshotSource, /Workbench Answer Context Used:/);
  assert.match(supportSnapshotSource, /Workbench Output Viewport Status:/);
  assert.match(supportSnapshotSource, /OpenClaw Route ID:/);
  assert.match(supportSnapshotSource, /OpenClaw Route Trust Status:/);
  assert.match(supportSnapshotSource, /OpenClaw Route Task Frame Status:/);
  assert.match(supportSnapshotSource, /OpenClaw Route Session ID:/);
  assert.match(supportSnapshotSource, /OpenClaw Active Session Contamination Risk:/);
  assert.match(supportSnapshotSource, /OpenClaw Route Model Mismatch Detected:/);
  assert.match(supportSnapshotSource, /OpenClaw Model Pin Mismatch Warnings:/);
  assert.match(supportSnapshotSource, /OpenClaw Plaintext Token Security Warning:/);
  assert.match(supportSnapshotSource, /OpenClaw Doctor Non-Blocking Findings:/);
  assert.match(supportSnapshotSource, /OpenClaw Dashboard Failure Examples:/);
  assert.match(supportSnapshotSource, /OpenClaw Minimum Viable Route Recommendation:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Hygiene Status:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Dirt Detected:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Dirt Paths:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Dirt Count:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Blocks Ignition:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Recommended Cleanup:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Safe Runtime Directory:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Mutation Authority:/);
  assert.match(supportSnapshotSource, /OpenClaw Workspace Next Operator Action:/);
});

test('protected canon: builder workbench stays inside Builder Harness and gates Codex fallback copy', async () => {
  const source = await read(missionConsoleTilePath);
  assert.match(source, /panelId="missionConsoleBuilderHarnessPanel" title="OpenClaw Builder Harness V1"/);
  assert.match(source, /panelId="missionConsoleBuilderWorkbenchPanel" title="Zero-Cost Builder Workbench V1"/);
  assert.match(source, /Paste Local AI Review Result/);
  assert.match(source, /Local model selector/);
  assert.match(source, /Run Local AI Review/);
  assert.match(source, /Copy raw bounded response/);
  assert.match(source, /builder-workbench-result-textarea--local-ai/);
  assert.match(source, /builder-workbench-raw-output/);
  assert.match(source, /builder-workbench-parsed-output/);
  assert.match(source, /Paste OpenClaw Research \/ Patch Plan Result/);
  assert.match(source, /Copy OpenClaw Patch Planner Prompt/);
  assert.match(source, /Run Patch Plan Intake Judgment/);
  assert.match(source, /Copy Cleaned Patch Plan Handoff/);
  assert.match(source, /builderWorkbenchProjection\?\.openClawPatchPlanner\?\.codexFallbackNeeded/);
  assert.match(source, /OpenClaw Route Trust:/);
  assert.match(source, /OpenClaw Workspace Hygiene Status:/);
  assert.match(source, /OpenClaw Workspace Dirt Paths:/);
  assert.match(source, /OpenClaw Workspace Cleanup:/);
  assert.match(source, /copyOpenClawWorkspaceCleanupCommand/);
  assert.match(source, /trustedForPatchPlanning/);
  assert.match(source, /activeSessionContaminationRisk/);
  assert.match(source, /routeModelMismatchDetected/);
});


test('protected canon: Command Deck deterministic Builder Mesh answer covers OpenClaw patch planner and Codex fallback', async () => {
  const source = await read(new URL('../stephanos-ui/src/hooks/useAIConsole.js', import.meta.url));
  assert.match(source, /Can OpenClaw plan the next patch\?/);
  assert.match(source, /read-only patch planner\/reviewer only/);
  assert.match(source, /Is Codex still required\?/);
  assert.match(source, /fallback implementation capacity only/);
  assert.match(source, /OpenClaw Sanity Gate: status/);
  assert.match(source, /CLI banner ignored/);
  assert.match(source, /OpenClaw Route Trust:/);
  assert.match(source, /minimum viable route/);
  assert.match(source, /session contamination/);
  assert.match(source, /model mismatch/);
  assert.match(source, /plaintext token security warning/);
  assert.match(source, /non-blocking doctor findings/);
  assert.match(source, /blocked from Builder Mesh research\/patch-planning routing/);
  assert.match(source, /OpenClaw Patch Planner: status/);
  assert.match(source, /OpenClaw Workspace Hygiene: status/);
  assert.match(source, /Why is ignition blocked after using OpenClaw\?/);
  assert.match(source, /What should I do with the OpenClaw hard-block files\?/);
  assert.match(source, /workspaceRecommendedCleanup/);
});

test('protected canon: Local AI Runner cannot stay running before request-sent boundary', async () => {
  const missionConsoleSource = await read(new URL('../stephanos-ui/src/components/MissionConsoleTile.jsx', import.meta.url));
  const localAiRunnerSource = await read(new URL('../stephanos-ui/src/ai/localAiRunner.js', import.meta.url));
  assert.match(missionConsoleSource, /localAiRunnerInFlightRef/);
  assert.match(missionConsoleSource, /onRequestSent:/);
  assert.match(missionConsoleSource, /localAiRunnerRequestSent: 'yes'/);
  assert.match(localAiRunnerSource, /DEFAULT_LOCAL_AI_REQUEST_TIMEOUT_MS/);
  assert.match(localAiRunnerSource, /requestSent = true/);
  assert.match(localAiRunnerSource, /parseResultStatus: 'failed'/);
});

test('protected canon: Builder Mesh V1 remains a projection and does not create a duplicate pane', async () => {
  const operatorReliefSource = await read(new URL('../stephanos-ui/src/state/operatorReliefProjection.js', import.meta.url));
  const supportSnapshotSource = await read(new URL('../stephanos-ui/src/state/supportSnapshot.js', import.meta.url));
  const missionConsoleSource = await read(missionConsoleTilePath);

  assert.match(operatorReliefSource, /builderMeshProjectionSource: 'operator-relief-existing-truth-v1'/);
  assert.match(operatorReliefSource, /recommendedBuilderReason/);
  assert.match(operatorReliefSource, /mutationAllowed: false/);
  assert.match(supportSnapshotSource, /Builder Mesh Recommended Builder/);
  assert.match(supportSnapshotSource, /Builder Mesh Missing Proof/);
  assert.equal((missionConsoleSource.match(/panelId="missionConsoleBuilderMeshPanel"/g) || []).length, 1);
  assert.match(missionConsoleSource, /title="Zero-Cost Builder Mesh V1"/);
});

test('protected canon: Flywheel pane uses existing pane wall without duplicating Command Deck surfaces', async () => {
  const appSource = await read(appPath);
  const flywheelSource = await read(new URL('../stephanos-ui/src/components/FlywheelPanel.jsx', import.meta.url));

  assert.match(appSource, /import FlywheelPanel from '\.\/components\/FlywheelPanel\.jsx';/);
  assert.match(appSource, /id: 'flywheelPanel'[^\n]*render: \(\) => <FlywheelPanel \/>/);
  assert.match(appSource, /orderedPanes\.map\(\(pane\) => \{/);
  assert.match(appSource, /<StephanosSurfacePane/);
  assert.match(flywheelSource, /import CollapsiblePanel from '\.\/CollapsiblePanel';/);
  assert.match(flywheelSource, /panelId="flywheelPanel"/);
  assert.doesNotMatch(flywheelSource, /<AIConsole\b/);
  assert.doesNotMatch(flywheelSource, /commandDeck|Command Deck/);
  assert.doesNotMatch(flywheelSource, /createRoot|ReactDOM|BrowserRouter|HashRouter/);
});

test('protected canon: Packet Inbox Outbox V1 extends Builder Mesh without duplicate Mission Console or pane system', async () => {
  const missionConsoleSource = await read(missionConsoleTilePath);
  const packetProjectionSource = await read(new URL('../stephanos-ui/src/state/packetBayProjection.js', import.meta.url));
  assert.match(packetProjectionSource, /export function derivePacketBayProjection/);
  assert.match(packetProjectionSource, /mutationAllowed: false/);
  assert.match(packetProjectionSource, /codexAutoDispatchAllowed: false/);
  assert.match(packetProjectionSource, /openClawMutationLocked: true/);
  assert.equal((missionConsoleSource.match(/Packet Inbox \/ Outbox V1/g) || []).length, 1);
  assert.equal((missionConsoleSource.match(/data-testid="packet-inbox-outbox-bay"/g) || []).length, 1);
  assert.match(missionConsoleSource, /panelId = 'missionConsolePanel'/);
  assert.equal((missionConsoleSource.match(/panelId="missionConsoleBuilderMeshPanel"/g) || []).length, 1);
  assert.doesNotMatch(missionConsoleSource, /missionConsolePacketBayPanel/);
});

test('protected canon: Agent Reality Loop V1 stays in existing Mission Console path without duplicate dashboard', async () => {
  const source = await read(missionConsoleTilePath);
  assert.match(source, /data-testid="agent-reality-loop-section"/);
  assert.match(source, /data-agent-reality-loop-surface="operator-relief"/);
  assert.doesNotMatch(source, /AgentRealityLoopDashboard|agent-reality-loop-app/);
});

test('protected canon: Project Awareness strip extends Builder Mesh without duplicate pane or Command Deck replacement', async () => {
  const missionConsoleSource = await read(missionConsoleTilePath);
  assert.match(missionConsoleSource, /data-testid="project-awareness-active-mission-strip"/);
  assert.match(missionConsoleSource, /data-project-awareness-surface="builder-mesh"/);
  assert.match(missionConsoleSource, /panelId="missionConsoleBuilderMeshPanel" title="Zero-Cost Builder Mesh V1"/);
  assert.doesNotMatch(missionConsoleSource, /ProjectAwarenessDashboard|projectAwarenessPanel/);
});


test('protected canon: Flywheel exposes honest hosted live-telemetry states without placeholder gauges', async () => {
  const source = await read(flywheelPanelPath);
  const telemetryModelSource = await read(new URL('../shared/runtime/flywheelTelemetryModel.mjs', import.meta.url));
  const styles = await read(stylesPath);

  assert.match(source, /requestWorkspaceHydration/);
  assert.match(source, /workspaceId: 'flywheel'/);
  assert.match(source, /datasets: \['dashboard'\]/);
  assert.match(source, /\/api\/shared-workspace\/hydrate\?workspace=flywheel/);
  assert.match(source, /bridgeHostedExecutionBridgeUrl/);
  const aiStoreSource = await read(new URL('../stephanos-ui/src/state/aiStore.js', import.meta.url));
  assert.match(aiStoreSource, /persistStephanosHostedExecutionBridgeUrl/);
  assert.match(aiStoreSource, /clearPersistedStephanosHostedExecutionBridgeUrl/);
  assert.match(aiStoreSource, /canonicalBridgeTransportTruth\?\.bridgeHostedExecutionBridgeUrl/);
  assert.match(aiStoreSource, /selectedTransport === 'tailscale'/);
  assert.match(source, /data-testid="flywheel-live-state"/);
  assert.match(source, /BACKEND UNREACHABLE/);
  assert.match(telemetryModelSource, /statusLabel: feedState === 'ready' \? 'LIVE' : 'STALE'/);
  assert.match(telemetryModelSource, /\['ready', 'stale'\]\.includes\(feedState\)/);
  assert.doesNotMatch(source, /FLYWHEEL_STATE_PLACEHOLDERS/);
  assert.doesNotMatch(source, /Flywheel Index['"], value: ['"]Seeded/);
  assert.match(styles, /\.flywheel-live-state/);
  assert.match(styles, /\.flywheel-live-state\[data-state="unreachable"\]/);
});


test('Flywheel and Agents uplift workspaces preserve protected Command Deck truth boundaries', async () => {
  const [appSource, styles, flywheelPanel, agentsTile, flywheelCanvas, agentsCanvas] = await Promise.all([
    read(appPath),
    read(new URL('../stephanos-ui/src/styles.css', import.meta.url)),
    read(new URL('../stephanos-ui/src/components/FlywheelPanel.jsx', import.meta.url)),
    read(new URL('../stephanos-ui/src/components/AgentsTile.jsx', import.meta.url)),
    read(new URL('../stephanos-ui/src/components/FlywheelWorkspaceCanvas.jsx', import.meta.url)),
    read(new URL('../stephanos-ui/src/components/AgentsWorkspaceCanvas.jsx', import.meta.url)),
  ]);
  assert.match(flywheelPanel, /requestWorkspaceHydration/);
  assert.match(flywheelPanel, /workspaceId: 'flywheel'/);
  assert.match(agentsTile, /import \{ useSharedWorkspaceDashboardFeed \} from '\.\.\/hooks\/useSharedWorkspaceDashboardFeed\.js'/);
  assert.match(agentsTile, /useSharedWorkspaceDashboardFeed\(workspaceRuntimeContext, \{ scope: 'full-history',/);
  const feedHook = await read(new URL('../stephanos-ui/src/hooks/useSharedWorkspaceDashboardFeed.js', import.meta.url));
  assert.match(feedHook, /scope === 'full-history'\s*\? '\/api\/shared-workspace\/dashboard-feed\?scope=full-history'\s*:\s*'\/api\/shared-workspace\/dashboard-feed'/);
  assert.match(feedHook, /requestStephanosBackend\(\{\s*path: generation\.path,/);
  assert.match(feedHook, /requireExactResponseUrl: true/);
  assert.match(flywheelPanel, /The observatory remains visible/);
  assert.match(flywheelPanel, /<FlywheelWorkspaceCanvas[\s\S]*\{view\.valid \? \(/);
  assert.match(flywheelCanvas, /Missing evidence stays UNKNOWN/);
  assert.match(flywheelCanvas, /Starfield VR Outcome Ownership Seed/);
  assert.match(flywheelCanvas, /Mission contract/);
  assert.match(flywheelCanvas, /Live growth evidence/);
  assert.match(flywheelCanvas, /CONTRACT READY · LIVE UNPROVEN/);
  assert.match(agentsCanvas, /Evidence fabric/);
  assert.match(appSource, /runtimeStatusModel\?\.runtimeContext\?\.bridgeTransportTruth/);
  assert.match(styles, /\.uplift-heat-cell\.unknown/);
  assert.match(styles, /\.outcome-seed-observatory/);
  assert.match(styles, /\.outcome-seed-growth-grid/);
});


test('Mission Kernel production call sites forward prompt, lineage and canonical route truth', async () => {
  const [hookSource, engineSource, bridgeSource, appSource, missionConsoleSource] = await Promise.all([
    read(new URL('../stephanos-ui/src/hooks/useAIConsole.js', import.meta.url)),
    read(new URL('../stephanos-ui/src/ai/missionExecutionEngine.js', import.meta.url)),
    read(new URL('../stephanos-ui/src/state/missionBridge.js', import.meta.url)),
    read(appPath),
    read(missionConsoleTilePath),
  ]);
  assert.match(hookSource, /buildMissionExecutionPacket\(\{[\s\S]*operatorIntent:\s*prompt[\s\S]*missionLineage:\s*missionLineage \|\| \{\}[\s\S]*finalRouteTruth:\s*requestRouteTruthView \|\| \{\}/m);
  assert.match(engineSource, /missionLineage = \{\}/);
  assert.match(engineSource, /finalRouteTruth = \{\}/);
  assert.match(bridgeSource, /missionLineage = \{\}/);
  assert.match(appSource, /missionPacketWorkflow,[\s\S]*missionLineage,/m);
  assert.match(missionConsoleSource, /missionLineage:\s*orchestrationTruth\?\.missionLineage \|\| \{\}/);
});


test('protected canon: Agents Intelligence Observatory deepens the existing Agents surface without replacing Command Deck authority', async () => {
  const agentsCanvas = await read(new URL('../stephanos-ui/src/components/AgentsWorkspaceCanvas.jsx', import.meta.url));
  const agentsTile = await read(new URL('../stephanos-ui/src/components/AgentsTile.jsx', import.meta.url));
  const styles = await read(stylesPath);

  assert.match(agentsCanvas, /Agents Intelligence Observatory/);
  assert.match(agentsCanvas, /FLYWHEEL UPLIFT QUEUE/);
  assert.match(agentsCanvas, /AGENT PASSPORT/);
  assert.match(agentsCanvas, /FLYWHEEL DIAGNOSIS/);
  assert.match(agentsCanvas, /GROWTH FRONTIER/);
  assert.match(agentsCanvas, /The frontier describes the next evidence-backed capability to teach or prove\. It never grants new authority by itself\./);
  assert.match(agentsTile, /import \{ useSharedWorkspaceDashboardFeed \} from '\.\.\/hooks\/useSharedWorkspaceDashboardFeed\.js'/);
  assert.match(agentsTile, /useSharedWorkspaceDashboardFeed\(workspaceRuntimeContext, \{ scope: 'full-history',/);
  const feedHook = await read(new URL('../stephanos-ui/src/hooks/useSharedWorkspaceDashboardFeed.js', import.meta.url));
  assert.match(feedHook, /scope === 'full-history'\s*\? '\/api\/shared-workspace\/dashboard-feed\?scope=full-history'\s*:\s*'\/api\/shared-workspace\/dashboard-feed'/);
  assert.match(feedHook, /requestStephanosBackend\(\{\s*path: generation\.path,/);
  assert.match(feedHook, /requireExactResponseUrl: true/);
  assert.match(styles, /\.agents-intelligence-observatory/);
  assert.match(styles, /\.agent-uplift-queue-card/);
  assert.doesNotMatch(agentsCanvas, /<AIConsole\b/);
  assert.doesNotMatch(agentsCanvas, /createRoot|ReactDOM|BrowserRouter|HashRouter/);
  assert.doesNotMatch(agentsCanvas, /mergeAllowed|deploymentAllowed|runtimeMutationAllowed/);
});


test('protected canon: Command Deck heavy-brain gate recognizes Qwen 3.5 27B', async () => {
  const hookSource = await read(new URL('../stephanos-ui/src/hooks/useAIConsole.js', import.meta.url));
  assert.match(hookSource, /HEAVY_OLLAMA_MODELS = new Set\(\['gpt-oss:20b', 'qwen:14b', 'qwen3\.5:27b', 'qwen:32b'\]\)/);
  assert.match(hookSource, /heavyOllamaRequest && previousGenerationUncertain/);
});

test('protected canon: backend health cannot be overwritten by provider telemetry failure', async () => {
  const hookSource = await read(new URL('../stephanos-ui/src/hooks/useAIConsole.js', import.meta.url));
  const healthRefreshStart = hookSource.indexOf('const refreshHealth = useCallback(');
  const healthRefreshEnd = hookSource.indexOf('}, [runtimeConfig, setApiStatus', healthRefreshStart);
  assert.ok(healthRefreshStart >= 0 && healthRefreshEnd > healthRefreshStart);
  const refreshSource = hookSource.slice(healthRefreshStart, healthRefreshEnd);
  assert.match(refreshSource, /const health = await checkApiHealth\(resolvedRuntimeContext\);/);
  assert.match(refreshSource, /try \{\s*providerHealth = await getProviderHealth\(/);
  assert.match(refreshSource, /catch \(providerError\)/);
  assert.match(refreshSource, /backendReachable: health\.ok,/);
  assert.match(refreshSource, /healthProbeTruth: reconcileBackendHealthTruth\(/);

  const cockpitSource = await read(new URL('../stephanos-ui/src/components/CockpitPanel.jsx', import.meta.url));
  assert.match(cockpitSource, /deriveCockpitBackendHealthDiagnostics\(\{ apiStatus, routeTruthView, runtimeStatus \}\)/);
  assert.match(cockpitSource, /Backend health proof fresh: \$\{backendHealthDiagnostics\.fresh\}/);
});

test('autonomous agents panel has independent layout and toggle state', async () => {
  const [app, store] = await Promise.all([
    fs.readFile(appPath, 'utf8'),
    fs.readFile(new URL('../stephanos-ui/src/state/aiStore.js', import.meta.url), 'utf8'),
  ]);
  assert.match(store, /autonomousAgentsPanel:\s*true/);
  const panel = app.match(/<CollapsiblePanel\b[^>]*panelId="autonomousAgentsPanel"[\s\S]*?<\/CollapsiblePanel>/);
  assert.ok(panel, 'Agents panel uses the same collapsible shell as other workspace panels');
  assert.match(panel[0], /isOpen=\{uiLayout\?\.autonomousAgentsPanel !== false\}/);
  assert.match(panel[0], /togglePanel\('autonomousAgentsPanel'\)/);
  assert.match(panel[0], /<AutonomousAgentsTile\b/);
});

// The shared stylesheet serves the protected Command Deck as well as Agents.
// Prove that avatar decoration has an isolated selector and animation estate.
function assertScopedAvatarDecoration(styles) {
  const marker = '/* Decorative role avatars only: no activity or proof selectors and no global layout edits. */';
  const at = styles.indexOf(marker);
  assert.ok(at >= 0, 'avatar decoration section exists');
  assert.equal(styles.lastIndexOf(marker), at, 'one avatar decoration section');
  const section = styles.slice(at + marker.length);
  const reducedMotion = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.uplift-workspace--deluxe \.agent-role-avatar--motion \.agent-role-avatar__orbit\s*\{\s*animation:\s*none;\s*\}\s*\}/;
  const reduced = section.match(reducedMotion);
  assert.ok(reduced, 'reduced motion targets only the decorative orbit');
  const end = reduced.index + reduced[0].length;
  const decoration = section.slice(0, end);
  const unrelated = styles.slice(0, at) + section.slice(end);
  assert.doesNotMatch(unrelated, /\.agent-role-avatar(?:[\s\w-]|[.#:[>+~{])|\.agent-appearance(?:[\s\w-]|[.#:[>+~{])|agents-avatar-appearance-orbit/, 'avatar styles and animation must stay in their isolated section');
  const keyframe = /@keyframes\s+agents-avatar-appearance-orbit\s*\{\s*to\s*\{\s*transform:\s*rotate\(360deg\);\s*\}\s*\}/;
  assert.match(decoration, keyframe);
  assert.equal((decoration.match(/@keyframes\b/g) || []).length, 1);
  assert.equal((decoration.match(/agents-avatar-appearance-orbit\b/g) || []).length, 2, 'one declaration, one consumer');
  const leaves = decoration.replace(reducedMotion, '').replace(keyframe, '').trim();
  const leafPattern = /([^{}]+)\{([^{}]*)\}/g;
  const rules = [...leaves.matchAll(leafPattern)];
  assert.equal(leaves.replace(leafPattern, '').trim(), '', 'no unparsed selector or nested rule');
  const scope = '.uplift-workspace--deluxe ';
  const expected = ['.agent-deluxe-card__avatar', '.agent-role-avatar', '.agent-role-avatar svg',
    '.agent-deluxe-node__core .agent-role-avatar', '.agent-role-avatar__orbit',
    '.agent-role-avatar--motion .agent-role-avatar__orbit', '.agent-appearance', '.agent-appearance h5',
    '.agent-appearance p', '.agent-appearance__choices', '.agent-appearance__choice',
    '.agent-appearance__choice[aria-pressed="true"]', '.agent-appearance__choice:focus-visible',
    '.agent-appearance__choice .agent-role-avatar', '.agent-appearance__motion'].map(selector => scope + selector);
  const selectors = rules.map(rule => rule[1].trim());
  assert.deepEqual(selectors.sort(), expected.sort(), 'every declaration targets only the intended Agents decoration or appearance control');
  const animation = rules.filter(rule => /\banimation\s*:/.test(rule[2]));
  assert.equal(animation.length, 1, 'motion opt-in has a single animated selector');
  assert.equal(animation[0][1].trim(), scope + '.agent-role-avatar--motion .agent-role-avatar__orbit');
  assert.match(animation[0][2], /^\s*animation:\s*agents-avatar-appearance-orbit 12s linear infinite;\s*$/);
  assert.doesNotMatch(decoration, /!important|url\s*\(|@import|\bposition\s*:\s*fixed|\bz-index\s*:/i, 'no external resource or overlay that could cover the Command Deck');
}

test('protected canon: decorative avatar styles cannot alter global or Command Deck selectors', async () => {
  const styles = await read(stylesPath);
  assertScopedAvatarDecoration(styles);
  // Negative controls prove the scope check detects accidental broad selectors,
  // an unrelated reduced-motion override and a competing animation definition.
  const rule = '.uplift-workspace--deluxe .agent-appearance__choice {';
  const broadened = styles.replace(rule, '.uplift-workspace--deluxe .agent-appearance__choice, .mission-console__composer {');
  assert.notEqual(broadened, styles);
  assert.throws(() => assertScopedAvatarDecoration(broadened));
  const broadMotion = styles.replace('.uplift-workspace--deluxe .agent-role-avatar--motion .agent-role-avatar__orbit { animation: none; }', '.mission-console__composer { animation: none; }');
  assert.notEqual(broadMotion, styles);
  assert.throws(() => assertScopedAvatarDecoration(broadMotion));
  const duplicateKeyframe = styles + '\n@keyframes agents-avatar-appearance-orbit { to { opacity: 0; } }\n';
  assert.throws(() => assertScopedAvatarDecoration(duplicateKeyframe));
});
