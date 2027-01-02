/**
 * Flywheel Learning Engine - Pattern Detection & Improvement Suggestions
 *
 * Observes user behavior, detects patterns, and generates actionable improvements.
 */

const FLYWHEEL_STORE_KEY = 'stephanos_flywheel_observations';
const PATTERN_THRESHOLD = 3; // Repeat X times before flagging as pattern
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const safeCount = value => Number.isSafeInteger(value) && value >= 0;
const safeDuration = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const safeNumberMap = (value, validEntry) => value == null || (isRecord(value)
  && Object.values(value).every(validEntry) && validEntry(Object.values(value).reduce((sum, entry) => sum + entry, 0)));
const safeObservation = row => isRecord(row)
  && typeof row.timestamp === 'string' && Number.isFinite(Date.parse(row.timestamp))
  && (row.recentActions == null || (Array.isArray(row.recentActions)
    && row.recentActions.every(action => isRecord(action) && typeof action.type === 'string')));
const nonemptyString = value => typeof value === 'string' && value.trim().length > 0;
const safePattern = row => isRecord(row) && nonemptyString(row.type)
  && typeof row.severity === 'string' && typeof row.description === 'string'
  && (row.items == null || Array.isArray(row.items))
  && (row.suggestions == null || (Array.isArray(row.suggestions) && row.suggestions.every(value => typeof value === 'string')));
const safeSuggestion = row => isRecord(row) && nonemptyString(row.id)
  && typeof row.description === 'string';
const safeSnapshot = data => isRecord(data) && isRecord(data.observations)
  && Object.values(data.observations).every(rows => Array.isArray(rows) && rows.every(safeObservation))
  && Array.isArray(data.patterns) && data.patterns.every(safePattern)
  && Array.isArray(data.suggestions) && data.suggestions.every(safeSuggestion)
  && new Set(data.suggestions.map(row => row.id)).size === data.suggestions.length
  && safeNumberMap(data._fileEditCounts, safeCount) && safeNumberMap(data._timeByArea, safeDuration);

function safeIncrement(map, key, increment, validEntry) {
  let total = 0;
  for (const value of map?.values() || []) {
    if (!validEntry(value)) return false;
    total += value;
  }
  return validEntry(total + increment) && validEntry((map?.get(key) || 0) + increment);
}

export class FlywheelLearningEngine {
  constructor() {
    this.observations = new Map(); // sessionId -> [observations]
    this.patterns = [];
    this.suggestions = [];
    this.baselineMetrics = null;

    this.loadFromStorage();
    this.startObservationCycle();
  }

  /**
   * Start automatic observation cycle
   */
  startObservationCycle() {
    // Observe every 5 minutes for active sessions
    this.observationInterval = setInterval(() => {
      this.captureCurrentState();
    }, 5 * 60 * 1000); // 5 minutes

    // Analyze patterns daily (on browser open)
    if (this._shouldAnalyzeToday()) {
      this.analyzePatterns();
    }
  }

  /**
   * Capture current state/activity
   */
  captureCurrentState() {
    this._captureObservation();
    this.saveToStorage();
  }

  _captureObservation() {
    const observation = {
      timestamp: new Date().toISOString(),
      windowTitle: document.title,
      activeTab: this._detectActiveContext(),
      recentActions: this._getRecentActions(),
      timeSpent: this._calculateTimeSpent()
    };

    const sessionId = `flywheel_${Date.now()}`;
    if (!this.observations.has(sessionId)) {
      this.observations.set(sessionId, []);
    }

    this.observations.get(sessionId).push(observation);
    return observation;
  }

  /**
   * Record a specific action for tracking
   */
  recordAction(actionType, context = {}) {
    if (typeof actionType !== 'string') return;
    // Validate and detach the context before creating or mutating an observation.
    // JSON is the persisted format; cyclic or unencodable inputs
    // must not invalidate the existing snapshot.
    try {
      context = JSON.parse(JSON.stringify(context));
    } catch { return; }
    const now = Date.now();
    let lastObservation = this._getLastObservation();

    if (!lastObservation || (now - new Date(lastObservation.timestamp).getTime() > 60000)) {
      // New minute window
      lastObservation = this._captureObservation();
    }

    const action = {
      type: actionType,
      timestamp: now,
      context
    };

    if (!lastObservation.recentActions) {
      lastObservation.recentActions = [];
    }
    lastObservation.recentActions.push(action);

    // Detect immediate patterns (e.g., file editing sequence)
    this._detectImmediatePattern(actionType, context);
    this.saveToStorage();
  }

