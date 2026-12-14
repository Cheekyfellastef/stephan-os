import { buildAutoReplyPayload } from '../openclawAutoReplyIntegrationV1.mjs';

export const source = Object.freeze({
  goalId:'#1506', key:'agent:fixture:source', id:'native-a', participant:'openclaw',
  requestId:'request-a', runId:'run-a', messageId:'final-a', correlationId:'corr-a',
});
export function destination(overrides = {}) {
  return { type:'external', providerId:'fixture', recipientId:'recipient-a',
    conversationRef:'thread-a', label:'Display label', ...overrides };
}
export function input(workspaceRoot, overrides = {}) {
  return { source:{...source}, destination:destination(), workspaceRoot,
    payload:buildAutoReplyPayload({correlationId:source.correlationId, subject:'Completed', body:'Fixture result'}),
    ...overrides };
}
export function transport(args, status = 'queued') {
  return { authenticated:true, effectId:args.effectId, ...args.identity,
    bindingId:args.binding.bindingId, proofDigest:'2'.repeat(64),
    status, accepted:true, messageId:'provider-message-a' };
}
export function acknowledgement(args) {
  return { authenticated:true, effectId:args.effectId, ...args.identity,
    bindingId:args.binding.bindingId, proofDigest:'3'.repeat(64), status:'acknowledged',
    acknowledgementId:'recipient-ack-a', messageId:'provider-message-a' };
}
export function adapter(options = {}) {
  const state = options.state || { sends:0, delivered:new Set() };
  const port = {
    async qualify({identity}) {
      return { status:'BOUND', authenticated:true, sourceDigest:identity.sourceDigest,
        recipientDigest:identity.recipientDigest, payloadDigest:identity.payloadDigest,
        bindingId:'enrol-a', ownerId:'openclaw', proofDigest:'1'.repeat(64),
        expiresAtMs:Date.now()+60000, ...options.qualification };
    },
    async isCurrent() { return true; },
    async send(args) {
      state.sends++;
      if (options.send) return options.send(args,state);
      state.delivered.add(args.effectId);
      return transport(args);
    },
    async readAcknowledgement(args) {
      if (options.readAcknowledgement) return options.readAcknowledgement(args,state);
      return options.acknowledge && state.delivered.has(args.effectId)
        ? acknowledgement(args) : {status:'unknown'};
    },
  };
  return { port:{...port,...options.port}, state };
}

