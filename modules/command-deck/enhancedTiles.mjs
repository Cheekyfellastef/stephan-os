/**
 * Enhanced Tiles Module - Top-of-Stack Workspace Integration
 *
 * Elevates launcher tiles from simple redirect links to fully functional
 * inline workspaces. This is "taking up the stack" - moving chat interfaces
 * directly into the launcher layer for immediate access without navigation.
 */

// Registry of projects with enhanced inline workspace capabilities
export const INLINE_WORKSPACE_REGISTRY = {
  'stephanos-ai': {
    title: 'Stephanos AI',
    description: 'Full chat interface with agent selection and shared conversation',
    hasInlineWorkspace: true,
  },
  'flywheel': {
    title: 'Flywheel',
    description: 'Learning loop workspace with improvement tracking',
    hasInlineWorkspace: true,
  },
};

/** Check if project supports inline workspace */
export function supportsInlineWorkspace(project) {
  const projectId = String(project?.id || project?.folder || project?.name || '').trim().toLowerCase();
  return Boolean(INLINE_WORKSPACE_REGISTRY[projectId]);
}

/** Get workspace config for project */
export function getWorkspaceConfig(project) {
  const projectId = String(project?.id || project?.folder || project?.name || '').trim().toLowerCase();
  return INLINE_WORKSPACE_REGISTRY[projectId] || null;
}

/** Render enhanced tile with inline workspace capability marker */
export function renderEnhancedTileBadge(tile, safeProject, workspaceId) {
  const config = INLINE_WORKSPACE_REGISTRY[workspaceId];
  if (!config?.hasInlineWorkspace) return;

  // Add inline workspace indicator badge
  const badges = tile.querySelector('.app-tile-badges');
  if (badges) {
    const enhancedBadge = document.createElement('span');
    enhancedBadge.className = 'app-tile-badge app-tile-badge-enhanced';
    enhancedBadge.innerHTML = '<strong>🔌 ENHANCED</strong>';
    enhancedBadge.title = `${config.title}: Full workspace available inline - click to expand`;
    badges.appendChild(enhancedBadge);
  }

  // Add action label if not present
  const actionLabel = tile.querySelector('.app-tile-action');
  if (!actionLabel) {
    const actionDiv = document.createElement('div');
    actionDiv.className = 'app-tile-action';
    actionDiv.textContent = `Open ${config.title} Workspace →`;
    tile.appendChild(actionDiv);
  }

  // Store workspace info for click handler
  tile.dataset.workspaceId = workspaceId;
  tile.dataset.supportsInlineWorkspace = 'true';
  tile.dataset.workspaceTitle = config.title;
}

/**
 * Load Stephanos AI inline workspace into expanded tile
 */
