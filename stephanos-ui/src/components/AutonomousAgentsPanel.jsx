/**
 * Autonomous Agents Panel
 * 
 * Displays autonomous improvement opportunities from Stephanos AI and Flywheel agents.
 * Phase 1: Analysis-Only display (no execution authority)
 * 
 * @version 1.0.0
 * @since 2026-11-29
 */

import { useEffect, useMemo, useState } from 'react';
import CollapsiblePanel from './CollapsiblePanel';
import { useAIStore } from '../state/aiStore';

// Import agent modules (shared code)
import { createStephanosAIAutonomousAgent } from '../../../shared/agents/stephanosAIAutonomousAgentV1.mjs';
import { createFlywheelAutonomousController } from '../../../shared/agents/flywheelAutonomousControllerV1.mjs';

const REFRESH_INTERVAL_MS = 30000; // Refresh every 30 seconds
const PHASE_1_ANALYSIS_ONLY = true; // Safety flag for Phase 1

/**
 * Badge component for opportunity type
 */
function OpportunityBadge({ type }) {
  const badgeStyles = {
    fix: { color: '#ef4444', bg: '#fef2f2' },     // Red
    optimization: { color: '#f59e0b', bg: '#fffbeb' }, // Amber
    enhancement: { color: '#3b82f6', bg: '#eff6ff' },  // Blue
    capability: { color: '#10b981', bg: '#ecfdf5' },   // Green
  };

  const style = badgeStyles[type] || badgeStyles.fix;

  return (
    <span style={{
      backgroundColor: style.bg,
      color: style.color,
      padding: '2px 8px',
      borderRadius: '4px',
      fontSize: '12px',
      fontWeight: '500',
      marginRight: '8px',
    }}>
      {type.toUpperCase()}
    </span>
  );
}

/**
 * Impact score indicator
 */
function ImpactIndicator({ score }) {
  const percentage = Math.min(100, Math.max(0, score));
  let color = '#ef4444'; // Red
  if (percentage >= 50) color = '#f59e0b'; // Amber
  if (percentage >= 75) color = '#10b981'; // Green

  return (
    <span style={{
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      fontSize: '12px',
    }}>
      <div style={{
        width: '60px',
        height: '8px',
        backgroundColor: '#e5e7eb',
        borderRadius: '4px',
        overflow: 'hidden',
      }}>
        <div style={{
          width: `${percentage}%`,
          height: '100%',
          backgroundColor: color,
          transition: 'width 0.3s ease',
        }} />
      </div>
      <span style={{ color: '#6b7280', minWidth: '35px' }}>{score}/100</span>
    </span>
  );
}

/**
 * Individual opportunity card
 */