  /**
   * Track file edit activity
   */
  trackFileEdit(filePath, editType = 'modify') {
    if (typeof filePath !== 'string' || typeof editType !== 'string'
        || !safeIncrement(this._fileEditCounts, filePath, 1, safeCount)) return;
    // Count edits per file
    if (!this._fileEditCounts) {
      this._fileEditCounts = new Map();
    }

    const currentCount = this._fileEditCounts.get(filePath) || 0;
    this._fileEditCounts.set(filePath, currentCount + 1);
    this.recordAction('file_edit', { filePath, editType });
  }

  /**
   * Track time spent in different areas/tools
   */
  trackTimeSpent(areaName, durationMs) {
    if (typeof areaName !== 'string' || !safeDuration(durationMs)
        || !safeIncrement(this._timeByArea, areaName, durationMs, safeDuration)) return;
    if (!this._timeByArea) {
      this._timeByArea = new Map();
    }

    const current = this._timeByArea.get(areaName) || 0;
    this._timeByArea.set(areaName, current + durationMs);
    this.recordAction('time_spent', { area: areaName, duration: durationMs });
  }

  /**
   * Analyze all observations to detect patterns
   */
  analyzePatterns() {
    // Clear old patterns
    this.patterns = [];

    // Pattern 1: Files edited frequently (potential hotspots)
    const frequentFiles = this._detectFrequentlyEditedFiles();
    if (frequentFiles.length > 0) {
      this.patterns.push({
        type: 'file_hotspot',
        severity: 'info',
        description: `Files edited ${PATTERN_THRESHOLD}+ times`,
        items: frequentFiles,
        suggestions: [
          'Consider if these files need architectural simplification',
          'Could some logic be extracted to utilities?',
          'Document the frequently-changing areas'
        ]
      });
    }

    // Pattern 2: Time sinks (areas taking disproportionate time)
    const timeSinks = this._detectTimeSinks();
    if (timeSinks.length > 0) {
      this.patterns.push({
        type: 'time_sink',
        severity: 'warning',
        description: `Areas consuming >30 minutes in single sessions`,
        items: timeSinks,
        suggestions: [
          'Look for automation opportunities',
          'Consider templates or code generation',
          'Review if this is expected complexity'
        ]
      });
    }

    // Pattern 3: Repetitive action sequences
    const repetitiveSequences = this._detectRepetitiveSequences();
    if (repetitiveSequences.length > 0) {
      this.patterns.push({
        type: 'repetitive_workflow',
        severity: 'info',
        description: `Action sequences repeated ${PATTERN_THRESHOLD}+ times`,
        items: repetitiveSequences,
        suggestions: [
          'Create a macro or script for this sequence',
          'Build a helper function/utility',
          'Consider if the tool can automate this'
        ]
      });
    }

    // Generate improvement suggestions
    this.generateSuggestions();

    // Save and notify
    this.saveToStorage();
    console.log('[Flywheel] Pattern analysis complete:', this.patterns.length, 'patterns detected');
  }

  /**
   * Generate improvement suggestions based on patterns
   */
  generateSuggestions() {
    this.suggestions = [];

    for (const pattern of this.patterns) {
      // Add pattern-specific suggestions
      this.suggestions.push({
        id: `suggestion_${Date.now()}_${this.suggestions.length}`,
        type: pattern.type,
        priority: pattern.severity === 'warning' ? 'high' : 'medium',
        title: this._generateSuggestionTitle(pattern),
        description: pattern.description,
        actions: pattern.suggestions,
        estimatedImpact: this._estimateImpact(pattern),
        createdAt: new Date().toISOString()
      });
    }

    // Sort by priority and impact
    this.suggestions.sort((a, b) => {
      const priorityOrder = { high: 3, medium: 2, low: 1 };
      const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
      if (priorityDiff !== 0) return priorityDiff;
      return b.estimatedImpact - a.estimatedImpact;
    });
  }

  /**
   * Get current improvement status
   */
  getImprovementStatus() {
    return {
      patternsDetected: this.patterns.length,
      suggestionsAvailable: this.suggestions.length,
      highPrioritySuggestions: this.suggestions.filter(s => s.priority === 'high').length,
      metrics: this.getMetrics(),
      recentPatterns: this.patterns.slice(0, 5).map(p => ({
        type: p.type,
        description: p.description
      })),
      topSuggestion: this.suggestions[0] || null
    };
  }

  /**
   * Get improvement metrics over time
   */
  getMetrics() {
    return {
      fileEditFrequency: {
        total: Array.from(this._fileEditCounts?.values() || []).reduce((a, b) => a + b, 0),
        uniqueFiles: this._fileEditCounts?.size || 0
      },
      timeDistribution: Object.fromEntries(
        Array.from(this._timeByArea?.entries() || []).map(([area, ms]) => [
          area,
          { totalMs: ms, formatted: this._formatDuration(ms) }
        ])
      ),
      patternsOverTime: this._getPatternHistory(),
      suggestionsImplemented: this.suggestions.filter(s => s.implemented).length,
      improvementTrend: this._calculateImprovementTrend()
    };
  }

