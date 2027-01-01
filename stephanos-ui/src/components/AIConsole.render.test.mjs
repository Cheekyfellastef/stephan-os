import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { importBundledModule, srcRoot } from '../test/renderHarness.mjs';
import { createRuntimeStatusModel } from '../../../shared/runtime/runtimeStatusModel.mjs';

function createBaseStore(overrides = {}) {
  return {
    isBusy: false,
    provider: 'ollama',
    providerHealth: {},
    apiStatus: {
      state: 'ready',
      label: 'Backend reachable',
      detail: 'Diagnostics synced.',
      frontendOrigin: 'http://localhost:5173',
    },
    runtimeStatusModel: undefined,
    uiLayout: {
      commandDeck: true,
    },
    getActiveProviderConfig: () => ({ baseURL: '', model: 'llama3' }),
    setUiDiagnostics: () => {},
    togglePanel: () => {},
    lastExecutionMetadata: {
      chat_context_pack_status: 'active',
      chat_context_response_mode: 'merge-decision',
      chat_context_relevant_canon_count: 2,
      chat_context_ui_reality_status: 'OK',
      chat_context_mission_state: 'draft',
      chat_context_next_action: 'Collect merge proof before deciding',
      chat_context_provider_ids_used: 'uiReality|proofState|canonRules',
      chat_context_provider_registry_status: 'active',
      chat_context_provider_warning_count: 1,
    },
    ...overrides,
  };
}

const storeModulePath = path.join(srcRoot, 'test/mockAIStore.js');
const aliases = {
  '../state/aiStore': storeModulePath,
};

test('AIConsole renders mission console shell with internal message region and anchored input region', async () => {
  const { renderAIConsole } = await importBundledModule(
    path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'),
    aliases,
    'ai-console-render',
  );
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore();

  const rendered = renderAIConsole();
  assert.match(rendered, /mission-console-shell/);
  assert.match(rendered, /data-testid="command-deck-root"/);
  assert.match(rendered, /data-ai-chat-command-deck="true"/);
  assert.match(rendered, /data-testid="command-deck-body"/);
  assert.match(rendered, /data-testid="command-deck-answer-history"/);
  assert.match(rendered, /output-panel ai-console-messages/);
  assert.match(rendered, /command-form mission-console-input/);
  assert.match(rendered, /mission-console__input-row/);
  assert.match(rendered, /mission-console__action-row/);
  assert.match(rendered, /mission-console__safety-row/);
  assert.match(rendered, /Context Used/);
});

test('AIConsole renders an accessible collapsed Command Deck and reopens without losing its canonical shell', async () => {
  const { renderAIConsole } = await importBundledModule(
    path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'),
    aliases,
    'ai-console-collapse-state',
  );

  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({ uiLayout: { commandDeck: false } });
  const collapsed = renderAIConsole();
  assert.match(collapsed, /data-panel-open="false"/);
  assert.match(collapsed, /aria-expanded="false"/);
  assert.match(collapsed, /aria-label="Expand Stephanos AI Chat Command Deck"/);
  assert.doesNotMatch(collapsed, /data-testid="command-deck-answer-history"/);

  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({ uiLayout: { commandDeck: true } });
  const expanded = renderAIConsole();
  assert.match(expanded, /data-panel-open="true"/);
  assert.match(expanded, /aria-expanded="true"/);
  assert.match(expanded, /aria-label="Collapse Stephanos AI Chat Command Deck"/);
  assert.match(expanded, /data-testid="command-deck-answer-history"/);
  assert.match(expanded, /data-testid="command-deck-composer"/);
});

test('AIConsole Answer History viewport stretches to parent width without losing scroll containment', async () => {
  const styles = await fs.readFile(path.join(srcRoot, 'styles.css'), 'utf8');
  assert.match(styles, /\.mission-console-shell > \.mission-console-pane\[data-testid="command-deck-body"\] \{[^}]*width:\s*100%;/);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history \{[^}]*width:\s*100%;/);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history \{[^}]*box-sizing:\s*border-box;/);
  assert.match(styles, /\.mission-console-pane__body\.mission-console__history \{[^}]*overflow-y:\s*auto;/);
});

