/**
 * Autonomous Improvement Controller V1
 * 
 * Central orchestration layer for autonomous improvement agents.
 * Manages agent lifecycle, opportunity deduplication, and chat integration.
 * 
 * Phase 1: Analysis-only - read telemetry, identify opportunities, no execution
 * 
 * @version 1.0.0
 * @since 2026-11-29
 */

export const AUTONOMOUS_IMPROVEMENT_PHASE = 'analysis-only';

export const PHASE_1_SAFETY_CONSTRAINTS = {
  phase: 'analysis-only',
  allowedOperations: ['read', 'analyze', 'propose'],
  forbiddenOperations: ['write', 'execute', 'deploy', 'configure'],
  requiresApprovalFor: [],
  emergencyStop: true,
};

/**
 * Autonomous Opportunity Data Model
 */
export class AutonomousOpportunity {
  constructor({
    id,
    agentId,
    type,
    title,
    description,
    impactScore,
    effortEstimate,
    affectedComponents = [],
    analysisTimestamp = new Date().toISOString(),
    phase = 'analysis',
  }) {
    this.id = id;
    this.agentId = agentId;
    this.type = type; // 'optimization' | 'fix' | 'enhancement' | 'security'
    this.title = title;
    this.description = description;
    this.impactScore = impactScore; // 0-100
    this.effortEstimate = effortEstimate; // 'low' | 'medium' | 'high'
    this.affectedComponents = affectedComponents;
    this.analysisTimestamp = analysisTimestamp;
    this.phase = phase; // 'analysis' | 'proposal' | 'execution'
  }

  toObject() {
    return {
      id: this.id,
      agentId: this.agentId,
      type: this.type,
      title: this.title,
      description: this.description,
      impactScore: this.impactScore,
      effortEstimate: this.effortEstimate,
      affectedComponents: this.affectedComponents,
      analysisTimestamp: this.analysisTimestamp,
      phase: this.phase,
    };
  }
}

/**
 * Chat Message Formatter for Autonomous Opportunities
 */
export function formatOpportunityForChat(opportunity) {
  const agentName = opportunity.agentId === 'stephanos-ai-autonomous' 
    ? 'Stephanos AI' 
    : 'The Flywheel';
  
  const typeEmoji = {
    optimization: '⚡',
    fix: '🔧',
    enhancement: '🚀',
    security: '🔒',
  };

  return {
    id: `opportunity-${Date.now()}-${opportunity.id}`,
    type: 'autonomous_opportunity',
    agentId: opportunity.agentId,
    agentName: agentName,
    content: {
      title: `${typeEmoji[opportunity.type]} ${opportunity.title}`,
      description: opportunity.description,
      metadata: {
        impactScore: opportunity.impactScore,
        effortEstimate: opportunity.effortEstimate,
        affectedComponents: opportunity.affectedComponents,
        phase: opportunity.phase,
        timestamp: opportunity.analysisTimestamp,
      },
    },
  };
}

/**
 * Opportunity Deduplication Engine
 */
export class OpportunityDeduplicator {
  constructor(windowMs = 300000) { // 5 minute window by default
    this.windowMs = windowMs;
    this.seenOpportunities = new Map();
  }

  /**
   * Check if an opportunity is a duplicate
   */
  isDuplicate(opportunityId, agentId) {
    const key = `${agentId}:${opportunityId}`;
    const timestamp = Date.now();
    
    // Clean old entries outside the window
    this._cleanupOldEntries(timestamp);
    
    // Check if already seen
    if (this.seenOpportunities.has(key)) {
      return true;
    }
    
    // Mark as seen
    this.seenOpportunities.set(key, timestamp);
    return false;
  }

  _cleanupOldEntries(currentTime) {
    const cutoff = currentTime - this.windowMs;
    for (const [key, timestamp] of this.seenOpportunities.entries()) {
      if (timestamp < cutoff) {
        this.seenOpportunities.delete(key);
      }
    }
  }

  clear() {
    this.seenOpportunities.clear();
  }
}