  /**
   * Mark a suggestion as implemented (tracks progress)
   */
  markSuggestionImplemented(suggestionId) {
    if (!nonemptyString(suggestionId)) return false;
    const suggestion = this.suggestions.find(s => s.id === suggestionId);
    if (suggestion) {
      suggestion.implemented = true;
      suggestion.implementedAt = new Date().toISOString();

      // Update pattern history for trend calculation
      this._recordImprovement(suggestion.type);

      this.saveToStorage();
      return true;
    }
    return false;
  }

  /**
   * Get suggestions grouped by type
   */
  getSuggestionsByCategory() {
    return {
      automation: this.suggestions.filter(s =>
        ['repetitive_workflow', 'time_sink'].includes(s.type)
      ),
      architecture: this.suggestions.filter(s =>
        s.type === 'file_hotspot'
      ),
      documentation: this.suggestions.filter(s =>
        s.description.includes('document') || s.description.includes('Document')
      )
    };
  }

  // ================= Private Helpers =================

  _shouldAnalyzeToday() {
    const today = new Date().toDateString();
    try {
      const lastAnalysis = localStorage.getItem('flywheel_last_analysis');

      if (lastAnalysis !== today) {
        localStorage.setItem('flywheel_last_analysis', today);
        return true;
      }
      return false;
    } catch (error) {
      // A denied or full browser store must not prevent the launcher from loading.
      console.warn('[Flywheel] Daily analysis marker unavailable; continuing in memory:', error);
      return true;
    }
  }

  _detectActiveContext() {
    // Infer what the user is working on based on window/page state
    const url = window.location.href;

    if (url.includes('apps/stephanos')) return 'stephanos-ai';
    if (url.includes('cockpit')) return 'mission-cockpit';
    if (url.includes('vr')) return 'spatial-workspace';
    if (url.includes('music')) return 'music-tile';

    return 'launcher';
  }

  _getRecentActions() {
    // Placeholder for actual action tracking
    return [];
  }

  _calculateTimeSpent() {
    // Placeholder - would track time in different contexts
    return {};
  }

  _getLastObservation() {
    let lastObservation = null;
    for (const [sessionId, observations] of this.observations.entries()) {
      if (observations.length > 0) {
        lastObservation = observations[observations.length - 1];
      }
    }
    return lastObservation;
  }

  _detectFrequentlyEditedFiles() {
    const threshold = PATTERN_THRESHOLD;
    const frequent = [];

    for (const [file, count] of (this._fileEditCounts || []).entries()) {
      if (count >= threshold) {
        frequent.push({ file, count });
      }
    }

    return frequent.sort((a, b) => b.count - a.count);
  }

  _detectTimeSinks() {
    const threshold = 30 * 60 * 1000; // 30 minutes in ms
    const sinks = [];
    const totalTime = Array.from(this._timeByArea?.values() || []).reduce((a, b) => a + b, 0);

    for (const [area, totalMs] of (this._timeByArea || []).entries()) {
      if (totalMs >= threshold) {
        sinks.push({
          area,
          totalMs,
          formatted: this._formatDuration(totalMs),
          percentage: totalTime > 0 ? Math.round((totalMs / totalTime) * 100) : 0
        });
      }
    }

    return sinks.sort((a, b) => b.totalMs - a.totalMs);
  }

  _detectRepetitiveSequences() {
    // Simple sequence detection: look for repeated action patterns
    const sequences = new Map();

    for (const [sessionId, observations] of this.observations.entries()) {
      for (const obs of observations) {
        if (obs.recentActions && obs.recentActions.length >= 2) {
          // Create sequence key from action types
          const sequenceKey = obs.recentActions.slice(0, 3).map(a => a.type).join('-');

          const currentCount = sequences.get(sequenceKey) || 0;
          sequences.set(sequenceKey, currentCount + 1);
        }
      }
    }

    const repetitive = [];
    for (const [sequence, count] of sequences.entries()) {
      if (count >= PATTERN_THRESHOLD) {
        repetitive.push({ sequence: sequence.split('-'), count });
      }
    }

    return repetitive.sort((a, b) => b.count - a.count);
  }

  _detectImmediatePattern(actionType, context) {
    // Real-time pattern detection for immediate feedback
    // Example: detecting "edit file -> switch away -> come back" loops
  }

  _generateSuggestionTitle(pattern) {
    const titles = {
      file_hotspot: 'Reduce Code Complexity in Hotspots',
      time_sink: 'Automate Time-Consuming Tasks',
      repetitive_workflow: 'Create Automation for Repeated Actions'
    };
    return Object.hasOwn(titles,pattern.type) ? titles[pattern.type] : 'Improve Workflow Efficiency';
  }

