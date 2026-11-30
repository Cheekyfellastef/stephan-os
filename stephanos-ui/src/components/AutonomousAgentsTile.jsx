/**
 * Autonomous Agents Tile
 *
 * Displays autonomous improvement opportunities from Stephanos AI and Flywheel agents.
 * Phase 1: Analysis-Only display (no execution authority)
 * Integrated into the main tile workspace alongside other tiles.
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
 * Impact Badge component
 */
function ImpactBadge({ impact }) {
  const badgeStyles = {
    high: { color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },     // Red
    medium: { color: '#d97706', bg: '#fffbeb', border: '#fde68a' },   // Amber
    low: { color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' },      // Green
  };

  const style = badgeStyles[impact] || badgeStyles.low;

  return (
    <span style={{
      backgroundColor: style.bg,
      color: style.color,
      border: `1px solid ${style.border}`,
      padding: '2px 8px',
      borderRadius: '4px',
      fontSize: '11px',
      fontWeight: '600',
      marginRight: '8px',
      textTransform: 'uppercase',
    }}>
      {impact} Impact
    </span>
  );
}

/**
 * Opportunity Badge component
 */
function TypeBadge({ type }) {
  const badgeStyles = {
    fix: { color: '#dc2626', bg: '#fef2f2' },     // Red
    optimization: { color: '#d97706', bg: '#fffbeb' }, // Amber
    enhancement: { color: '#2563eb', bg: '#eff6ff' },  // Blue
    capability: { color: '#059669', bg: '#ecfdf5' },   // Green
  };

  const style = badgeStyles[type] || badgeStyles.enhancement;

  return (
    <span style={{
      backgroundColor: style.bg,
      color: style.color,
      padding: '2px 6px',
      borderRadius: '3px',
      fontSize: '10px',
      fontWeight: '500',
      marginRight: '4px',
      textTransform: 'capitalize',
    }}>
      {type}
    </span>
  );
}

/**
 * Opportunity Card Component
 */
function OpportunityCard({ opportunity, index }) {
  const { sourceAgent, type, impact, title, description, category } = opportunity;

  return (
    <div style={{
      border: '1px solid #e5e7eb',
      borderRadius: '6px',
      padding: '12px',
      backgroundColor: '#ffffff',
      marginBottom: '8px',
      boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
          <ImpactBadge impact={impact} />
          <TypeBadge type={type} />
          <span style={{
            fontSize: '11px',
            color: '#6b7280',
            fontStyle: 'italic',
            marginLeft: '8px',
          }}>
            Demo · {sourceAgent}
          </span>
        </div>
      </div>

      <h4 style={{
        margin: '0 0 6px 0',
        fontSize: '14px',
        fontWeight: '600',
        color: '#1f2937',
      }}>
        {title}
      </h4>

      <p style={{
        margin: '0 0 6px 0',
        fontSize: '13px',
        lineHeight: '1.5',
        color: '#4b5563',
      }}>
        {description}
      </p>

      <div style={{
        fontSize: '11px',
        color: '#9ca3af',
      }}>
        Category: {category}
      </div>
    </div>
  );
}

/**
 * Empty State Component
 */
function NoOpportunitiesState() {
  return (
    <div style={{
      textAlign: 'center',
      padding: '32px 16px',
      color: '#6b7280',
    }}>
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginBottom: '12px', opacity: 0.5 }}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
      <p style={{ margin: '0', fontSize: '14px' }}>No improvement opportunities detected</p>
      <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#9ca3af' }}>Agents are actively monitoring system telemetry</p>
    </div>
  );
}

/**
 * Autonomous Agents Tile Component
 */
export default function AutonomousAgentsTile({ uiLayout, togglePanel } = {}) {
  const [opportunities, setOpportunities] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [sortImpact, setSortImpact] = useState('desc');

  // Initialize agents using factories (Phase 1: simulated data)
  const stephanosAgent = useMemo(() => createStephanosAIAutonomousAgent(), []);
  const flywheelController = useMemo(() => createFlywheelAutonomousController(), []);

  /**
   * Fetch opportunities from both agents
   */
  const fetchOpportunities = async () => {
    setRefreshing(true);

    try {
      // Get opportunities from both autonomous agents
      const [stephanosOpps, flywheelOpps] = await Promise.all([
        stephanosAgent.analyze(),
        flywheelController.analyze(),
      ]);
      const allOpportunities = [...stephanosOpps, ...flywheelOpps].map(opportunity => ({
        ...opportunity,
        sourceAgent: opportunity.agentId,
        detectedAt: opportunity.analysisTimestamp,
        impact: opportunity.impactScore >= 70 ? 'high' : opportunity.impactScore >= 40 ? 'medium' : 'low',
      }));

      const impactOrder = { high: 3, medium: 2, low: 1 };
      allOpportunities.sort((a, b) => {
        const impactDiff = impactOrder[b.impact] - impactOrder[a.impact];
        if (impactDiff !== 0) return sortImpact === 'desc' ? impactDiff : -impactDiff;
        // Secondary sort by timestamp (newer first)
        return new Date(b.detectedAt) - new Date(a.detectedAt);
      });

      setOpportunities(allOpportunities);
    } catch (error) {
      console.error('Error fetching autonomous opportunities:', error);
      // Set empty on error to avoid stale data
      setOpportunities([]);
    } finally {
      setRefreshing(false);
    }
  };

  // Initial fetch
  useEffect(() => {
    fetchOpportunities();
  }, []);

  // Auto-refresh interval
  useEffect(() => {
    const interval = setInterval(fetchOpportunities, REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [sortImpact]);

  // Sort opportunities by impact
  const handleSortToggle = () => {
    setSortImpact(prev => prev === 'desc' ? 'asc' : 'desc');
  };

  // Count opportunities by impact level
  const highImpactCount = opportunities.filter(o => o.impact === 'high').length;
  const mediumImpactCount = opportunities.filter(o => o.impact === 'medium').length;
  const lowImpactCount = opportunities.filter(o => o.impact === 'low').length;

  return (
    <div className="tile-card" aria-label="Autonomous Agents Tile">
      {/* Header */}
      <div style={{
        borderBottom: '2px solid #e5e7eb',
        paddingBottom: '12px',
        marginBottom: '16px'
      }}>
        <h3 style={{ margin: '0 0 4px 0', fontSize: '18px', fontWeight: '700', color: '#1f2937' }}>
          🤖 Autonomous Agents
        </h3>
        <p style={{ margin: 0, fontSize: '13px', color: '#6b7280' }}>
          AI-powered improvement opportunities from Stephanos AI & Flywheel agents
        </p>

        {/* Phase 1 Warning Banner */}
        {PHASE_1_ANALYSIS_ONLY && (
          <div style={{
            marginTop: '10px',
            padding: '8px 12px',
            backgroundColor: '#fef3c7',
            border: '1px solid #f59e0b',
            borderRadius: '4px',
            fontSize: '12px',
            color: '#92400e',
            display: 'flex',
            alignItems: 'center',
          }}>
            <span style={{ marginRight: '6px', fontSize: '14px' }}>⚠️</span>
            <strong>Demo data</strong> — These examples use simulated telemetry. Agents have no execution authority.
          </div>
        )}

        {/* Stats Bar */}
        <div style={{
          display: 'flex',
          gap: '12px',
          marginTop: '10px',
          flexWrap: 'wrap',
        }}>
          {highImpactCount > 0 && (
            <span style={{
              fontSize: '12px',
              color: '#dc2626',
              fontWeight: '600',
              backgroundColor: '#fef2f2',
              padding: '2px 8px',
              borderRadius: '3px',
            }}>
              {highImpactCount} High Impact
            </span>
          )}
          {mediumImpactCount > 0 && (
            <span style={{
              fontSize: '12px',
              color: '#d97706',
              fontWeight: '600',
              backgroundColor: '#fffbeb',
              padding: '2px 8px',
              borderRadius: '3px',
            }}>
              {mediumImpactCount} Medium Impact
            </span>
          )}
          {lowImpactCount > 0 && (
            <span style={{
              fontSize: '12px',
              color: '#059669',
              fontWeight: '600',
              backgroundColor: '#ecfdf5',
              padding: '2px 8px',
              borderRadius: '3px',
            }}>
              {lowImpactCount} Low Impact
            </span>
          )}
        </div>
      </div>

      {/* Control Bar */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '12px',
        flexWrap: 'wrap',
        gap: '8px'
      }}>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: '#6b7280' }}>
            {opportunities.length} opportunity{opportunities.length !== 1 ? 's' : ''} found
          </span>

          {/* Sort Toggle */}
          <button
            type="button"
            onClick={handleSortToggle}
            style={{
              marginLeft: '8px',
              padding: '4px 8px',
              fontSize: '12px',
              backgroundColor: '#f3f4f6',
              border: '1px solid #d1d5db',
              borderRadius: '4px',
              cursor: 'pointer',
            }}
          >
            Sort: {sortImpact === 'desc' ? 'High→Low' : 'Low→High'}
          </button>
        </div>

        {/* Manual Refresh */}
        <button
          type="button"
          onClick={fetchOpportunities}
          disabled={refreshing}
          style={{
            padding: '6px 12px',
            fontSize: '12px',
            backgroundColor: refreshing ? '#9ca3af' : '#3b82f6',
            color: '#ffffff',
            border: 'none',
            borderRadius: '4px',
            cursor: refreshing ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <span style={{ fontSize: '10px' }}>
            {refreshing ? '⟳' : '↻'}
          </span>
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Opportunities List */}
      <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
        {opportunities.length > 0 ? (
          opportunities.map((opportunity, index) => (
            <OpportunityCard
              key={`${opportunity.sourceAgent}-${opportunity.id}-${index}`}
              opportunity={opportunity}
              index={index}
            />
          ))
        ) : (
          <NoOpportunitiesState />
        )}
      </div>

      {/* Footer Info */}
      <div style={{
        marginTop: '12px',
        paddingTop: '10px',
        borderTop: '1px solid #e5e7eb',
        fontSize: '11px',
        color: '#9ca3af',
      }}>
        Next refresh in {Math.floor((REFRESH_INTERVAL_MS - (Date.now() % REFRESH_INTERVAL_MS)) / 1000)}s •
        Phase 1 deliverables per <code style={{ backgroundColor: '#f3f4f6', padding: '0 3px' }}>docs/architecture/autonomous-improvement-elevation-v1.md</code>
      </div>
    </div>
  );
}
