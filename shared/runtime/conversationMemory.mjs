/**
 * Conversation Memory System for Stephanos AI
 *
 * Provides persistent memory across sessions, topic-based retrieval,
 * and user-confirmed learning capability.
 */

const MEMORY_STORE_KEY = 'stephanos_conversation_memory';
const MAX_AGE_DAYS = 90; // Purge conversations older than 3 months

export class ConversationMemory {
  constructor() {
    this.store = new Map();
    this.topicsIndex = new Map(); // topic -> [sessionIds]
    this.loadFromStorage();
  }

  /**
   * Load memory from localStorage
   */
  loadFromStorage() {
    this.storageLoadState = 'UNAVAILABLE';
    try {
      const saved = localStorage.getItem(MEMORY_STORE_KEY);
      if (saved === null) this.storageLoadState = 'READABLE';
      if (saved) {
        const data = JSON.parse(saved);
        Object.entries(data.sessions || {}).forEach(([id, session]) => {
          this.store.set(id, session);
          (session.topics || []).forEach(topic => {
            if (!this.topicsIndex.has(topic)) {
              this.topicsIndex.set(topic, []);
            }
            this.topicsIndex.get(topic).push(id);
          });
        });
        if (data.sessions && typeof data.sessions === 'object' && !Array.isArray(data.sessions)) {
          this.storageLoadState = 'READABLE';
        }
      }
    } catch (e) {
      console.warn('[ConversationMemory] Failed to load from storage:', e);
    }
  }

  /**
   * Persist memory to localStorage
   */
  saveToStorage() {
    try {
      const data = {
        sessions: Object.fromEntries(this.store),
        lastUpdated: new Date().toISOString()
      };
      localStorage.setItem(MEMORY_STORE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('[ConversationMemory] Failed to save to storage:', e);
    }
  }

  /**
   * Create a new session record
   */
  createSession() {
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const session = {
      id: sessionId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
      topics: [],
      userPreferences: {},
      decisionsMade: [],
      learnedFacts: [] // User-confirmed memories
    };
    this.store.set(sessionId, session);
    return sessionId;
  }

  /**
   * Add a message to the current session
   */
  addMessage(sessionId, role, content, metadata = {}) {
    const session = this.store.get(sessionId);
    if (!session) return false;

    session.messages.push({
      id: `msg_${Date.now()}`,
      role, // 'user', 'assistant', 'system'
      content,
      timestamp: new Date().toISOString(),
      metadata
    });

    session.updatedAt = new Date().toISOString();

    // Auto-detect topics from content (simple keyword matching)
    this._detectTopicsFromMessage(sessionId, content);

    this.saveToStorage();
    return true;
  }

  /**
   * Remember a fact the user explicitly confirmed
   */
  rememberFact(sessionId, fact, category = 'preference') {
    const session = this.store.get(sessionId);
    if (!session) return false;

    const learnedFact = {
      id: `fact_${Date.now()}`,
      fact,
      category, // 'preference', 'decision', 'knowledge'
      confirmedAt: new Date().toISOString(),
      confidence: 1.0 // User-confirmed = high confidence
    };

    session.learnedFacts.push(learnedFact);
    session.updatedAt = new Date().toISOString();

    this.saveToStorage();
    return true;
  }

  /**
   * Get all sessions about a specific topic
   */
  getRelatedConversations(topic, options = {}) {
    const daysBack = options.daysBack || 30;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysBack);

    const sessionIds = this.topicsIndex.get(topic) || [];
    const relatedSessions = [];

    for (const id of sessionIds) {
      const session = this.store.get(id);
      if (!session) continue;

      const sessionDate = new Date(session.createdAt);
      if (sessionDate >= cutoffDate) {
        relatedSessions.push({
          ...session,
          relevanceScore: this._calculateRelevance(session, topic)
        });
      }
    }

    // Sort by relevance
    return relatedSessions.sort((a, b) => b.relevanceScore - a.relevanceScore);
  }

  /**
   * Get user preferences and learned facts
   */
  getUserContext() {
    const allFacts = [];

    for (const session of this.store.values()) {
      allFacts.push(...session.learnedFacts.map(f => ({
        ...f,
        sessionId: session.id
      })));
    }

    // Aggregate by category
    return {
      preferences: allFacts.filter(f => f.category === 'preference').map(f => f.fact),
      decisions: allFacts.filter(f => f.category === 'decision').map(f => f.fact),
      knowledge: allFacts.filter(f => f.category === 'knowledge').map(f => f.fact)
    };
  }

