import { render, screen, within } from '@testing-library/react';
import AgentsWorkspaceCanvas from './AgentsWorkspaceCanvas';
import { deriveAgentsWorkspaceView } from '../../../shared/runtime/upliftWorkspaceProjectionV1.mjs';

describe('AgentsWorkspaceCanvas Deluxe Upgrade', () => {
  const baseView = {
    agents: [
      {
        agentId: 'openclaw-standalone',
        displayName: 'OpenClaw Standalone',
        role: 'Builder',
        state: 'active',
        sharedWorkspaceTruth: 'CURRENT',
        acting: true,
        latestMissionId: 'agents-observatory-deluxe-20261217-01',
        proofCount: 12,
        capabilityGapCount: 2,
        operatorInterventionCount: 3,
        proofs: [
          { type: 'read', status: 'CURRENT', summary: 'Read AGENTS.md' },
          { type: 'exec', status: 'CURRENT', summary: 'Exec git checkout' },
        ],
        dimensions: [
          { id: 'reasoning-quality', status: 'CURRENT' },
          { id: 'execution-reliability', status: 'STALE' },
        ],
      },
      {
        agentId: 'codex-builder',
        displayName: 'Codex Builder',
        role: 'Builder',
        state: 'idle',
        sharedWorkspaceTruth: 'STALE',
        acting: false,
        latestMissionId: 'stephanos-2961-runtime-fix',
        proofCount: 8,
        capabilityGapCount: 5,
        blockers: ['API rate limit exceeded', 'Missing credential'],
      },
    ],
    stats: {
      runtimeVisibleAgents: 2,
      actingAgents: 1,
      totalGoals: 4,
      activeBlockers: 2,
      totalProofs: 20,
    },
    sourceTruth: 'CURRENT',
    conveyor: {
      stage: { totalGoals: 4 },
      progress: {
        intake: { count: 1, items: [{ id: '3456', title: 'Test goal' }] },
        building: { count: 2, items: [{ id: '1234', title: 'Deluxe upgrade' }] },
      },
    },
    blockers: [
      { severity: 'high', title: 'API throttling', impact: 'Slower execution' },
      { severity: 'medium', title: 'Missing review', impact: 'Blocked merge' },
    ],
    proofs: Array(15).fill({ type: 'test', status: 'CURRENT', summary: 'Test proof' }),
    executiveSummary: 'Mission progressing with 2 active agents and 4 goals in pipeline.',
    exactNextAction: 'Await independent review for PR submission',
  };

  describe('Executive Overview', () => {
    it('renders executive stats correctly', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText('Runtime-visible agents')).toBeInTheDocument();
      expect(screen.getByText('Reported acting: 1')).toBeInTheDocument();
      expect(screen.getByText('2')).toBeInTheDocument();
      expect(screen.getByText('Goals in Pipeline')).toBeInTheDocument();
      expect(screen.getByText('4')).toBeInTheDocument();
    });

    it('displays executive summary when provided', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText('MISSION STATUS')).toBeInTheDocument();
      expect(screen.getByText(/Mission progressing/)).toBeInTheDocument();
    });
  });

  describe('Agent Constellation', () => {
    it('renders animated constellation nodes for agents', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText('OpenClaw Standalone')).toBeInTheDocument();
      expect(screen.getByText('Codex Builder')).toBeInTheDocument();
    });

    it('highlights acting agent with pulse animation', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      const actingCard = screen.getByRole('button', {
        name: /OpenClaw Standalone/i
      });
      expect(actingCard).toHaveClass('acting');
    });
  });

  describe('Agent Cards', () => {
    it('renders agent cards with mission info', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText(/agents-observatory-deluxe-20261217-01/)).toBeInTheDocument();
    });

    it('displays blockers when present', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText(/API rate limit exceeded/)).toBeInTheDocument();
    });

    it('renders proof chips for agent proofs', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText(/Read AGENTS.md/)).toBeInTheDocument();
    });
  });

  describe('Conveyor Goal Stage', () => {
    it('renders conveyor with goal stages', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText('GOAL CONVEYOR')).toBeInTheDocument();
      expect(screen.getByText('Intake')).toBeInTheDocument();
      expect(screen.getByText('Building')).toBeInTheDocument();
    });

    it('displays goal count per stage', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      // Should show counts in conveyor stages
      const conveyors = screen.getAllByTestId('conveyor-goals');
      expect(conveyors.length).toBeGreaterThan(0);
    });
  });

  describe('Blocker Impact Radar', () => {
    it('renders blocker radar when blockers exist', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText('BLOCKER RADAR')).toBeInTheDocument();
      expect(screen.getByText(/API throttling/)).toBeInTheDocument();
    });

    it('groups blockers by severity', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(screen.getByText('High')).toBeInTheDocument();
      expect(screen.getByText('Medium')).toBeInTheDocument();
    });

    it('does not render radar when no blockers', () => {
      const viewWithoutBlockers = { ...baseView, blockers: [] };
      render(<AgentsWorkspaceCanvas view={viewWithoutBlockers} />);

      expect(screen.queryByText('BLOCKER RADAR')).not.toBeInTheDocument();
    });
  });

  describe('Proof Ladder', () => {
    it('does not promote stage status from many source-only references', () => {
      const proofs = Array.from({ length: 40 }, () => ({ type: 'source', status: 'CURRENT' }));
      render(<AgentsWorkspaceCanvas view={{ ...baseView, proofs }} />);
      expect(screen.getByText('40 proof references')).toBeInTheDocument();
      expect(screen.getByText('Live verified')).toBeInTheDocument();
      expect(screen.getAllByText('UNPROVEN')).toHaveLength(5);
      expect(screen.getByTestId('proof-ladder').querySelector('.completed')).toBeNull();
    });
  });

  describe('Canonical evidence timeline', () => {
    it('renders the projected event shape used by AgentsTile and preserves the selected-agent evidence', () => {
      const view = deriveAgentsWorkspaceView({
        payload: {
          schemaVersion: 'stephanos.shared-workspace-dashboard-feed.v1',
          state: 'stale',
          records: { eventRecords: [{
            participantId: 'timeline-agent', missionId: 'earlier-mission',
            timestampUtc: '2026-12-21T10:00:00Z', truth: 'STALE',
            summary: 'Historical review record received',
          }] },
        },
        finalAgentView: { visibleAgents: [{ agentId: 'timeline-agent', displayName: 'Test agent', acting: false }] },
      });
      render(<AgentsWorkspaceCanvas view={view} selectedAgentId="timeline-agent" />);
      const timeline = within(screen.getByTestId('event-timeline'));
      expect(timeline.getByText('EVENT')).toBeInTheDocument();
      expect(timeline.getByText('Historical review record received')).toBeInTheDocument();
      expect(timeline.getByText('2026-12-21T10:00:00Z')).toBeInTheDocument();
      expect(timeline.getByText(/timeline-agent · earlier-mission · STALE · 0 proof references/)).toBeInTheDocument();
      expect(within(screen.getByTestId('agents-evidence-timeline')).getByText('Historical review record received')).toBeInTheDocument();
    });

    it('reports missing evidence without implying zero work', () => {
      const view = deriveAgentsWorkspaceView({ payload: {}, finalAgentView: {} });
      render(<AgentsWorkspaceCanvas view={view} />);
      const timeline = within(screen.getByTestId('event-timeline'));
      expect(timeline.getByText('Timeline unavailable')).toBeInTheDocument();
      expect(timeline.getByText(/does not establish that no work happened/)).toBeInTheDocument();
    });
  });

  describe('Selected Agent Detail Panel', () => {
    it('renders detail panel for selected agent', () => {
      render(<AgentsWorkspaceCanvas view={baseView} selectedAgentId="openclaw-standalone" />);

      expect(screen.getByText('AGENT DETAILED INTELLIGENCE')).toBeInTheDocument();
      expect(screen.getByText(/OpenClaw Standalone/)).toBeInTheDocument();
    });

    it('displays capability vector analysis', () => {
      render(<AgentsWorkspaceCanvas view={baseView} selectedAgentId="openclaw-standalone" />);

      expect(screen.getByText('Capability Vector Analysis')).toBeInTheDocument();
      expect(screen.getByText('Reason')).toBeInTheDocument();
    });

    it('does not render when no agent selected', () => {
      const viewWithoutSelection = { ...baseView, agents: [] };
      render(<AgentsWorkspaceCanvas view={viewWithoutSelection} />);

      expect(screen.queryByText('AGENT DETAILED INTELLIGENCE')).not.toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('uses semantic HTML elements', () => {
      const { container } = render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(container.querySelector('section[role="region"]') || container.querySelector('section')).toBeInTheDocument();
      expect(container.querySelectorAll('article').length).toBeGreaterThan(0);
    });

    it('agent cards are keyboard accessible', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      const cards = screen.getAllByRole('button');
      expect(cards.length).toBeGreaterThan(0);
      cards.forEach(card => {
        expect(card).toHaveProperty('tabIndex');
      });
    });

    it('uses aria-selected for constellation nodes', () => {
      render(<AgentsWorkspaceCanvas view={baseView} selectedAgentId="openclaw-standalone" />);

      const selectedNode = screen.getByTestId('agents-uplift-workspace-deluxe').querySelector('[aria-selected="true"]');
      expect(selectedNode).toBeInTheDocument();
    });
  });

  describe('Layout and Responsive Behavior', () => {
    it('renders without fabricated edges or undefined values', () => {
      const emptyView = {};

      expect(() => render(<AgentsWorkspaceCanvas view={emptyView} />)).not.toThrow();

      // Should handle empty state gracefully
      const container = screen.getByTestId('agents-uplift-workspace-deluxe');
      expect(container).toBeInTheDocument();
    });

    it('handles missing optional sections gracefully', () => {
      const minimalView = {
        agents: [{ agentId: 'test', displayName: 'Test' }],
      };

      render(<AgentsWorkspaceCanvas view={minimalView} />);

      // Basic structure should render
      expect(screen.getByText('Test')).toBeInTheDocument();
    });

    it('does not crash with null or undefined props', () => {
      expect(() => render(<AgentsWorkspaceCanvas />)).not.toThrow();
      expect(() => render(<AgentsWorkspaceCanvas view={null} />)).not.toThrow();
    });
  });

  describe('Animation and Styling', () => {
    it('applies deluxe theme classes', () => {
      const { container } = render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(container.querySelector('.uplift-workspace--deluxe')).toBeInTheDocument();
      expect(container.querySelector('.executive-overview')).toBeInTheDocument();
    });

    it('applies truth-based styling classes', () => {
      render(<AgentsWorkspaceCanvas view={baseView} />);

      // Agents with CURRENT status should have 'current' class
      const currentCard = screen.getByText('OpenClaw Standalone').closest('.agent-deluxe-card');
      expect(currentCard).toHaveClass('current');
    });

    it('renders constellation background for visual effects', () => {
      const { container } = render(<AgentsWorkspaceCanvas view={baseView} />);

      expect(container.querySelector('.agent-constellation-bg')).toBeInTheDocument();
    });
  });
});