  _estimateImpact(pattern) {
    // Estimate improvement impact (1-10 scale)
    if (pattern.severity === 'warning') return 8;
    if (pattern.items && pattern.items.length > 5) return 7;
    return 5;
  }

  _formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  }

  _getPatternHistory() {
    // Return pattern counts over time for trend analysis
    return [];
  }

  _calculateImprovementTrend() {
    // Calculate whether patterns are improving or worsening
    return 'stable';
  }

  _recordImprovement(type) {
    // Track improvement for future trend calculation
  }

  /**
   * Load from storage
   */
  loadFromStorage() {
    this.storageLoadState = 'UNAVAILABLE';
    this._expectedStoredRaw = undefined;
    try {
      const saved = localStorage.getItem(FLYWHEEL_STORE_KEY);
      if (saved === null) {
        // A successful explicit reload of an empty store must not resurrect
        // stale in-memory observations or counters from an earlier snapshot.
        this.observations = new Map();
        this.patterns = [];
        this.suggestions = [];
        this._fileEditCounts = undefined;
        this._timeByArea = undefined;
        this._expectedStoredRaw = null;
        this.storageLoadState = 'READABLE';
        return;
      }
      const data = JSON.parse(saved);
      // Validate the complete snapshot before adopting any state.
      if (!safeSnapshot(data)) return;

      this.observations = new Map(Object.entries(data.observations));
      this.patterns = data.patterns;
      this.suggestions = data.suggestions;
      // Adopt the recovered snapshot as a whole, never blend unsaved
      // provisional counters with the previously retained action history.
      this._fileEditCounts = data._fileEditCounts == null ? undefined : new Map(Object.entries(data._fileEditCounts));
      this._timeByArea = data._timeByArea == null ? undefined : new Map(Object.entries(data._timeByArea));
      this._expectedStoredRaw = saved;
      this.storageLoadState = 'READABLE';
    } catch (e) {
      console.warn('[Flywheel] Failed to load from storage:', e);
    }
  }

  /**
   * Save to storage
   */
  saveToStorage() {
    // Never replace unreadable browser-local evidence with partial/in-memory
    // state. A subsequent successful load can resume ordinary persistence.
    if (this.storageLoadState !== 'READABLE') return;
    try {
      const data = {
        observations: Object.fromEntries(this.observations),
        patterns: this.patterns,
        suggestions: this.suggestions,
        _fileEditCounts: this._fileEditCounts ? Object.fromEntries(this._fileEditCounts) : null,
        _timeByArea: this._timeByArea ? Object.fromEntries(this._timeByArea) : null,
        lastSaved: new Date().toISOString()
      };

      let candidateRaw;
      try {
        candidateRaw = JSON.stringify(data);
        if (!safeSnapshot(JSON.parse(candidateRaw))) throw new Error('Invalid learning snapshot');
      } catch (error) {
        this.storageLoadState = 'UNAVAILABLE';
        throw error;
      }
      // This detects an observed intervening update, not an atomic CAS. A
      // writer that races between getItem and setItem is outside its guarantee.
      let currentRaw;
      try { currentRaw = localStorage.getItem(FLYWHEEL_STORE_KEY); }
      catch (error) {
        this.storageLoadState = 'UNAVAILABLE';
        throw error;
      }
      if (currentRaw !== this._expectedStoredRaw) {
        this.storageLoadState = 'UNAVAILABLE';
        return;
      }
      localStorage.setItem(FLYWHEEL_STORE_KEY, candidateRaw);
      this._expectedStoredRaw = candidateRaw;
    } catch (e) {
      console.warn('[Flywheel] Failed to save to storage:', e);
    }
  }

  /**
   * Cleanup old observations (> 30 days)
   */
  cleanup() {
    const cutoff = Date.now() - (30 * 24 * 60 * 60 * 1000); // 30 days

    for (const [sessionId, observations] of this.observations.entries()) {
      if (observations.length > 0) {
        const firstObs = new Date(observations[0].timestamp).getTime();
        if (firstObs < cutoff) {
          this.observations.delete(sessionId);
        }
      }
    }

    this.saveToStorage();
  }
}

// Singleton instance
export const flywheelLearningEngine = new FlywheelLearningEngine();

/**
 * Convenience functions
 */
export function trackFileEdit(filePath, editType) {
  return flywheelLearningEngine.trackFileEdit(filePath, editType);
}

export function getImprovementStatus() {
  return flywheelLearningEngine.getImprovementStatus();
}

export function getSuggestions() {
  return flywheelLearningEngine.getSuggestionsByCategory();
}
