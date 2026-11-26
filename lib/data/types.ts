export const recordKinds = [
  "project", "task", "event", "class", "goal", "habit", "habit_log", "review",
  "template", "subject", "resource", "chapter", "topic", "test", "study_review",
  "exam", "settings", "study_settings",
] as const;

export type RecordKind = (typeof recordKinds)[number];

export interface PlannerRecord {
  id: string;
  kind: RecordKind;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface StoredRecord extends PlannerRecord {
  version: number;
  deleted_at: string | null;
}

export interface SaveRecord {
  kind: RecordKind;
  data: Record<string, unknown>;
  id?: string;
  createOnly?: boolean;
}

export interface ManualTimerMutation {
  action: "manual";
  operationId: string;
  projectId: string;
  taskId?: string;
  title?: string;
  note?: string;
  tags?: string[];
  localDate?: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  allowOverlap?: boolean;
}

export type RecordChange = {
  id: string;
  expectedVersion: number;
  dependsOn?: string;
} & (
  | { action: "save"; kind: RecordKind; data: Record<string, unknown>; createOnly?: boolean }
  | { action: "delete" }
);

export type DataOperation = {
  operationId: string;
  queuedAt: string;
} & (
  | { type: "records"; changes: RecordChange[] }
  | { type: "timer"; payload: ManualTimerMutation }
);

export interface SyncConflict {
  operationId: string;
  reason: string;
  operation: DataOperation;
}