export async function loadStephanosAIWorkspace(container, context) {
  try {
    console.log('[EnhancedTile] Loading Stephanos AI inline workspace');

    // Load workspace CSS dynamically if not already present
    if (!document.getElementById('stephanos-ai-workspace-style')) {
      const style = document.createElement('link');
      style.id = 'stephanos-ai-workspace-style';
      style.rel = 'stylesheet';
      style.href = './apps/stephanos-ai/workspace.css';
      document.head.appendChild(style);
    }

    // Create workspace container with mini-interface
    const workspace = document.createElement('div');
    workspace.addEventListener('click', event => event.stopPropagation());
    workspace.id = `inline-workspace-${container.dataset.workspaceId}`;
    workspace.className = 'inline-workspace-container stephanos-ai-inline';
    workspace.innerHTML = `
      <style>
        .inline-workspace-container {
          border: 1px solid rgba(125, 170, 255, 0.16);
          border-radius: 14px;
          margin-top: 12px;
          background: linear-gradient(180deg, rgba(8, 15, 31, 0.92), rgba(5, 10, 22, 0.84));
          backdrop-filter: blur(22px);
          overflow: hidden;
        }
        .inline-workspace-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 14px;
          background: rgba(7, 14, 29, 0.6);
          border-bottom: 1px solid rgba(125, 170, 255, 0.16);
        }
        .inline-workspace-toolbar span {
          font-size: 12px;
          font-weight: 600;
          color: #edf4ff;
        }
        .close-workspace-btn {
          background: transparent;
          border: none;
          color: #8ea2c8;
          font-size: 16px;
          cursor: pointer;
          padding: 4px 8px;
          border-radius: 6px;
        }
        .close-workspace-btn:hover {
          background: rgba(142, 162, 200, 0.1);
          color: #edf4ff;
        }
        .inline-workspace-content {
          padding: 14px;
          max-height: 400px;
          overflow-y: auto;
        }
        .mini-conversation-stage {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .mini-messages {
          flex: 1;
          min-height: 150px;
          max-height: 250px;
          overflow-y: auto;
          padding: 10px;
          background: rgba(2, 5, 13, 0.6);
          border-radius: 10px;
          border: 1px solid rgba(125, 170, 255, 0.1);
        }
        .mini-message {
          padding: 8px 12px;
          margin-bottom: 8px;
          border-radius: 8px;
          max-width: 80%;
          font-size: 13px;
        }
        .mini-message.user {
          background: rgba(53, 209, 226, 0.15);
          border: 1px solid rgba(53, 209, 226, 0.2);
          margin-left: auto;
        }
        .mini-message.assistant {
          background: rgba(78, 130, 255, 0.08);
          border: 1px solid rgba(78, 130, 255, 0.13);
        }
        .mini-composer {
          display: flex;
          gap: 8px;
          align-items: flex-end;
          padding: 10px;
          background: rgba(2, 5, 13, 0.6);
          border-radius: 10px;
          border: 1px solid rgba(125, 170, 255, 0.1);
        }
        .mini-composer textarea {
          flex: 1;
          background: transparent;
          border: none;
          color: #edf4ff;
          font-size: 13px;
          resize: none;
          outline: none;
          max-height: 100px;
        }
        .mini-composer textarea::placeholder {
          color: #8ea2c8;
        }
        .mini-composer button {
          background: linear-gradient(135deg, rgba(69, 229, 255, 0.18), rgba(157, 103, 255, 0.18));
          border: 1px solid rgba(101, 210, 255, 0.28);
          color: #55e6ff;
          padding: 8px 14px;
          border-radius: 8px;
          cursor: pointer;
          font-size: 14px;
        }
        .mini-composer button:hover {
          background: linear-gradient(135deg, rgba(69, 229, 255, 0.28), rgba(157, 103, 255, 0.28));
        }
        .workspace-welcome {
          text-align: center;
          padding: 20px;
          color: #8ea2c8;
          font-size: 13px;
        }
      </style>

      <div class="inline-workspace-toolbar">
        <span>🤖 Stephanos AI Workspace</span>
        <button type="button" class="close-workspace-btn" title="Close inline workspace">✕</button>
      </div>
      <div class="inline-workspace-content">
        <div class="mini-conversation-stage">
          <div class="mini-messages" id="mini-messages-${container.dataset.workspaceId}">
            <div class="workspace-welcome">
              <p><strong>Welcome to Stephanos AI</strong></p>
              <p>Chat with agents, teams, and the whole project.</p>
              <p style="margin-top: 10px; font-size: 11px; opacity: 0.7;">This is an enhanced inline workspace — no page navigation required.</p>
            </div>
          </div>
          <form class="mini-composer" id="mini-composer-${container.dataset.workspaceId}">
            <textarea placeholder="Message Stephanos AI..." rows="1"></textarea>
            <button type="submit">➜</button>
          </form>
        </div>
      </div>
    `;

    // Add close handler
    workspace.querySelector('.close-workspace-btn').onclick = (e) => {
      e.preventDefault();
      container.classList.remove('app-tile-expanded');
      setTimeout(() => workspace.remove(), 200);
    };

    // Handle composer submission
    const composer = workspace.querySelector(`#mini-composer-${container.dataset.workspaceId}`);
    if (composer) {
      composer.addEventListener('submit', async (e) => {
        e.preventDefault();
        const textarea = composer.querySelector('textarea');
        const prompt = textarea.value.trim();
        if (!prompt) return;

        // Add user message to conversation
        const messagesDiv = workspace.querySelector('.mini-messages');
        const userMsg = document.createElement('div');
        userMsg.className = 'mini-message user';
        userMsg.textContent = prompt;
        messagesDiv.appendChild(userMsg);
        messagesDiv.scrollTop = messagesDiv.scrollHeight;

        textarea.value = '';
        textarea.style.height = 'auto';

        // Show placeholder response (would connect to real AI backend)
        const assistantMsg = document.createElement('div');
        assistantMsg.className = 'mini-message assistant';
        assistantMsg.innerHTML = '<em>Inline chat preview</em><br/><small style="color:#8ea2c8">Inline workspace demo — full integration with /api/ai endpoint coming next.</small>';
        messagesDiv.appendChild(assistantMsg);
        messagesDiv.scrollTop = messagesDiv.scrollHeight;

        console.log('[Mini Composer] Sending:', prompt);
      });

      // Auto-grow textarea
      const textarea = composer.querySelector('textarea');
      textarea.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 100) + 'px';
      });
    }

    container.appendChild(workspace);

  } catch (error) {
    console.error('[EnhancedTile] Failed to load Stephanos AI workspace:', error);
  }
}