/**
 * Priority Scoring Engine for Opportunities
 */
export class OpportunityScorer {
  constructor() {
    this.weights = {
      impactScore: 0.5,
      effortEstimate: 0.3,
      typePriority: 0.2,
    };
    
    this.effortMultipliers = {
      low: 1.2,    // Lower effort is better
      medium: 1.0,
      high: 0.8,   // Higher effort reduces priority
    };
    
    this.typePriorities = {
      security: 1.3,    // Security issues get priority boost
      fix: 1.1,         // Fixes slightly prioritized
      optimization: 1.0,
      enhancement: 0.9,
    };
  }

  /**
   * Calculate composite priority score (0-100)
   */
  calculatePriority(opportunity) {
    const impactScore = opportunity.impactScore || 50;
    const effortMultiplier = this.effortMultipliers[opportunity.effortEstimate] || 1.0;
    const typePriority = this.typePriorities[opportunity.type] || 1.0;
    
    // Base score from impact, adjusted by effort and type
    let priority = impactScore * effortMultiplier * typePriority;
    
    // Normalize to 0-100 range
    priority = Math.min(100, Math.max(0, Math.round(priority)));
    
    return priority;
  }

  /**
   * Sort opportunities by priority (descending)
   */
  sortOpportunities(opportunities) {
    return [...opportunities].sort((a, b) => {
      const scoreA = this.calculatePriority(a);
      const scoreB = this.calculatePriority(b);
      return scoreB - scoreA; // Descending order
    });
  }
}

/**
 * Autonomous Improvement Controller V1
 * 
 * Main orchestration class for managing autonomous improvement agents.
 */
export class AutonomousImprovementControllerV1 {
  constructor(options = {}) {
    this.options = options;
    this.agents = new Map();
    this.opportunities = [];
    this.deduplicator = new OpportunityDeduplicator(options.dedupWindowMs || 300000);
    this.scorer = new OpportunityScorer();
    this.enabled = false;
    this.logging = options.enableLogging !== false;
  }

  /**
   * Register an agent with the controller
   */
  registerAgent(agentId, agentInstance) {
    if (typeof agentId !== 'string' || !agentId) {
      throw new Error('Invalid agent ID');
    }
    
    if (!agentInstance || typeof agentInstance.analyze !== 'function') {
      throw new Error('Agent must have an analyze method');
    }
    
    this.agents.set(agentId, {
      instance: agentInstance,
      enabled: false,
      analyzing: false,
      lastAnalysis: null,
      errorCount: 0,
    });
    
    this._log(`Agent registered: ${agentId}`);
  }

  /**
   * Start an agent (begin monitoring and analysis)
   */
  async startAgent(agentId) {
    const agent = this.agents.get(agentId);
    if (!agent) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    
    // Phase 1 safety check
    if (PHASE_1_SAFETY_CONSTRAINTS.phase !== 'analysis-only') {
      throw new Error('Safety constraints violated - unexpected phase state');
    }
    
    agent.enabled = true;
    this.enabled = true;
    
    this._log(`Agent started: ${agentId}`);
    
    // Trigger initial analysis
    await this.analyzeWithAgent(agentId);
  }

  /**
   * Stop an agent (cease monitoring and analysis)
   */
  stopAgent(agentId) {
    const agent = this.agents.get(agentId);
    if (!agent) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    
    agent.enabled = false;
    agent.analyzing = false;
    
    // Check if all agents are stopped
    const anyEnabled = Array.from(this.agents.values()).some(a => a.enabled);
    this.enabled = anyEnabled;
    
    this._log(`Agent stopped: ${agentId}`);
  }

  /**
   * Emergency stop - disable all agents immediately
   */
  emergencyStop() {
    const agentIds = Array.from(this.agents.keys());
    for (const agentId of agentIds) {
      this.stopAgent(agentId);
    }
    
    // Clear opportunities
    this.opportunities = [];
    this.deduplicator.clear();
    
    this._log('🚨 EMERGENCY STOP: All agents disabled');
  }