  /**
   * Get context for a current conversation based on topic
   */
  getContextForConversation(topic) {
    const related = this.getRelatedConversations(topic, { daysBack: 60 });

    if (related.length === 0) {
      return {
        hasPreviousContext: false,
        messages: [],
        userPreferences: this.getUserContext()
      };
    }

    // Extract relevant messages from past conversations
    const contextMessages = [];
    for (const session of related.slice(0, 3)) { // Top 3 most relevant
      const topicMessages = session.messages.filter(msg =>
        msg.content.toLowerCase().includes(topic.toLowerCase())
      );
      contextMessages.push(...topicMessages.map(msg => ({
        ...msg,
        fromSession: session.id,
        isHistorical: true
      })));
    }

    return {
      hasPreviousContext: true,
      contextSummary: `Found ${related.length} previous conversation(s) about "${topic}"`,
      messages: contextMessages.slice(0, 10), // Limit to last 10 relevant messages
      userPreferences: this.getUserContext()
    };
  }

  /**
   * Clean up old sessions
   */
  cleanupOldSessions() {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - MAX_AGE_DAYS);

    for (const [id, session] of this.store.entries()) {
      if (new Date(session.createdAt) < cutoffDate) {
        this.store.delete(id);

        // Remove from topics index
        for (const topic of session.topics) {
          const topicSessions = this.topicsIndex.get(topic);
          if (topicSessions) {
            const idx = topicSessions.indexOf(id);
            if (idx > -1) topicSessions.splice(idx, 1);
          }
        }
      }
    }

    this.saveToStorage();
  }

  // ================= Private Helpers =================

  /**
   * Auto-detect topics from message content
   */
  _detectTopicsFromMessage(sessionId, content) {
    const session = this.store.get(sessionId);
    if (!session) return;

    // Simple keyword-based topic detection
    const topicKeywords = [
      'architecture', 'design pattern', 'refactoring',
      'bug fix', 'feature request', 'documentation',
      'deployment', 'testing', 'performance', 'security'
    ];

    const lowerContent = content.toLowerCase();
    for (const keyword of topicKeywords) {
      if (lowerContent.includes(keyword)) {
        if (!session.topics.includes(keyword)) {
          session.topics.push(keyword);

          if (!this.topicsIndex.has(keyword)) {
            this.topicsIndex.set(keyword, []);
          }
          this.topicsIndex.get(keyword).push(sessionId);
        }
      }
    }
  }

  /**
   * Calculate relevance score for a session
   */
  _calculateRelevance(session, topic) {
    let score = 0;

    // Recent conversations are more relevant
    const ageDays = (Date.now() - new Date(session.createdAt).getTime()) / (1000 * 60 * 60 * 24);
    score += Math.max(0, 30 - ageDays) / 10; // Decay over time

    // Message count about topic increases relevance
    const topicMessageCount = session.messages.filter(msg =>
      msg.content.toLowerCase().includes(topic.toLowerCase())
    ).length;
    score += topicMessageCount * 0.5;

    // Has related learned facts?
    const hasRelatedFacts = session.learnedFacts.some(fact =>
      fact.fact.toLowerCase().includes(topic.toLowerCase())
    );
    if (hasRelatedFacts) score += 3;

    return score;
  }
}

// Singleton instance for easy import anywhere
export const conversationMemory = new ConversationMemory();

/**
 * Convenience functions for quick access
 */
export function remember(sessionId, fact, category = 'preference') {
  return conversationMemory.rememberFact(sessionId, fact, category);
}

export function getContext(topic) {
  return conversationMemory.getContextForConversation(topic);
}

export function getRelatedConversations(topic, options = {}) {
  return conversationMemory.getRelatedConversations(topic, options);
}

export function getRecentSessions(maxResults = 3) {
  // Get all sessions sorted by updatedAt descending
  const sessionTime = session => {
    const timestamp = Date.parse(session.updatedAt || session.createdAt || '');
    return Number.isFinite(timestamp) ? timestamp : 0;
  };
  const sessionsArray = Array.from(conversationMemory.store.entries())
    .map(([id, session]) => ({ id, ...session }))
    .sort((a, b) => sessionTime(b) - sessionTime(a));
  return sessionsArray.slice(0, maxResults);
}
