import { types } from 'node:util';

export const SHARED_WORKSPACE_QA_ANSWER_DIAGNOSTIC_SCHEMA_VERSION = 'stephanos.shared-workspace-qa-answer-diagnostic.v1';

const MAX_CLASSIFICATION_LENGTH = 96;
const MAX_ERROR_COUNT = 8;
const MAX_ERROR_SCAN = 128;
const MAX_ERROR_INPUT_LENGTH = 24_000;
const MAX_ERROR_LENGTH = 240;
// Closed current rejection vocabulary emitted by the QA producer and relay.
const REJECTION_CLASSIFICATIONS = new Set([
  'QUESTION_RECORD_REJECTED',
  'QUESTION_TARGET_NOT_STEPHANOS',
  'AI_RESPONSE_REJECTED_AS_NON_DATA',
  'AI_RESPONSE_UNSAFE_FOR_SHARED_WORKSPACE',
  'ANSWER_RECORD_BUILD_FAILED',
  'RICH_RESPONSE_BUILD_FAILED',
  'WORKSPACE_QA_COGNITION_REJECTED_UNCLASSIFIED',
  'WORKSPACE_QA_COGNITION_ANSWER_RECORD_MISSING',
  'WORKSPACE_QA_COGNITION_ANSWER_LINEAGE_REJECTED',
]);
const HIDDEN_FORMAT = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u;
const UNSAFE_DIAGNOSTIC_TEXT = /(?:BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY|xox[baprs]-|gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{20,}|(?:password|credential|api[_-]?key|private[_-]?key|authorization|proxy[_-]?authorization|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|cookie|session[_-]?token|token)\s*(?:[:=]|%3[ad])|\bbearer\s+\S+|[a-z]:\\|\\\\|\/(?:users|home|workspace|tmp)\/)/i;

function plainRecord(value) {
  if (!value || typeof value !== 'object' || types.isProxy(value) || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function ownData(value, key) {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
}

function safeClassification(value) {
  if (typeof value !== 'string' || value.length > MAX_CLASSIFICATION_LENGTH
    || HIDDEN_FORMAT.test(value) || UNSAFE_DIAGNOSTIC_TEXT.test(value)) return '';
  const normalized = value.trim().toUpperCase();
  if (!REJECTION_CLASSIFICATIONS.has(normalized)) return '';
  return normalized;
}

function safeError(value) {
  if (typeof value !== 'string' || value.length > MAX_ERROR_INPUT_LENGTH
    || HIDDEN_FORMAT.test(value) || UNSAFE_DIAGNOSTIC_TEXT.test(value)) return '';
  const normalized = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized || UNSAFE_DIAGNOSTIC_TEXT.test(normalized)) return '';
  return normalized.length > MAX_ERROR_LENGTH ? `${normalized.slice(0, MAX_ERROR_LENGTH - 3)}...` : normalized;
}

export function buildSharedWorkspaceQaAnswerDiagnosticV1(answered = {}) {
  if (!plainRecord(answered)) return null;
  const classification = safeClassification(ownData(answered, 'classification'));
  const errors = [];
  const candidates = ownData(answered, 'errors');
  if (candidates && typeof candidates === 'object' && !types.isProxy(candidates)
    && Array.isArray(candidates) && Object.getPrototypeOf(candidates) === Array.prototype) {
    const length = Object.getOwnPropertyDescriptor(candidates, 'length')?.value;
    if (Number.isSafeInteger(length) && length >= 0) {
      // A producer array is bounded to 128 entries. Do not iterate arbitrary
      // caller arrays or invoke indexed accessors/custom iterators.
      for (let index = 0; index < Math.min(length, MAX_ERROR_SCAN); index += 1) {
        const sanitized = safeError(ownData(candidates, String(index)));
        if (sanitized && !errors.includes(sanitized)) errors.push(sanitized);
        if (errors.length >= MAX_ERROR_COUNT) break;
      }
    }
  }
  if (!classification && errors.length === 0) return null;
  return Object.freeze({
    schemaVersion: SHARED_WORKSPACE_QA_ANSWER_DIAGNOSTIC_SCHEMA_VERSION,
    classification: classification || 'WORKSPACE_QA_COGNITION_REJECTED_UNCLASSIFIED',
    errors: Object.freeze(errors),
  });
}