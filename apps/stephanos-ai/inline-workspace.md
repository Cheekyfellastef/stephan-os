# Stephanos AI Inline Workspace Integration

## Purpose
Enable Stephanos AI chat interface to be embedded directly in launcher tiles, avoiding navigation away from the launcher page.

## Technical Approach

### Option 1: Collapsible Tile Expansion (Recommended)
```javascript
// In command-deck.js or tile renderer:
function expandTile(tileElement, project) {
  // Insert inline workspace container below tile header
  const workspace = document.createElement('div');
  workspace.className = 'inline-workspace stephanos-ai-workspace';
  workspace.innerHTML = `
    <div class="workspace-shell">
      <!-- Import from apps/stephanos-ai/workspace.js styles -->
      <!-- Render agent-rail + conversation-stage inline -->
    </div>
  `;
  tileElement.appendChild(workspace);
}
```

### Option 2: Modal/Overlay Workspace
```javascript
// Click tile → open modal with full workspace
function launchInlineWorkspace(project) {
  // Show overlay/modal containing stephanos-ai/workspace.js content
  // Maintains launcher background for context switching
}
```

## Files to Modify
- `modules/command-deck/command-deck.js` - Add inline rendering support
- `apps/stephanos-ai/workspace.css` - Already has full layout styles ✅
- `apps/stephanos-ai/workspace.js` - Extract core workspace logic for reuse

## Implementation Steps
1. Extract chat UI from `stephanos-ai/workspace.js` into reusable component
2. Add tile expansion toggle to launcher tile renderer
3. Inject workspace HTML/CSS into expanded tile container
4. Bind event handlers for agent selection + message input
5. Optional: persist active inline workspaces across sessions

## Notes
- `workspace.css` already has complete dark theme with space background
- Agent rail, conversation stage, context rail all pre-styled
- Need to ensure event bus integration works in launcher context
