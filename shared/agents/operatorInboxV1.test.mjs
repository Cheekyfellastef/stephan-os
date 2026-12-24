/**
 * Operator Inbox V1 Tests — G7 Goal Verification
 *
 * Verifies read-only workspace attention items functionality.
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  OPERATOR_INBOX_SCHEMA,
  OPERATOR_INBOX_VERSION,
  OperatorInboxItem,
  projectOperatorInbox,
  createInboxItem,
  acknowledgeInboxItem,
  filterInboxItems,
  sortInboxItems,
  exportInboxState,
  importInboxState,
} from './operatorInboxV1.mjs';

describe('Operator Inbox V1', () => {
  describe('Schema constants', () => {
    it('exports correct schema version', () => {
      assert.equal(OPERATOR_INBOX_SCHEMA, 'stephanos.operator-inbox.v1');
      assert.equal(OPERATOR_INBOX_VERSION, '1.0.0');
    });
  });

  describe('OperatorInboxItem class', () => {
    it('creates item with all required fields', () => {
      const item = new OperatorInboxItem({
        id: 'test-123',
        type: 'attention',
        title: 'Test attention item',
        priority: 'high',
        source: 'test',
        createdAt: '2026-11-29T00:00:00Z',
      });

      assert.equal(item.id, 'test-123');
      assert.equal(item.type, 'attention');
      assert.equal(item.title, 'Test attention item');
      assert.equal(item.priority, 'high');
      assert.equal(item.source, 'test');
      assert.equal(item.createdAt, '2026-11-29T00:00:00Z');
      assert.ok(!item.isAcknowledged);
    });

    it('sets createdAt to current time if not provided', () => {
      const item = new OperatorInboxItem({
        id: 'test-now',
        type: 'review',
        title: 'Review item',
        priority: 'medium',
        source: 'manual',
      });

      const now = new Date();
      const createdAt = new Date(item.createdAt);

      assert.ok(createdAt <= now);
      assert.ok(createdAt >= new Date(now.getTime() - 1000));
    });

    it('toObject returns plain object', () => {
      const item = new OperatorInboxItem({
        id: 'test-object',
        type: 'approval',
        title: 'Approval needed',
        priority: 'critical',
        source: 'system',
      });

      const obj = item.toObject();

      assert.equal(typeof obj, 'object');
      assert.notEqual(item, obj);
      assert.equal(obj.id, 'test-object');
    });

    it('isAcknowledged returns true when acknowledgedAt is set', () => {
      const item = new OperatorInboxItem({
        id: 'test-acknowledged',
        type: 'diagnostic',
        title: 'Diagnostic item',
        priority: 'low',
        source: 'system',
        acknowledgedAt: '2026-11-29T12:00:00Z',
      });

      assert.ok(item.isAcknowledged);
    });
  });

  describe('projectOperatorInbox', () => {
    it('returns error for invalid input', () => {
      const result = projectOperatorInbox('not-an-array');

      assert.equal(result.ok, false);
      assert.equal(result.error, 'INVALID_INPUT');
    });

    it('filters out invalid items', () => {
      const items = [
        { type: 'attention', title: 'Valid item 1' },
        { type: 'invalid-type', title: 'Invalid type' },
        { title: 'Missing type' },
        { type: 'review', title: 'Valid item 2' },
        null,
        {},
      ];

      const result = projectOperatorInbox(items);

      assert.ok(result.ok);
      assert.equal(result.items.length, 2);
      assert.equal(result.counts.total, 2);
    });

    it('calculates correct counts', () => {
      const items = [
        new OperatorInboxItem({ id: '1', type: 'attention', title: 'Unacknowledged', priority: 'high' }),
        new OperatorInboxItem({ id: '2', type: 'review', title: 'Acknowledged', priority: 'medium', acknowledgedAt: '2026-11-29T10:00:00Z' }),
        new OperatorInboxItem({ id: '3', type: 'approval', title: 'Unacknowledged 2', priority: 'critical' }),
      ];

      const result = projectOperatorInbox(items);

      assert.ok(result.ok);
      assert.equal(result.counts.total, 3);
      assert.equal(result.counts.acknowledged, 1);
      assert.equal(result.counts.unacknowledged, 2);
    });

    it('returns frozen object', () => {
      const result = projectOperatorInbox([]);

      assert.ok(Object.isFrozen(result));
    });
  });

  describe('createInboxItem', () => {
    it('generates unique id with timestamp', () => {
      const item1 = createInboxItem({ type: 'attention', title: 'Item 1' });
      const item2 = createInboxItem({ type: 'review', title: 'Item 2' });

      assert.ok(item1.id.includes('attention'));
      assert.ok(item2.id.includes('review'));
      assert.notEqual(item1.id, item2.id);
    });

    it('uses default priority of medium', () => {
      const item = createInboxItem({ type: 'diagnostic', title: 'Diagnostic' });

      assert.equal(item.priority, 'medium');
    });

    it('uses default source of manual', () => {
      const item = createInboxItem({ type: 'attention', title: 'Attention' });

      assert.equal(item.source, 'manual');
    });

    it('allows custom priority and source', () => {
      const item = createInboxItem({
        type: 'approval',
        title: 'Approval',
        priority: 'critical',
        source: 'system'
      });

      assert.equal(item.priority, 'critical');
      assert.equal(item.source, 'system');
    });
  });

  describe('acknowledgeInboxItem', () => {
    it('returns error for invalid item', () => {
      const result = acknowledgeInboxItem({ not: 'an-item' });

      assert.equal(result.ok, false);
      assert.equal(result.error, 'INVALID_ITEM');
    });

    it('sets acknowledgedAt timestamp', () => {
      const item = new OperatorInboxItem({
        id: 'test-ack',
        type: 'attention',
        title: 'To acknowledge',
        priority: 'high',
      });

      const result = acknowledgeInboxItem(item);

      assert.ok(result.ok);
      assert.ok(result.item.acknowledgedAt);
      assert.ok(new Date(result.item.acknowledgedAt) <= new Date());
    });

    it('preserves all other fields', () => {
      const item = new OperatorInboxItem({
        id: 'preserve-test',
        type: 'review',
        title: 'Review title',
        priority: 'critical',
        source: 'test-source',
        metadata: { key: 'value' },
      });

      const result = acknowledgeInboxItem(item);

      assert.equal(result.item.id, item.id);
      assert.equal(result.item.type, item.type);
      assert.equal(result.item.title, item.title);
      assert.equal(result.item.priority, item.priority);
      assert.equal(result.item.source, item.source);
      assert.deepEqual(result.item.metadata, item.metadata);
    });
  });

  describe('filterInboxItems', () => {
    it('filters by type correctly', () => {
      const items = [
        createInboxItem({ type: 'attention', title: 'Attention 1' }),
        createInboxItem({ type: 'review', title: 'Review 1' }),
        createInboxItem({ type: 'attention', title: 'Attention 2' }),
        createInboxItem({ type: 'approval', title: 'Approval 1' }),
      ];

      const result = filterInboxItems(items, 'attention');

      assert.ok(result.ok);
      assert.equal(result.items.length, 2);
      assert.equal(result.counts.total, 2);
      // Verify all items are type 'attention'
      const nonAttention = result.items.filter(item => item.type !== 'attention');
      assert.equal(nonAttention.length, 0);
    });

    it('returns empty array for non-existent type', () => {
      const items = [
        createInboxItem({ type: 'attention', title: 'Attention' }),
      ];

      const result = filterInboxItems(items, 'nonexistent');

      assert.ok(result.ok);
      assert.equal(result.items.length, 0);
      assert.equal(result.counts.total, 0);
    });
  });

  describe('sortInboxItems', () => {
    it('sorts by priority (critical first)', () => {
      const items = [
        createInboxItem({ type: 'attention', title: 'Low priority', priority: 'low' }),
        createInboxItem({ type: 'review', title: 'Critical priority', priority: 'critical' }),
        createInboxItem({ type: 'approval', title: 'High priority', priority: 'high' }),
        createInboxItem({ type: 'diagnostic', title: 'Medium priority', priority: 'medium' }),
      ];

      const result = sortInboxItems(items);

      assert.ok(result.ok);
      assert.equal(result.items[0].title, 'Critical priority');
      assert.equal(result.items[1].title, 'High priority');
      assert.equal(result.items[2].title, 'Medium priority');
      assert.equal(result.items[3].title, 'Low priority');
    });

    it('puts unacknowledged items before acknowledged items at same priority', () => {
      const items = [
        new OperatorInboxItem({
          id: 'acked-medium',
          type: 'review',
          title: 'Acked medium',
          priority: 'medium',
          createdAt: '2026-11-29T09:00:00Z',
          acknowledgedAt: '2026-11-29T10:00:00Z',
        }),
        new OperatorInboxItem({
          id: 'unacked-medium',
          type: 'attention',
          title: 'Unacked medium',
          priority: 'medium',
          createdAt: '2026-11-29T11:00:00Z',
        }),
      ];

      const result = sortInboxItems(items);

      assert.ok(result.ok);
      assert.equal(result.items[0].title, 'Unacked medium');
      assert.equal(result.items[1].title, 'Acked medium');
      assert.deepEqual(result.counts, { total: 2, unacknowledged: 1, acknowledged: 1 });
      const persisted = importInboxState(exportInboxState(items)).data;
      assert.deepEqual(persisted.items.map(item => item.id), ['unacked-medium', 'acked-medium']);
    });

    it('sorts by creation time within same priority', () => {
      const items = [
        new OperatorInboxItem({ id: 'first', type: 'attention', title: 'First', priority: 'high', createdAt: '2026-11-29T08:00:00Z' }),
        new OperatorInboxItem({ id: 'second', type: 'review', title: 'Second', priority: 'high', createdAt: '2026-11-29T10:00:00Z' }),
        new OperatorInboxItem({ id: 'third', type: 'approval', title: 'Third', priority: 'high', createdAt: '2026-11-29T09:00:00Z' }),
      ];

      const result = sortInboxItems(items);

      assert.ok(result.ok);
      assert.equal(result.items[0].title, 'First');
      assert.equal(result.items[1].title, 'Third');
      assert.equal(result.items[2].title, 'Second');
    });
  });

  describe('exportInboxState and importInboxState', () => {
    it('exports valid JSON string', () => {
      const items = [
        createInboxItem({ type: 'attention', title: 'Test item' }),
      ];

      const exported = exportInboxState(items);

      assert.equal(typeof exported, 'string');
      assert.ok(exported.length > 0);
    });

    it('imports previously exported state', () => {
      const items = [
        createInboxItem({ type: 'review', title: 'Review item' }),
        new OperatorInboxItem({
          id: 'acked-item',
          type: 'approval',
          title: 'Approved',
          priority: 'high',
          acknowledgedAt: '2026-11-29T12:00:00Z',
        }),
      ];

      const exported = exportInboxState(items);
      const imported = importInboxState(exported);

      assert.ok(imported.ok);
      assert.equal(imported.data.schemaVersion, OPERATOR_INBOX_SCHEMA);
      assert.equal(imported.data.items.length, 2);
    });

    it('rejects invalid JSON', () => {
      const result = importInboxState('not-valid-json');

      assert.equal(result.ok, false);
      assert.ok(result.error.includes('PARSE_FAILED'));
    });

    it('rejects wrong schema version', () => {
      const invalidState = JSON.stringify({
        schemaVersion: 'wrong.schema.v1',
        items: [],
      });

      const result = importInboxState(invalidState);

      assert.equal(result.ok, false);
      assert.equal(result.error, 'SCHEMA_MISMATCH');
    });
  });

  describe('Integration test: Complete inbox workflow', () => {
    it('creates, filters, sorts, and persists inbox items', () => {
      // Create multiple items (keep instances)
      const items = [
        createInboxItem({ type: 'attention', title: 'Check logs', priority: 'medium' }),
        createInboxItem({ type: 'review', title: 'PR #3581 ready', priority: 'high' }),
        createInboxItem({ type: 'approval', title: 'Gateway recovery merge', priority: 'critical' }),
        createInboxItem({ type: 'diagnostic', title: 'Debug VR issue', priority: 'low' }),
      ];

      // Sort by priority (returns projection)
      const sorted = sortInboxItems(items);
      assert.ok(sorted.ok);
      assert.equal(sorted.items[0].priority, 'critical');
      assert.equal(sorted.items[3].priority, 'low');

      // Filter for attention items
      const highPriority = filterInboxItems(items, 'attention');
      assert.ok(highPriority.ok);
      assert.equal(highPriority.items.length, 1);

      // Acknowledge an item from original array
      const toAcknowledge = items.find(i => i.title === 'Check logs');
      const acknowledged = acknowledgeInboxItem(toAcknowledge);
      assert.ok(acknowledged.ok);
      assert.ok(acknowledged.item.acknowledgedAt);

      // Export state
      const exported = exportInboxState(items);
      assert.ok(exported);

      // Import and verify
      const imported = importInboxState(exported);
      assert.ok(imported.ok);
      assert.equal(imported.data.items.length, 4);
    });
  });
});
