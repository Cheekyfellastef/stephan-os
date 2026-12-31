/**
 * Operator Inbox V1 — G7: Read-only workspace attention items
 *
 * Goal: Add a read-only/operator-approved inbox flow for workspace attention items.
 * Part of Multi-Session Operating Model commissioning.
 *
 * This adapter provides bounded read access to workspace-level attention items
 * without modifying operational main or creating duplicate authority surfaces.
 *
 * @version 1.0.0
 * @since 2026-11-29
 */

export const OPERATOR_INBOX_SCHEMA = 'stephanos.operator-inbox.v1';
export const OPERATOR_INBOX_VERSION = '1.0.0';

/**
 * Operator inbox item schema
 */
export class OperatorInboxItem {
  constructor({
    id,
    type,
    title,
    priority,
    source,
    createdAt,
    acknowledgedAt,
    metadata = {},
  }) {
    this.id = id;
    this.type = type; // 'attention' | 'review' | 'approval' | 'diagnostic'
    this.title = title;
    this.priority = priority; // 'low' | 'medium' | 'high' | 'critical'
    this.source = source; // Where the item originated
    this.createdAt = createdAt || new Date().toISOString();
    this.acknowledgedAt = acknowledgedAt;
    this.metadata = metadata;
  }

  toObject() {
    return {
      id: this.id,
      type: this.type,
      title: this.title,
      priority: this.priority,
      source: this.source,
      createdAt: this.createdAt,
      acknowledgedAt: this.acknowledgedAt,
      metadata: this.metadata,
    };
  }

  get isAcknowledged() {
    return this.acknowledgedAt !== undefined;
  }
}

/**
 * Operator inbox projection — read-only adapter
 */
export function projectOperatorInbox(items = []) {
  if (!Array.isArray(items)) {
    return Object.freeze({
      schemaVersion: OPERATOR_INBOX_SCHEMA,
      version: OPERATOR_INBOX_VERSION,
      items: [],
      counts: { total: 0, unacknowledged: 0, acknowledged: 0 },
      ok: false,
      error: 'INVALID_INPUT',
    });
  }

  const validItems = items.filter(item =>
    typeof item === 'object' && item !== null &&
    ['attention', 'review', 'approval', 'diagnostic'].includes(item.type) &&
    item.title && typeof item.title === 'string'
  ).map(item => new OperatorInboxItem(item));

  return Object.freeze({
    schemaVersion: OPERATOR_INBOX_SCHEMA,
    version: OPERATOR_INBOX_VERSION,
    items: validItems.map(i => i.toObject()),
    counts: {
      total: validItems.length,
      unacknowledged: validItems.filter(i => !i.isAcknowledged).length,
      acknowledged: validItems.filter(i => i.isAcknowledged).length,
    },
    ok: true,
  });
}

/**
 * Create a new inbox item (requires operator approval before commit)
 */
export function createInboxItem({ type, title, priority = 'medium', source = 'manual' }) {
  const id = `${type.toLowerCase()}-${Date.now()}`;
  return new OperatorInboxItem({
    id,
    type,
    title,
    priority,
    source,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Acknowledge an inbox item (updates acknowledgedAt)
 */
export function acknowledgeInboxItem(item) {
  if (!(item instanceof OperatorInboxItem)) {
    return { ok: false, error: 'INVALID_ITEM' };
  }

  const updated = new OperatorInboxItem({
    ...item.toObject(),
    acknowledgedAt: new Date().toISOString(),
  });

  return { ok: true, item: updated.toObject() };
}

/**
 * Filter inbox items by type
 */
export function filterInboxItems(items, type) {
  const validItems = items.filter(item =>
    typeof item === 'object' && item !== null &&
    ['attention', 'review', 'approval', 'diagnostic'].includes(item.type)
  ).map(item => new OperatorInboxItem(item));

  const filtered = validItems.filter(item => item.type === type);

  return Object.freeze({
    schemaVersion: OPERATOR_INBOX_SCHEMA,
    version: OPERATOR_INBOX_VERSION,
    items: filtered.map(i => i.toObject()),
    counts: {
      total: filtered.length,
      unacknowledged: filtered.filter(i => !i.isAcknowledged).length,
      acknowledged: filtered.filter(i => i.isAcknowledged).length,
    },
    ok: true,
  });
}

/**
 * Sort inbox items by priority and creation time
 */
export function sortInboxItems(items) {
  const projection = projectOperatorInbox(items);
  if (!projection.ok) return projection;

  const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };

  const sorted = [...projection.items].sort((a, b) => {
    const priorityDiff = (priorityOrder[a.priority] ?? 4) - (priorityOrder[b.priority] ?? 4);
    if (priorityDiff !== 0) return priorityDiff;

    // Unacknowledged items first
    const aAcknowledged = a.acknowledgedAt !== undefined;
    const bAcknowledged = b.acknowledgedAt !== undefined;
    if (!aAcknowledged && bAcknowledged) return -1;
    if (aAcknowledged && !bAcknowledged) return 1;

    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  return Object.freeze({
    ...projection,
    items: sorted,
  });
}

/**
 * Export current inbox state for persistence
 */
export function exportInboxState(items) {
  const projection = sortInboxItems(items);
  if (!projection.ok) return projection;

  return JSON.stringify(projection, null, 2);
}

/**
 * Import inbox state from persistent storage
 */
export function importInboxState(jsonString) {
  try {
    const parsed = JSON.parse(jsonString);

    // Validate schema version
    if (parsed.schemaVersion !== OPERATOR_INBOX_SCHEMA) {
      return { ok: false, error: 'SCHEMA_MISMATCH' };
    }

    return { ok: true, data: parsed };
  } catch (error) {
    return { ok: false, error: `PARSE_FAILED: ${error.message}` };
  }
}