test('AIConsole scroll targeting binds to latest assistant answer pane ref rather than generic latest history item', async () => {
  const source = await fs.readFile(path.join(srcRoot, 'components/AIConsole.jsx'), 'utf8');
  assert.match(source, /latestAssistantAnswerRef/);
  assert.match(source, /scrollContainerEl\.scrollTo\(\{ top: nextScrollTop, behavior: 'auto' \}\)/);
  assert.match(source, /const answerAlreadyVisibleEnough = latestAnswerVisibleRatio >= 0\.6 \|\| commandDeckVisibleRatio >= 0\.8/);
  assert.match(source, /if \(answerAlreadyVisibleEnough\) \{/);
  assert.match(source, /outerRevealSkipReason = 'already-visible-confirmed'/);
  assert.match(source, /scrollIntoView\?\.\(\{ block: outerBlockMode, inline: 'nearest', behavior: outerBehavior \}\)/);
  assert.match(source, /data-testid=\{isLatestAssistantAnswer \? 'latest-assistant-answer-pane' : 'assistant-answer-pane'\}/);
  assert.match(source, /data-assistant-answer-id=\{String\(entry.id \|\| ''\)\}/);
  assert.match(source, /data-answer-final=\{entry\?\.stream_finalized === false \? 'false' : 'true'\}/);
  assert.match(source, /data-answer-role=\"assistant\"/);
});

test('Mission console collapsed panel body does not keep reserved height when hidden', async () => {
  const stylesSource = await fs.readFile(path.join(srcRoot, 'styles.css'), 'utf8');
  assert.match(stylesSource, /\.mission-console \.panel-body\[hidden\]\s*\{/);
  assert.match(stylesSource, /\.mission-console \.panel-body\[hidden\][\s\S]*display:\s*none;/m);
  assert.match(stylesSource, /\.mission-console \.panel-body\[hidden\][\s\S]*height:\s*0;/m);
});

test('assistant answer pane keeps text selection enabled for drag-copy operations', async () => {
  const stylesSource = await fs.readFile(path.join(srcRoot, 'styles.css'), 'utf8');
  assert.match(stylesSource, /\.assistant-answer-text\s*\{/);
  assert.match(stylesSource, /\.assistant-answer-text[\s\S]*user-select:\s*text;/m);
});

test('assistant answer pane enforces tall bounded scrolling region so long answers stay inside pane', async () => {
  const stylesSource = await fs.readFile(path.join(srcRoot, 'styles.css'), 'utf8');
  assert.match(stylesSource, /\.assistant-answer-text[\s\S]*min-height:\s*clamp\(8rem,\s*20vh,\s*14rem\);/m);
  assert.match(stylesSource, /\.assistant-answer-text[\s\S]*max-height:\s*min\(60vh,\s*42rem\);/m);
  assert.match(stylesSource, /\.assistant-answer-text[\s\S]*overflow-y:\s*auto;/m);
});


test('AIConsole renders copy buttons for historical and new assistant answer panes', async () => {
  const { renderAIConsole } = await importBundledModule(
    path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'),
    aliases,
    'ai-console-copy-buttons',
  );
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore();

  const rendered = renderAIConsole({
    commandHistory: [
      {
        id: 'assistant-older',
        timestamp: '2026-04-05T08:00:00.000Z',
        raw_input: 'Earlier prompt',
        output_text: 'Older answer',
        route: 'assistant',
        response: { type: 'assistant_response', route: 'assistant', debug: { selected_subsystem: 'assistant' } },
        data_payload: { retrieval_truth: { source: 'history' } },
      },
      {
        id: 'tool-1',
        timestamp: '2026-04-05T08:05:00.000Z',
        raw_input: '/status',
        output_text: 'Tool output',
        route: 'status',
        response: { type: 'tool_result', route: 'status' },
      },
      {
        id: 'assistant-new',
        timestamp: '2026-04-05T08:10:00.000Z',
        raw_input: 'Latest prompt',
        output_text: 'Latest answer',
        route: 'assistant',
        response: { type: 'assistant_response', route: 'assistant', debug: { selected_subsystem: 'assistant' } },
      },
    ],
  });

  const answerCopyMatches = rendered.match(/aria-label="Copy answer"/g) || [];
  const debugCopyMatches = rendered.match(/aria-label="Copy debug payload"/g) || [];
  assert.equal(answerCopyMatches.length, 2);
  assert.equal(debugCopyMatches.length, 2);
  assert.match(rendered, /answer-pane-copy-button/);
  assert.match(rendered, /assistant-answer-text/);
});


const startupHealthCases = [
  { state: 'SEARCHING', ok: false, title: 'Looking for Ollama', detail: 'TEST_ONLY discovery is in progress.' },
  { state: 'UNKNOWN_ERROR', ok: false, title: 'Ollama connection failed', detail: 'TEST_ONLY endpoint found; provider health is unverified.' },
  { state: 'OFFLINE', ok: false, title: 'Cannot connect to Ollama', detail: 'TEST_ONLY discovery found no reachable endpoint.' },
  { state: 'CONNECTED', ok: true, title: null, detail: 'TEST_ONLY provider health succeeded.' },
];

for (const health of startupHealthCases) {
  test(`Command Deck retains final answers and protected controls through startup health ${health.state}`, async () => {
    const { renderAIConsole } = await importBundledModule(
      path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'),
      aliases,
      `ai-console-startup-health-${health.state.toLowerCase()}`,
    );
    // Controlled store/API evidence only: SSR does not run discovery, submit a
    // command, exercise the clipboard, or prove browser visibility/scrolling.
    const providerHealth = { ollama: { ...health, provider: 'ollama', models: ['llama3'] } };
    const runtimeStatusModel = createRuntimeStatusModel({
      selectedProvider: 'ollama', routeMode: 'local-first', fallbackEnabled: false,
      fallbackOrder: [], providerHealth, backendAvailable: true,
      runtimeContext: { frontendOrigin: 'http://localhost:5173', apiBaseUrl: 'http://localhost:8787' },
    });
    globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
      providerHealth, runtimeStatusModel,
      getActiveProviderConfig: () => ({ baseURL: 'http://localhost:11434', model: 'llama3' }),
      lastExecutionMetadata: { answer_delivery_status: 'delivered', final_assistant_message_id: 'startup-retained-final' },
    });
    const rendered = renderAIConsole({ commandHistory: [
      { id: 'startup-older-final', role: 'assistant', route: 'assistant', stream_finalized: true, output_text: 'Older retained answer.', response: { type: 'assistant_response', route: 'assistant', success: true, debug: { selected_subsystem: 'assistant' } } },
      { id: 'startup-retained-final', role: 'assistant', route: 'assistant', stream_finalized: true, output_text: 'Final answer retained across startup health transitions.', response: { type: 'assistant_response', route: 'assistant', success: true, debug: { selected_subsystem: 'assistant' } } },
      { id: 'startup-later-status', route: 'status', raw_input: '/status', response: { type: 'tool_result' }, output_text: 'Later diagnostic entry.' },
    ] });
    for (const id of ['command-deck-root', 'command-deck-body', 'command-deck-answer-history', 'command-deck-composer', 'command-deck-input', 'command-deck-execute']) {
      assert.ok(rendered.includes(`data-testid="${id}"`), `${health.state}: missing ${id}`);
    }
    assert.match(rendered, /Older retained answer\./);
    assert.match(rendered, /Final answer retained across startup health transitions\./);
    assert.match(rendered, /data-testid="latest-assistant-answer-pane" data-assistant-answer-id="startup-retained-final" data-answer-final="true" data-answer-role="assistant"/);
    assert.equal((rendered.match(/data-testid="latest-assistant-answer-pane"/g) || []).length, 1);
    assert.equal((rendered.match(/aria-label="Copy answer"/g) || []).length, 2);
    assert.equal((rendered.match(/aria-label="Copy debug payload"/g) || []).length, 2);
    assert.match(rendered, /<form[^>]*data-testid="command-deck-composer"/);
    assert.match(rendered, /<textarea[^>]*data-testid="command-deck-input"/);
    assert.match(rendered, /<button type="submit" data-testid="command-deck-execute">Execute<\/button>/);
    assert.doesNotMatch(rendered, /Awaiting assistant answer|composer missing — protected canon failure/);
    assert.equal(runtimeStatusModel.localAvailable, health.ok);
    if (health.title) {
      assert.ok(rendered.includes(health.title));
      assert.doesNotMatch(rendered, /Executed: ollama/);
    } else {
      assert.doesNotMatch(rendered, /Looking for Ollama|Ollama connection failed|Cannot connect to Ollama/);
    }
  });
}

test('AIConsole exposes Copy Perf Diagnostics control for AI core surface instrumentation', async () => {
  const source = await fs.readFile(path.join(srcRoot, 'components/AIConsole.jsx'), 'utf8');
  assert.match(source, /Copy Perf Diagnostics/);
  assert.match(source, /recordPerfCounter\('render', 'AIConsole'\)/);
  assert.match(source, /ai_core\.autoscroll_run/);
});

test('embedded mission console answer history keeps balanced viewport and visible composer', async () => {
  const stylesSource = await fs.readFile(path.join(srcRoot, 'styles.css'), 'utf8');
  assert.match(stylesSource, /\.mission-console \.panel-body[\s\S]*min-height:\s*clamp\(20rem,\s*52vh,\s*36rem\);/m);
  assert.match(stylesSource, /\.mission-console \.panel-body[\s\S]*height:\s*auto;/m);
  assert.match(stylesSource, /\.mission-console \.panel-body[\s\S]*overflow-y:\s*visible;/m);
  assert.match(stylesSource, /\.mission-console-pane__body\.mission-console__history[\s\S]*flex:\s*1\s+1\s+auto;/m);
  assert.match(stylesSource, /\.mission-console-pane__body\.mission-console__history[\s\S]*min-height:\s*clamp\(20rem,\s*46vh,\s*34rem\);/m);
  assert.match(stylesSource, /\.mission-console-pane__body\.mission-console__history[\s\S]*max-height:\s*clamp\(28rem,\s*66vh,\s*50rem\);/m);
  assert.match(stylesSource, /\.mission-console-pane__body\.mission-console__history[\s\S]*overflow-y:\s*auto;/m);
  assert.match(stylesSource, /\.mission-console-input,[\s\S]*\.mission-console__composer[\s\S]*flex-shrink:\s*0;/m);
});




test('AIConsole autoscroll diagnostics capture latest assistant pane targeting and fallback boundaries', async () => {
  const source = await fs.readFile(path.join(srcRoot, 'components/AIConsole.jsx'), 'utf8');
  assert.match(source, /surfaceOwnerKey/);
  assert.match(source, /if \(typeof surfaceOwnerKey === 'string' && surfaceOwnerKey\.trim\(\)\) \{/);
  assert.match(source, /return surfaceOwnerKey\.trim\(\);/);
  assert.match(source, /targetKind = deliveryAnchoredAssistantAnswerId \? 'final-assistant-message-id' : 'none'/);
  assert.match(source, /resolveVisibleAnswerHistoryContainer/);
  assert.match(source, /resolveLatestVisibleAssistantAnswerElement/);
  assert.match(source, /const resolveLocalCommandDeckRoot = \(\) => rootRef\.current \|\| null;/);
  assert.match(source, /const resolveVisibleAnswerHistoryContainer = \(\) => containerRef\.current \|\| null;/);
  assert.match(source, /method: 'inner-container-scroll\|conditional-outer-reveal'/);
  assert.match(source, /method: 'skipped-no-target-after-raf'/);
  assert.match(source, /latest-answer-card-not-found-in-command-deck-instance/);
  assert.match(source, /aiConsoleAnswerScroll/);
  assert.match(source, /requestReason: commandDeckMandatoryReveal \? 'final-assistant-answer-rendered-mandatory-reveal' : 'final-assistant-answer-rendered'/);
  assert.match(source, /skipReason: 'already-revealed-current-answer'/);
  assert.match(source, /commandDeckAutoRevealSuppressedReason: 'already-revealed-current-answer'/);
  assert.match(source, /manual-scroll-after-reveal/);
  assert.match(source, /if \(!autoScrollEnabled && !commandDeckMandatoryReveal\) \{/);
  assert.match(source, /commandDeckLocalRevealResult: \(previous\.requested \|\| 'no'\) === 'yes' \?/);
  assert.match(source, /requestReason: 'missing-target-diagnostic-failure'/);
  assert.match(source, /requestReason: 'missing-container-diagnostic-failure'/);
  assert.match(source, /source: 'mounted-ai-console-instance'/);
  assert.match(source, /visibleDeckInstanceMounted: 'yes'/);
  assert.match(source, /requestReason: 'reveal-owner-mismatch'/);
  assert.match(source, /skipReason: 'reveal-owner-mismatch'/);
  assert.doesNotMatch(source, /requestReason: 'none'/);
  assert.match(source, /const deliveredAnchorAvailable = answerDeliveryStatus === 'delivered' && latestAnswerIdForSig !== 'none'/);
  assert.match(source, /const resolvedLatestAssistantEntry = deliveryAnchoredAssistantEntry \|\| latestAssistantEntry/);
  assert.match(source, /if \(!resolvedLatestAssistantEntry && !deliveredAnchorAvailable\) \{/);
  assert.match(source, /if \(!latestAssistantAnswerFinal && !deliveredAnchorAvailable\) \{/);
  assert.match(source, /currentSignature/);
  assert.match(source, /effectFiredAt/);
  assert.match(source, /commandDeckComposerFound: 'no'/);
  assert.match(source, /commandDeckLocalRootRefPresent/);
  assert.match(source, /latestAssistantAnswerDomFound: 'no'/);
  assert.match(source, /latestAnswerCardClientHeight/);
  assert.match(source, /answerViewportClientHeight/);
  assert.match(source, /answerViewportFitsLatestAnswer/);
  assert.match(source, /answerViewportFitVerdict/);
  assert.match(source, /standardAnswerFitTarget/);
  assert.match(source, /standardTenItemAnswerFitVerdict/);
  assert.match(source, /long-answer-internal-scroll/);
  assert.match(source, /outerRevealRequested/);
  assert.match(source, /outerRevealSkipped/);
  assert.match(source, /outerRevealSkipReason/);
  assert.match(source, /outerRevealMethod/);
  assert.match(source, /outerRevealBlockMode/);
  assert.match(source, /answerAlreadyVisibleBeforeOuterReveal/);
  assert.match(source, /latestAnswerVisibleRatio/);
  assert.match(source, /commandDeckVisibleRatio/);
  assert.match(source, /const commandDeckOwnership = ownership\.filter\(\(entry\) => entry\?\.ownerKey === COMMAND_DECK_OWNER_KEY\)/);
  assert.match(source, /visibleOwnerInstanceId: noCommandDeckOwner \? 'command-deck-owner-not-found'/);
  assert.match(source, /visibleOwnerSourceMarker: noCommandDeckOwner \? 'command-deck-owner-not-found'/);
  assert.match(source, /setUiDiagnostics\(\(prev\) => \(\{\s*\.\.\.prev,\s*aiConsoleCommandDeckOwnership: Object\.values\(registry\),/m);
  assert.doesNotMatch(source, /aiConsoleAnswerScroll:[\s\S]*ownershipProjection/m);
  assert.match(source, /pageScrollDeltaY/);
  assert.match(source, /pageJumpPrevented/);
  assert.match(source, /innerHistoryScrollRequested/);
  assert.match(source, /innerHistoryScrollCompleted/);
  assert.match(source, /prefers-reduced-motion: reduce/);
});

test('latest assistant answer pane provides safe scroll margins', async () => {
  const stylesSource = await fs.readFile(path.join(srcRoot, 'styles.css'), 'utf8');
  assert.match(stylesSource, /\[data-testid="latest-assistant-answer-pane"\]\s*\{/);
  assert.match(stylesSource, /scroll-margin-top:\s*0\.75rem;/);
  assert.match(stylesSource, /scroll-margin-bottom:\s*1\.25rem;/);
});
test('AIConsole context indicator renders active merge-decision state from execution metadata', async () => {
  const { renderAIConsole } = await importBundledModule(
    path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'),
    aliases,
    'ai-console-context-indicator',
  );
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore();
  const rendered = renderAIConsole();
  assert.match(rendered, /Context Pack: active/);
  assert.match(rendered, /Response Mode: merge-decision/);
  assert.match(rendered, /Envelope: unavailable/);
  assert.match(rendered, /UI Reality Status: OK/);
  assert.match(rendered, /Next Action: Collect merge proof before deciding/);
  assert.match(rendered, /Providers Used Count: 3/);
  assert.match(rendered, /Provider Registry: active/);
  assert.match(rendered, /Provider Warning Count: 1/);
  assert.match(rendered, /Mission Repair Loop: idle/);
  assert.match(rendered, /Codex Prompt: no/);
  assert.match(rendered, /Approval Required: yes/);
});


test('AIConsole context indicator can render active command envelope compactly', async () => {
  const { renderAIConsole } = await importBundledModule(
    path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'),
    aliases,
    'ai-console-envelope-active',
  );
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    lastExecutionMetadata: {
      command_envelope_status: 'active',
      command_envelope_response_mode: 'merge-decision',
      command_envelope_context_providers_used: 'uiReality|runtimeTruth|proofState',
      command_envelope_ui_reality_status: 'OK',
      command_envelope_execution_status: 'ok',
    },
  });
  const rendered = renderAIConsole();
  assert.match(rendered, /Envelope: active/);
  assert.match(rendered, /Response Mode: merge-decision/);
});


test('AIConsole context indicator includes response planner compact fields', async () => {
  const { renderAIConsole } = await importBundledModule(path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'), aliases, 'ai-console-planner-indicator');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore();
  const rendered = renderAIConsole();
  assert.match(rendered, /Response Planner:/);
  assert.match(rendered, /Answer Shape:/);
  assert.match(rendered, /Risk Level:/);
});


test('AIConsole renders codex dispatch prompt copy control and compact status', async () => {
  const { renderAIConsole } = await importBundledModule(path.join(srcRoot, 'test/renderAIConsoleEntry.jsx'), aliases, 'ai-console-codex-dispatch');
  globalThis.__STEPHANOS_TEST_AI_STORE__ = createBaseStore({
    lastExecutionMetadata: {
      command_envelope_codex_dispatch_status: 'ready-for-approval',
      command_envelope_codex_dispatch_packet_id: 'cdp_3',
      command_envelope_codex_dispatch_target_subsystems: 'ui|proof',
      command_envelope_codex_dispatch_approval_required: 'yes',
      codex_dispatch_prompt: 'do work',
    },
  });
  const rendered = renderAIConsole();
  assert.match(rendered, /Codex Dispatch Packet:/);
  assert.match(rendered, /Copy Codex Dispatch Prompt/);
});

test('Support Snapshot exposes provider drift diagnostics for Command Deck provider truth', async () => {
  const statusPanelSource = await fs.readFile(path.join(srcRoot, 'components/StatusPanel.jsx'), 'utf8');
  const snapshotSource = await fs.readFile(path.join(srcRoot, 'state/supportSnapshot.js'), 'utf8');
  assert.match(statusPanelSource, /lastExecutionRequestedProvider: lastExecutionMetadata\?\.execution_requested_provider/);
  assert.match(statusPanelSource, /lastExplicitProviderOverrideForRequest: lastExecutionMetadata\?\.explicit_provider_override_for_request/);
  assert.match(statusPanelSource, /Last Freshness Candidate Provider:/);
  assert.match(snapshotSource, /Explicit Provider Override For Request:/);
  assert.match(snapshotSource, /Provider Drift Boundary:/);
  assert.match(snapshotSource, /Provider Drift Policy Source:/);
});

test('AIStore bridge auto-revalidation rejects shallow-identical state updates', async () => {
  const aiStoreSource = await fs.readFile(path.join(srcRoot, 'state/aiStore.js'), 'utf8');
  assert.match(aiStoreSource, /const \[bridgeAutoRevalidation, setBridgeAutoRevalidationState\] = useState\(DEFAULT_BRIDGE_AUTO_REVALIDATION\)/);
  assert.match(aiStoreSource, /const setBridgeAutoRevalidation = useCallback\(\(nextValueOrUpdater\) => \{/);
  assert.match(aiStoreSource, /previousKeys\.length === nextKeys\.length/);
  assert.match(aiStoreSource, /previousKeys\.every\(\(key\) => Object\.prototype\.hasOwnProperty\.call\(next, key\) && Object\.is\(previous\[key\], next\[key\]\)\)/);
  assert.match(aiStoreSource, /store\.notify\.bridgeAutoRevalidation', 'skipped_same_semantic/);
});

test('restored interrupted assistant requests do not remain pending forever', async () => {
  const aiStoreSource = await fs.readFile(path.join(srcRoot, 'state/aiStore.js'), 'utf8');
  assert.match(aiStoreSource, /Previous assistant request was interrupted before completion\./);
  assert.match(aiStoreSource, /INTERRUPTED_RESTORED_REQUEST/);
  assert.match(aiStoreSource, /stream_finalized: true/);
  assert.match(aiStoreSource, /interruptedAssistant \? interruptedMessage : restoredOutputText/);
});
