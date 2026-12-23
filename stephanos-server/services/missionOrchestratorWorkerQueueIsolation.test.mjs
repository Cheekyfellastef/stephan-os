// The protected publisher's node-changed profile runs .test.mjs entries.
// Keep the actual service tests in the same authorization-free CI process.
import './missionOrchestratorWorkerService.test.js';
import './missionOrchestratorWorkerConsumer.test.js';
import './elasticGoalMissionAdmissionService.test.js';
import '../../shared/agents/missionWorkerGrantCompositionV1.test.mjs';
import '../../scripts/mission-orchestrator-worker-capacity-grant-replay.test.mjs';