function OpportunityCard({ opportunity }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div style={{
      border: '1px solid #e5e7eb',
      borderRadius: '8px',
      padding: '12px',
      marginBottom: '8px',
      backgroundColor: '#ffffff',
      transition: 'all 0.2s ease',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
            <OpportunityBadge type={opportunity.type} />
            <span style={{
              fontSize: '14px',
              fontWeight: '600',
              color: '#1f2937',
            }}>
              {opportunity.title}
            </span>
          </div>
          
          {/* Impact and Effort */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
            <ImpactIndicator score={opportunity.impactScore} />
            <span style={{
              fontSize: '12px',
              color: '#6b7280',
            }}>
              Effort: <strong>{opportunity.effortEstimate}</strong>
            </span>
          </div>

          {/* Description (truncated) */}
          <p style={{
            fontSize: '13px',
            color: '#4b5563',
            lineHeight: '1.5',
            marginBottom: expanded ? '12px' : '0',
            whiteSpace: expanded ? 'normal' : 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}>
            {opportunity.description}
          </p>

          {/* Affected components */}
          {opportunity.affectedComponents && opportunity.affectedComponents.length > 0 && (
            <div style={{
              fontSize: '12px',
              color: '#6b7280',
              marginTop: '8px',
            }}>
              <strong>Affected:</strong>{' '}
              {opportunity.affectedComponents.slice(0, expanded ? undefined : 2).map((comp, i) => (
                <span key={i} style={{ color: '#3b82f6' }}>{comp}</span>
              ))}
              {(!expanded && opportunity.affectedComponents.length > 2) && '...'}
            </div>
          )}
        </div>

        {/* Expand/Collapse button */}
        <button
          onClick={() => setExpanded(!expanded)}
          style={{
            background: 'none',
            border: 'none',
            padding: '4px 8px',
            cursor: 'pointer',
            color: '#6b7280',
            fontSize: '12px',
            borderRadius: '4px',
          }}
        >
          {expanded ? '▼' : '▶'}
        </button>
      </div>

      {/* Expandable details */}
      {expanded && (
        <div style={{
          marginTop: '12px',
          paddingTop: '12px',
          borderTop: '1px solid #e5e7eb',
        }}>
          <pre style={{
            fontSize: '12px',
            color: '#4b5563',
            backgroundColor: '#f9fafb',
            padding: '8px',
            borderRadius: '4px',
            overflow: 'auto',
            maxHeight: '200px',
          }}>
            {opportunity.description}
          </pre>

          {opportunity.affectedComponents && opportunity.affectedComponents.length > 0 && (
            <div style={{ marginTop: '8px' }}>
              <strong style={{ fontSize: '12px', color: '#374151' }}>Affected Components:</strong>
              <ul style={{
                fontSize: '12px',
                color: '#4b5563',
                marginLeft: '20px',
                marginTop: '4px',
              }}>
                {opportunity.affectedComponents.map((comp, i) => (
                  <li key={i}>{comp}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Phase 1 safety notice */}
          <div style={{
            marginTop: '12px',
            padding: '8px',
            backgroundColor: '#fef3c7',
            borderLeft: '3px solid #f59e0b',
            borderRadius: '4px',
          }}>
            <strong style={{ fontSize: '12px', color: '#92400e' }}>⚠️ Phase 1 Status:</strong>
            <p style={{ fontSize: '12px', color: '#78350f', margin: '4px 0 0 0' }}>
              Analysis-only mode. This opportunity is identified but not yet actionable. 
              Execution authority requires Phase 2+ authorization.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Agent status indicator
 */
function AgentStatusIndicator({ agentId, status, opportunities }) {
  const isRunning = status?.phase === 'analysis-only';
  
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      marginBottom: '12px',
      padding: '8px',
      backgroundColor: '#f9fafb',
      borderRadius: '6px',
      border: '1px solid #e5e7eb',
    }}>
      {/* Status dot */}
      <div style={{
        width: '10px',
        height: '10px',
        borderRadius: '50%',
        backgroundColor: isRunning ? '#10b981' : '#ef4444',
        animation: isRunning ? 'pulse 2s infinite' : 'none',
      }} />

      <div style={{ flex: 1 }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '13px',
          fontWeight: '600',
          color: '#374151',
        }}>
          {agentId === 'stephanos-ai-autonomous' ? '🤖 Stephanos AI Agent' : 
           agentId === 'flywheel-autonomous' ? '🔁 Flywheel Agent' : 
           agentId}
          <span style={{
            fontSize: '12px',
            fontWeight: 'normal',
            color: '#6b7280',
          }}>
            ({status?.phase || 'unknown'})
          </span>
        </div>

        {/* Opportunity count */}
        {opportunities && opportunities.length > 0 && (
          <div style={{
            fontSize: '12px',
            color: '#6b7280',
            marginTop: '4px',
          }}>
            Found <strong>{opportunities.length}</strong> opportunity{opportunities.length !== 1 ? 's' : ''}
            {opportunities.length > 0 && (
              <span style={{ marginLeft: '8px' }}>
                • Top impact: <strong>{Math.max(...opportunities.map(o => o.impactScore))}/100</strong>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Main Autonomous Agents Panel component
 */
export default function AutonomousAgentsPanel() {
  const [analysisResults, setAnalysisResults] = useState({
    stephanosAI: { opportunities: [], status: null, error: null },
    flywheel: { opportunities: [], status: null, error: null },
  });
  
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(null);

  /**
   * Run autonomous analysis
   */
  const runAnalysis = async () => {
    setIsAnalyzing(true);
    
    try {
      // Initialize agents
      const stephanosAgent = createStephanosAIAutonomousAgent({ enableLogging: false });
      const flywheelController = createFlywheelAutonomousController({ enableLogging: false });

      // Run analysis in parallel
      const [stephanosResults, flywheelResults] = await Promise.all([
        stephanosAgent.analyze().then(results => ({
          opportunities: results || [],
          status: stephanosAgent.getStatus(),
          error: null,
        })).catch(err => ({
          opportunities: [],
          status: null,
          error: err.message,
        })),
        
        flywheelController.analyze().then(results => ({
          opportunities: results || [],
          status: flywheelController.getStatus(),
          error: null,
        })).catch(err => ({
          opportunities: [],
          status: null,
          error: err.message,
        })),
      ]);

      setAnalysisResults({
        stephanosAI: stephanosResults,
        flywheel: flywheelResults,
      });
      
      setLastRefresh(new Date());
    } catch (error) {
      console.error('Autonomous analysis failed:', error);
      setAnalysisResults(prev => ({
        ...prev,
        stephanosAI: { ...prev.stephanosAI, error: error.message },
        flywheel: { ...prev.flywheel, error: error.message },
      }));
    } finally {
      setIsAnalyzing(false);
    }
  };

  /**
   * Auto-refresh on interval
   */
  useEffect(() => {
    // Initial analysis
    runAnalysis();

    // Set up auto-refresh
    const interval = setInterval(() => {
      runAnalysis();
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(interval);
  }, []);

  /**
   * Calculate total opportunities
   */
  const totalOpportunities = useMemo(() => {
    return (analysisResults.stephanosAI.opportunities?.length || 0) + 
           (analysisResults.flywheel.opportunities?.length || 0);
  }, [analysisResults]);

  /**
   * Get all opportunities sorted by impact
   */
  const allOpportunities = useMemo(() => {
    const all = [
      ...(analysisResults.stephanosAI.opportunities || []),
      ...(analysisResults.flywheel.opportunities || []),
    ];
    
    // Sort by impact score (descending)
    return all.sort((a, b) => b.impactScore - a.impactScore);
  }, [analysisResults]);

  /**
   * Panel state from useAIStore
   */
  const { uiLayout, togglePanel } = useAIStore();
  const isOpen = uiLayout?.panels?.autonomousAgents ?? true; // Open by default for Phase 1

  return (
    <CollapsiblePanel
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span>🎯 Autonomous Improvement Opportunities</span>
          {totalOpportunities > 0 && (
            <span style={{
              backgroundColor: '#3b82f6',
              color: '#ffffff',
              padding: '2px 8px',
              borderRadius: '12px',
              fontSize: '12px',
              fontWeight: '600',
            }}>
              {totalOpportunities}
            </span>
          )}
        </div>
      }
      isOpen={isOpen}
      onToggle={() => togglePanel('autonomousAgents')}
    >
      {/* Phase 1 Banner */}
      <div style={{
        padding: '12px',
        backgroundColor: '#fef3c7',
        borderLeft: '4px solid #f59e0b',
        borderRadius: '6px',
        marginBottom: '16px',
      }}>
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: '8px',
          fontSize: '13px',
          fontWeight: '600',
          color: '#92400e',
        }}>
          ⚠️ Phase 1: Analysis-Only Mode
        </div>
        <p style={{ 
          fontSize: '12px', 
          color: '#78350f', 
          margin: '4px 0 0 0',
          lineHeight: '1.5',
        }}>
          Autonomous agents are actively analyzing the system and identifying improvement opportunities.
          All findings below are <strong>read-only</strong> — no execution or modification authority enabled yet.
        </p>
      </div>

      {/* Agent Status Indicators */}
      <AgentStatusIndicator 
        agentId="stephanos-ai-autonomous"
        status={analysisResults.stephanosAI.status}
        opportunities={analysisResults.stephanosAI.opportunities}
      />
      
      <AgentStatusIndicator 
        agentId="flywheel-autonomous"
        status={analysisResults.flywheel.status}
        opportunities={analysisResults.flywheel.opportunities}
      />

      {/* Manual Refresh Button */}
      <div style={{ marginBottom: '16px' }}>
        <button
          onClick={runAnalysis}
          disabled={isAnalyzing}
          style={{
            padding: '8px 16px',
            backgroundColor: isAnalyzing ? '#9ca3af' : '#3b82f6',
            color: '#ffffff',
            border: 'none',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: '500',
            cursor: isAnalyzing ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          {isAnalyzing ? (
            <>⏳ Analyzing...</>
          ) : (
            <>🔄 Refresh Analysis</>
          )}
        </button>

        {lastRefresh && (
          <span style={{ 
            fontSize: '12px', 
            color: '#6b7280', 
            marginLeft: '12px',
          }}>
            Last refresh: {lastRefresh.toLocaleTimeString()}
          </span>
        )}
      </div>

      {/* Opportunities by Agent */}
      <div style={{ marginBottom: '20px' }}>
        <h4 style={{ 
          fontSize: '14px', 
          fontWeight: '600', 
          color: '#374151',
          marginBottom: '12px',
        }}>
          🤖 Stephanos AI Agent Opportunities
        </h4>

        {analysisResults.stephanosAI.error ? (
          <div style={{
            padding: '12px',
            backgroundColor: '#fee2e2',
            borderLeft: '3px solid #ef4444',
            borderRadius: '4px',
            fontSize: '13px',
            color: '#991b1b',
          }}>
            <strong>Error:</strong> {analysisResults.stephanosAI.error}
          </div>
        ) : analysisResults.stephanosAI.opportunities.length > 0 ? (
          analysisResults.stephanosAI.opportunities.map((opp, i) => (
            <OpportunityCard key={i} opportunity={opp} />
          ))
        ) : (
          <div style={{
            padding: '16px',
            textAlign: 'center',
            color: '#6b7280',
            fontSize: '13px',
          }}>
            No opportunities identified by Stephanos AI agent.
          </div>
        )}
      </div>

      <div style={{ marginBottom: '20px' }}>
        <h4 style={{ 
          fontSize: '14px', 
          fontWeight: '600', 
          color: '#374151',
          marginBottom: '12px',
        }}>
          🔁 Flywheel Agent Opportunities
        </h4>

        {analysisResults.flywheel.error ? (
          <div style={{
            padding: '12px',
            backgroundColor: '#fee2e2',
            borderLeft: '3px solid #ef4444',
            borderRadius: '4px',
            fontSize: '13px',
            color: '#991b1b',
          }}>
            <strong>Error:</strong> {analysisResults.flywheel.error}
          </div>
        ) : analysisResults.flywheel.opportunities.length > 0 ? (
          analysisResults.flywheel.opportunities.map((opp, i) => (
            <OpportunityCard key={i} opportunity={opp} />
          ))
        ) : (
          <div style={{
            padding: '16px',
            textAlign: 'center',
            color: '#6b7280',
            fontSize: '13px',
          }}>
            No opportunities identified by Flywheel agent.
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{
        marginTop: '20px',
        padding: '12px',
        backgroundColor: '#f9fafb',
        borderRadius: '6px',
        border: '1px solid #e5e7eb',
      }}>
        <strong style={{ fontSize: '12px', color: '#374151' }}>Total Opportunities Identified:</strong>{' '}
        <span style={{ fontSize: '12px', color: '#4b5563' }}>
          {totalOpportunities} 
          {isAnalyzing && ' (updating...)'}
        </span>
        
        {totalOpportunities > 0 && (
          <p style={{ fontSize: '11px', color: '#6b7280', margin: '4px 0 0 0' }}>
            Note: These are Phase 1 simulation results. Real telemetry integration coming in Phase 2.
          </p>
        )}
      </div>

      {/* Global styles for animation */}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
      `}</style>
    </CollapsiblePanel>
  );
}
