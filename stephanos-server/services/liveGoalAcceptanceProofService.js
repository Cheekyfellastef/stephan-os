import { createHash } from 'node:crypto';
import { reconcileGoalAcceptance } from '../../shared/agents/goalAcceptanceReconciliationV1.mjs';

const commits = { 1646: '6d18962a3c7b8bfc2131af256b4e6c5c7b94bddf', 1717: '7e2fe1b4ac7755e98af72e7feeaeaef58de4f53d', 1723: '89a7c28058ee1f9534cf083e937ade9257799732' };
const questions = ['SOURCE_STACK','NEXT_EXPERIMENT','EVIDENCE_PLANE','AUTHORING_VS_RUNTIME','VORPX_BASELINE','SKYRIM_PARITY','LICENCE_BOUNDARIES','SPATIAL_BRIDGE_BLOCKERS','NEXT_BOUNDED_GOAL','KNOWN_UNKNOWNS'];

function correlatedVrQuestionResponse(questionClass, response, seenQuestions, seenAnswers) {
  if (response?.ok !== true || response.readOnly !== true
    || response.participantId !== 'stephanos-vr-research'
    || response.reason !== 'VR_RESEARCH_CANONICAL_ANSWER'
    || typeof response.projectionId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,80}$/.test(response.projectionId)) return false;
  const answer = response.answer;
  const prefix = 'vr-route-' + questionClass.toLowerCase() + '-';
  if (answer?.schemaVersion !== 'stephanos.vr-research-participant-qa.v1'
    || answer.responderParticipantId !== 'stephanos-vr-research'
    || typeof answer.questionId !== 'string' || !answer.questionId.startsWith(prefix)
    || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(answer.questionId.slice(prefix.length))
    || seenQuestions.has(answer.questionId) || seenAnswers.has(answer.answerId)) return false;
  const verdict = answer.answerVerdict;
  if (!['ANSWERED_GROUNDED', 'GAP_KNOWLEDGE', 'GAP_FRESHNESS'].includes(verdict)) return false;
  const expectedAnswerId = 'vr-answer-' + createHash('sha256').update(JSON.stringify({
    questionId: answer.questionId, verdict, projectionId: response.projectionId,
  })).digest('hex').slice(0, 20);
  if (answer.answerId !== expectedAnswerId) return false;
  if (verdict === 'ANSWERED_GROUNDED') {
    if (response.gapObservation !== null || answer.cannotAnswerReason !== null) return false;
  } else {
    const gap = response.gapObservation;
    if (typeof answer.cannotAnswerReason !== 'string' || !answer.cannotAnswerReason.trim()) return false;
    const reason = answer.cannotAnswerReason.trim();
    const expectedGapId = 'vr-qgap-' + createHash('sha256').update(JSON.stringify({
      questionClass, verdict, subjectRef: '', reason,
    })).digest('hex').slice(0, 20);
    if (gap?.questionId !== answer.questionId || gap.participantId !== 'stephanos-vr-research'
      || gap.gapClass !== verdict || gap.status !== 'OBSERVED_NEEDS_DEDUPLICATION'
      || gap.repairGoalRef !== null || gap.summary !== reason || gap.gapId !== expectedGapId) return false;
  }
  seenQuestions.add(answer.questionId);
  seenAnswers.add(answer.answerId);
  return true;
}

export async function readVrResearchRouteHttp200(response) {
  return response?.status === 200 && response.redirected === false ? await response.json() : null;
}

export async function collectGoalAcceptanceProof({ goalNumber, mission, sourceHead, verifyMerge, checkVrLink, checkBrowserFallback, checkVrLabConsumer, askVrResearch, nowUtc = new Date().toISOString() } = {}) {
  const proofs = [];
  const add = (requirement) => proofs.push({ requirement, receiptId: 'verified-' + requirement.toLowerCase().replaceAll('_','-') + '-' + sourceHead.slice(0,12), sourceHead, observedAtUtc: nowUtc, verified: true, authority: 'CANONICAL_INDEPENDENT_VERIFIER', sourceMutationAllowed: false, mergeAuthority: false });
  if (!commits[goalNumber] || !/^[0-9a-f]{40}$/.test(String(sourceHead)) || typeof verifyMerge !== 'function') return { proofs, reconciliation: reconcileGoalAcceptance({ goalNumber, mission, sourceHead }) };
  if (await verifyMerge(commits[goalNumber], sourceHead) === true) add('SOURCE_MERGED');
  if (goalNumber === 1717 && typeof checkVrLink === 'function' && await checkVrLink() === true) add('LOCAL_ROUTE_HTTP_200');
  if (goalNumber === 1717 && typeof checkBrowserFallback === 'function' && await checkBrowserFallback() === true) add('DESKTOP_FALLBACK_BROWSER_PROVEN');
  if (goalNumber === 1723 && typeof askVrResearch === 'function') {
    let reachable = 0, valid = 0;
    const seenQuestions = new Set(), seenAnswers = new Set();
    for (const q of questions) {
      try {
        const response = await askVrResearch(q);
        if (response?.ok === true && response.participantId === 'stephanos-vr-research' && response.answer) {
          reachable++;
          if (correlatedVrQuestionResponse(q, response, seenQuestions, seenAnswers)) valid++;
        }
      } catch {}
    }
    if (reachable > 0) add('QA_ROUTE_HTTP_200');
    if (valid === questions.length) add('TEN_QUESTION_ROUTE_PROVEN');
  }
  if (goalNumber === 1723 && typeof checkVrLabConsumer === 'function' && await checkVrLabConsumer() === true) add('VR_LAB_CONSUMER_PROVEN');
  return { proofs, reconciliation: reconcileGoalAcceptance({ goalNumber, mission, sourceHead, proofs }) };
}
