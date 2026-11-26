import type { Snapshot } from "./indexed-db";
import type { DataOperation, RecordChange, SaveRecord, StoredRecord } from "./types";

export function withServerRecords(snapshot: Snapshot, records: StoredRecord[]): Snapshot {
  const updates = records.filter(record => (snapshot.records[record.id]?.version ?? 0) < record.version);
  if (updates.length === 0) return snapshot;
  const next = { ...snapshot.records };
  for (const record of updates) next[record.id] = record;
  return { ...snapshot, records: next };
}

export function optimisticRecords(snapshot: Snapshot): Record<string, StoredRecord> {
  const records = { ...snapshot.records };
  for (const operation of snapshot.queue) {
    if (operation.type !== "records") continue;
    for (const change of operation.changes) {
      const previous = records[change.id];
      const version = change.expectedVersion + 1;
      const timestamp = operation.queuedAt;
      if (change.action === "save") {
        records[change.id] = {
          id: change.id,
          kind: change.kind,
          data: change.data,
          version,
          created_at: previous?.created_at ?? timestamp,
          updated_at: timestamp,
          deleted_at: null,
        };
      } else if (previous) {
        records[change.id] = { ...previous, version, updated_at: timestamp, deleted_at: timestamp };
      }
    }
  }
  return records;
}

export function makeChanges(
  snapshot: Snapshot,
  entries: (SaveRecord & { id: string })[],
  removedIds: string[],
): RecordChange[] {
  const records = optimisticRecords(snapshot);
  if (entries.some(entry => entry.createOnly && records[entry.id] && !records[entry.id].deleted_at)) {
    throw new Error("یکی از رکوردها هم‌اکنون وجود دارد. پیش‌نمایش تازه بگیرید.");
  }
  const previousOperations = new Map<string, string>();
  for (const operation of snapshot.queue) {
    if (operation.type !== "records") continue;
    for (const change of operation.changes) previousOperations.set(change.id, operation.operationId);
  }

  const base = (id: string) => ({
    id,
    expectedVersion: records[id]?.version ?? 0,
    dependsOn: previousOperations.get(id),
  });

  return [
    ...entries.map(entry => ({
      ...base(entry.id), action: "save" as const, kind: entry.kind, data: entry.data, createOnly: entry.createOnly,
    })),
    ...removedIds.filter(id => records[id] && !records[id].deleted_at).map(id => ({ ...base(id), action: "delete" as const })),
  ];
}

export function finishOperation(snapshot: Snapshot, operation: DataOperation, records: StoredRecord[], reason?: string): Snapshot {
  const next = withServerRecords(snapshot, records);
  if (!snapshot.queue.some(queued => queued.operationId === operation.operationId)) return next;
  return {
    ...next,
    queue: next.queue.filter(queued => queued.operationId !== operation.operationId),
    conflicts: reason
      ? [...next.conflicts, { operationId: operation.operationId, operation, reason }]
      : next.conflicts,
    timerRevision: next.timerRevision + (operation.type === "timer" && !reason ? 1 : 0),
  };
}