/**
 * Load Flywheel inline workspace into expanded tile
 */
export async function loadFlywheelWorkspace(container, context) {
  try {
    console.log('[EnhancedTile] Loading Flywheel inline workspace');

    const workspace = document.createElement('div');
    workspace.addEventListener('click', event => event.stopPropagation());
    workspace.id = `inline-workspace-${container.dataset.workspaceId}`;
    workspace.className = 'inline-workspace-container flywheel-inline';
    workspace.innerHTML = `
      <style>
        .flywheel-mini-panel {
          padding: 16px;
        }
        .flywheel-cycle-indicator {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 16px;
        }
        .cycle-dot {
          width: 12px;
          height: 12px;
          border-radius: 50%;
          background: #43e9a8;
          box-shadow: 0 0 12px rgba(67, 233, 168, 0.75);
        }
        .cycle-status {
          font-size: 12px;
          color: #edf4ff;
        }
        .flywheel-summary {
          background: rgba(67, 233, 168, 0.08);
          border: 1px solid rgba(67, 233, 168, 0.2);
          border-radius: 10px;
          padding: 12px;
          font-size: 13px;
          color: #d0ebff;
        }
      </style>

      <div class="inline-workspace-toolbar">
        <span>🔄 Flywheel Learning Loop</span>
        <button type="button" class="close-workspace-btn">✕</button>
      </div>
      <div class="inline-workspace-content">
        <div class="flywheel-mini-panel">
          <div class="flywheel-cycle-indicator">

            <span class="cycle-status">Flywheel workspace preview</span>
          </div>
          <div class="flywheel-summary">
            <strong>Learning and improvements</strong><br/>
            Open Flywheel for the current learning cycle and recorded improvements.<br/><br/>
            <small style="color:#8ea2c8">Enhanced inline workspace — click tile header to close.</small>
          </div>
        </div>
      </div>
    `;

    workspace.querySelector('.close-workspace-btn').onclick = (e) => {
      e.preventDefault();
      container.classList.remove('app-tile-expanded');
      setTimeout(() => workspace.remove(), 200);
    };

    container.appendChild(workspace);

  } catch (error) {
    console.error('[EnhancedTile] Failed to load Flywheel workspace:', error);
  }
}

/**
 * Toggle inline workspace expansion on tile click
 */
export function toggleInlineWorkspace(tile, context) {
  const workspaceId = tile.dataset.workspaceId;
  if (!workspaceId) return false;

  const isExpanded = tile.classList.contains('app-tile-expanded');

  if (isExpanded) {
    // Collapse
    tile.classList.remove('app-tile-expanded');
    const existingWorkspace = tile.querySelector('.inline-workspace-container');
    if (existingWorkspace) {
      setTimeout(() => existingWorkspace.remove(), 200);
    }
  } else {
    // Expand and load workspace
    tile.classList.add('app-tile-expanded');

    const config = INLINE_WORKSPACE_REGISTRY[workspaceId];
    if (!config?.hasInlineWorkspace) return false;

    // Load appropriate workspace based on project ID
    if (workspaceId === 'stephanos-ai') {
      loadStephanosAIWorkspace(tile, context);
    } else if (workspaceId === 'flywheel') {
      loadFlywheelWorkspace(tile, context);
    }
  }

  return true;
}