  /**
   * Run analysis with a specific agent
   */
  async analyzeWithAgent(agentId) {
    const agent = this.agents.get(agentId);
    if (!agent) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    
    if (!agent.enabled) {
      this._log(`Agent ${agentId} is not enabled`);
      return [];
    }
    
    agent.analyzing = true;
    agent.errorCount = 0;
    
    try {
      const opportunities = await agent.instance.analyze();
      
      // Process opportunities
      for (const opp of opportunities) {
        // Deduplication check
        if (!this.deduplicator.isDuplicate(opp.id, agentId)) {
          this.opportunities.push(opp);
        }
      }
      
      // Sort by priority
      this.opportunities = this.scorer.sortOpportunities(this.opportunities);
      
      agent.lastAnalysis = new Date().toISOString();
      
      this._log(`Agent ${agentId} analysis complete: ${opportunities.length} opportunities`);
      
      return opportunities;
    } catch (error) {
      agent.errorCount += 1;
      this._log(`Agent ${agentId} analysis failed: ${error.message}`, 'error');
      throw error;
    } finally {
      agent.analyzing = false;
    }
  }

  /**
   * Get all opportunities, optionally filtered by agent
   */
  getOpportunities(filterByAgent = null) {
    let opportunities = [...this.opportunities];
    
    if (filterByAgent) {
      opportunities = opportunities.filter(opp => opp.agentId === filterByAgent);
    }
    
    // Sort by priority
    return this.scorer.sortOpportunities(opportunities);
  }

  /**
   * Get opportunities formatted for chat display
   */
  getChatMessages() {
    const opportunities = this.getOpportunities();
    return opportunities.map(opp => formatOpportunityForChat(opp));
  }

  /**
   * Get status of all agents
   */
  getStatus() {
    const agentStatuses = {};
    
    for (const [agentId, agent] of this.agents.entries()) {
      agentStatuses[agentId] = {
        enabled: agent.enabled,
        analyzing: agent.analyzing,
        lastAnalysis: agent.lastAnalysis,
        errorCount: agent.errorCount,
      };
    }
    
    return {
      phase: PHASE_1_SAFETY_CONSTRAINTS.phase,
      controllerEnabled: this.enabled,
      totalOpportunities: this.opportunities.length,
      agents: agentStatuses,
    };
  }

  /**
   * Score an opportunity and return priority
   */
  scoreOpportunity(opportunity) {
    return this.scorer.calculatePriority(opportunity);
  }

  /**
   * Get opportunity count statistics
   */
  getStatistics() {
    const opportunitiesByType = {};
    const opportunitiesByAgent = {};
    
    for (const opp of this.opportunities) {
      opportunitiesByType[opp.type] = (opportunitiesByType[opp.type] || 0) + 1;
      opportunitiesByAgent[opp.agentId] = (opportunitiesByAgent[opp.agentId] || 0) + 1;
    }
    
    return {
      total: this.opportunities.length,
      byType: opportunitiesByType,
      byAgent: opportunitiesByAgent,
      phase: PHASE_1_SAFETY_CONSTRAINTS.phase,
    };
  }

  /**
   * Clear all opportunities
   */
  clearOpportunities() {
    const count = this.opportunities.length;
    this.opportunities = [];
    this._log(`Cleared ${count} opportunities`);
    return count;
  }

  /**
   * Logging helper
   */
  _log(message, level = 'info') {
    if (!this.logging) return;
    
    const timestamp = new Date().toISOString();
    const prefix = `[${timestamp}] [AutonomousImprovementControllerV1]`;
    
    switch (level) {
      case 'error':
        console.error(`${prefix} ERROR: ${message}`);
        break;
      case 'warn':
        console.warn(`${prefix} WARN: ${message}`);
        break;
      default:
        console.log(`${prefix} ${message}`);
    }
  }
}

/**
 * Create and configure a new controller instance
 */
export function createAutonomousImprovementController(options = {}) {
  return new AutonomousImprovementControllerV1(options);
}

// Export for testing
export const __test__ = {
  OpportunityDeduplicator,
  OpportunityScorer,
};
