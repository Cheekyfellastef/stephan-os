/**
 * Memory Insights Display - Launcher-Level Memory Visibility
 * 
 * Shows recent memory insights on the launcher itself, making
 * conversation memory visible without opening Stephanos AI.
 */

import { conversationMemory, getRecentSessions } from './conversationMemory.mjs';

const MEMORY_INSIGHTS_SELECTOR = '.launcher-memory-insights';
const MAX_INSIGHTS = 3;

/**
 * Get recent memory insights for display
 */
export function getRecentMemoryInsights() {
  const sessions = getRecentSessions(MAX_INSIGHTS);
  
  return sessions.map(session => ({
    topic: session.topics && session.topics.length > 0 ? session.topics[0] : 'general',
    messageCount: session.messages?.length || 0,
    snippet: (session.messages?.slice(-1)[0]?.content || 'No content').substring(0, 60) + '...'
  }));
}

/**
 * Create and inject memory insights display into launcher
 */
export function createMemoryInsightsDisplay() {
  let container = document.querySelector(MEMORY_INSIGHTS_SELECTOR);
  
  if (!container) {
    container = document.createElement('div');
    container.className = 'launcher-memory-insights';
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', 'Recent memory insights');
    
    // Insert after learning status or at top of launcher
    const insertPoint = document.querySelector('.launcher-learning-status') || 
                        document.querySelector('#project-registry') ||
                        document.body;
    
    if (document.querySelector('.launcher-learning-status')) {
      document.querySelector('.launcher-learning-status').insertAdjacentElement('afterend', container);
    } else if (document.querySelector('#project-registry')) {
      document.querySelector('#project-registry').insertAdjacentElement('beforebegin', container);
    } else {
      document.body.insertAdjacentElement('afterbegin', container);
    }
  }
  
  updateMemoryInsights(container);
}

/**
 * Update memory insights display
 */
export function updateMemoryInsights(container) {
  const insights = getRecentMemoryInsights();
  
  if (insights.length === 0) {
    container.innerHTML = '<div class="memory-empty">💾 Memory will show insights here after conversations</div>';
    return;
  }
  
  container.innerHTML = `
    <div class="memory-header">
      <span class="memory-icon">💾</span>
      <span class="memory-title">Recent Insights (${insights.length})</span>
    </div>
    <div class="memory-list">
      ${insights.map(INSIGHT => `
        <div class="memory-item" data-topic="${insight.topic}">
          <span class="memory-topic">#${insight.topic}</span>
          <span class="memory-snippet">${insight.snippet}</span>
          <span class="memory-count">${insight.messageCount} msgs</span>
        </div>
      `).join('')}
    </div>
  `;
}

/**
 * Start live memory updates
 */
export function startMemoryUpdates(intervalMs = 60_000) {
  createMemoryInsightsDisplay();
  
  setInterval(() => {
    const container = document.querySelector(MEMORY_INSIGHTS_SELECTOR);
    if (container) {
      updateMemoryInsights(container);
    }
  }, intervalMs);
}

/**
 * CSS for memory insights display
 */
export const memoryInsightsStyles = `
  .launcher-memory-insights {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 16px;
    background: linear-gradient(135deg, rgba(157, 103, 255, 0.1), rgba(69, 229, 255, 0.08));
    border-bottom: 1px solid rgba(157, 103, 255, 0.3);
    max-width: 400px;
    margin: 0 auto 16px;
  }
  
  .memory-header {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    color: #edf4ff;
    font-size: 14px;
  }
  
  .memory-icon {
    font-size: 16px;
  }
  
  .memory-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  
  .memory-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: rgba(7, 14, 29, 0.6);
    border: 1px solid rgba(157, 103, 255, 0.3);
    border-radius: 8px;
    font-size: 12px;
    color: #edf4ff;
    transition: all 0.2s ease;
  }
  
  .memory-item:hover {
    background: rgba(157, 103, 255, 0.1);
    border-color: rgba(157, 103, 255, 0.6);
  }
  
  .memory-topic {
    color: #9e74ff;
    font-weight: 600;
    flex-shrink: 0;
  }
  
  .memory-snippet {
    color: #8ea2c8;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
  }
  
  .memory-count {
    color: var(--muted);
    font-size: 11px;
    flex-shrink: 0;
  }
  
  .memory-empty {
    text-align: center;
    padding: 20px;
    color: #8ea2c8;
    font-style: italic;
  }
`;

/**
 * Inject styles
 */
export function injectMemoryInsightsStyles() {
  if (!document.getElementById('memory-insights-styles')) {
    const styleEl = document.createElement('style');
    styleEl.id = 'memory-insights-styles';
    styleEl.textContent = memoryInsightsStyles;
    document.head.appendChild(styleEl);
  }
}

// Auto-initialize
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectMemoryInsightsStyles();
      startMemoryUpdates();
    });
  } else {
    injectMemoryInsightsStyles();
    startMemoryUpdates();
  }
}
