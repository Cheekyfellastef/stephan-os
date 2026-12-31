/**
 * Learning Status Indicator - Launcher-Level Visibility
 *
 * Adds real-time learning status visible from the launcher itself,
 * making Flywheel insights "up the stack" without needing to click tiles.
 */

import { flywheelLearningEngine } from './flywheelLearningEngine.mjs';

const LEARNING_STATUS_SELECTOR = '.launcher-learning-status';
const UPDATE_INTERVAL_MS = 30_000; // Update every 30 seconds
let learningStatusUpdateTimer = null;
const renderedLearningStatus = new WeakMap();

/**
 * Create and inject learning status indicator into launcher header
 */
export function createLearningStatusIndicator() {
  let indicator = document.querySelector(LEARNING_STATUS_SELECTOR);

  if (!indicator) {
    indicator = document.createElement('div');
    indicator.className = 'launcher-learning-status';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-live', 'polite');

    const header = document.querySelector('.launcher-header') ||
                   document.querySelector('header') ||
                   document.body;

    // Insert after launcher header or at top of body
    if (document.querySelector('.launcher-header')) {
      document.querySelector('.launcher-header').insertAdjacentElement('afterend', indicator);
    } else {
      document.body.insertAdjacentElement('afterbegin', indicator);
    }
  }

  updateLearningStatus(indicator);
}

/**
 * Update learning status with current metrics
 */
export function updateLearningStatus(indicator) {
  const status = flywheelLearningEngine.getImprovementStatus();

  let html = '';

  // Show patterns detected
  if (status.patternsDetected > 0) {
    html += `<span class="learning-badge patterns">🔍 ${status.patternsDetected} patterns detected</span>`;
  }

  // Show suggestions available (highlighted)
  if (status.suggestionsAvailable > 0) {
    const highPriority = status.highPrioritySuggestions || 0;
    const priorityBadge = highPriority > 0
      ? `<strong>(${highPriority} high)</strong>`
      : '';
    html += `<span class="learning-badge suggestions">💡 ${status.suggestionsAvailable} improvements available${priorityBadge}</span>`;
  }

  // Show implementations
  if (status.metrics?.suggestionsImplemented > 0) {
    html += `<span class="learning-badge implemented">✅ ${status.metrics.suggestionsImplemented} implemented</span>`;
  }

  // Empty state
  if (!html.trim()) {
    html = '<span class="learning-badge learning">🧠 Learning in progress...</span>';
  }

  const previous = renderedLearningStatus.get(indicator);
  if (!previous || previous.html !== html || indicator.innerHTML !== previous.serialized) {
    indicator.innerHTML = html;
    renderedLearningStatus.set(indicator, { html, serialized: indicator.innerHTML });
  }

  // Update badge on Flywheel tile if exists
  updateFlywheelTileBadge(status);
}

/**
 * Add live badge to Flywheel launcher tile
 */
function updateFlywheelTileBadge(status) {
  const flywheelTile = document.querySelector('[data-project-id="flywheel"]') ||
                       document.querySelector('.app-tile[data-folder="flywheel"]');

  if (flywheelTile && status.suggestionsAvailable > 0) {
    let badge = flywheelTile.querySelector('.flywheel-learning-badge');

    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'flywheel-learning-badge';
      badge.setAttribute('title', `${status.suggestionsAvailable} improvements available`);
      flywheelTile.appendChild(badge);
    }

    const highPriority = status.highPrioritySuggestions || 0;
    badge.textContent = `💡 ${status.suggestionsAvailable}`;
    badge.style.cssText = `
      position: absolute;
      top: -8px;
      right: -8px;
      background: #f5bd4f;
      color: #030711;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 999px;
      box-shadow: 0 2px 8px rgba(245, 189, 79, 0.4);
    `;

    if (highPriority > 0) {
      badge.style.background = '#ff6b6b';
      badge.textContent += ` ⚠️`;
    }
  }
}

/**
 * Start live updates
 */
export function startLearningStatusUpdates() {
  createLearningStatusIndicator();

  if (learningStatusUpdateTimer === null) {
    learningStatusUpdateTimer = setInterval(() => {
      const indicator = document.querySelector(LEARNING_STATUS_SELECTOR);
      if (indicator) {
        updateLearningStatus(indicator);
      }
    }, UPDATE_INTERVAL_MS);
  }
  return learningStatusUpdateTimer;
}

/**
 * CSS for learning status indicator
 */
export const learningStatusStyles = `
  .launcher-learning-status {
    display: flex;
    gap: 8px;
    padding: 12px 16px;
    background: linear-gradient(135deg, rgba(67, 233, 168, 0.1), rgba(88, 166, 255, 0.08));
    border-bottom: 1px solid rgba(67, 233, 168, 0.3);
    font-size: 13px;
    color: #edf4ff;
    flex-wrap: wrap;
  }

  .learning-badge {
    padding: 4px 8px;
    border-radius: 999px;
    font-weight: 500;
    background: rgba(7, 14, 29, 0.6);
    border: 1px solid rgba(67, 233, 168, 0.4);
    transition: all 0.2s ease;
  }

  .learning-badge.patterns {
    background: rgba(88, 166, 255, 0.15);
    border-color: rgba(88, 166, 255, 0.4);
  }

  .learning-badge.suggestions {
    background: rgba(245, 189, 79, 0.15);
    border-color: rgba(245, 189, 79, 0.4);
  }

  .learning-badge.implemented {
    background: rgba(67, 233, 168, 0.15);
    border-color: rgba(67, 233, 168, 0.4);
  }

  .learning-badge.learning {
    animation: pulse-learning 2s ease-in-out infinite;
  }

  @keyframes pulse-learning {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.7; }
  }
`;

/**
 * Inject styles
 */
export function injectLearningStatusStyles() {
  if (!document.getElementById('learning-status-styles')) {
    const styleEl = document.createElement('style');
    styleEl.id = 'learning-status-styles';
    styleEl.textContent = learningStatusStyles;
    document.head.appendChild(styleEl);
  }
}

// Auto-initialize when DOM ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectLearningStatusStyles();
      startLearningStatusUpdates();
    });
  } else {
    injectLearningStatusStyles();
    startLearningStatusUpdates();
  }
}
