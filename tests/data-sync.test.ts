import { describe, expect, it } from "vitest";
import { emptySnapshot } from "@/lib/data/indexed-db";
import { finishOperation, makeChanges, optimisticRecords, withServerRecords } from "@/lib/data/sync";
import type { DataOperation, StoredRecord } from "@/lib/data/types";

const stamp = "2026-03-21T00:00:00.000Z";
const project: StoredRecord = {
  id: "f4d44c62-a7cc-408d-b5de-405543ebf081", kind: "project", data: { title: "مرحله یک" },
  created_at: stamp, updated_at: stamp, version: 1, deleted_at: null,
};

describe("queued writes", () => {
  it("keeps the latest server state when an old refresh returns", () => {
    const newer = { ...project, data: { title: "مرحله دو" }, version: 2 };
    const snapshot = withServerRecords(emptySnapshot, [newer]);
    expect(withServerRecords(snapshot, [project])).toBe(snapshot);
  });

  it("records dependencies between unsent edits and keeps the old edit on conflict", () => {
    const base = withServerRecords(emptySnapshot, [project]);
    const first: DataOperation = {
      type: "records", operationId: "first", queuedAt: stamp,
      changes: makeChanges(base, [{ id: project.id, kind: "project", data: { title: "ویرایش اول" } }], []),
    };
    const queued = { ...base, queue: [first] };
    const second = makeChanges(queued, [{ id: project.id, kind: "project", data: { title: "ویرایش دوم" } }], []);

    expect(second[0]).toMatchObject({ expectedVersion: 2, dependsOn: "first" });
    expect(optimisticRecords(queued)[project.id].data.title).toBe("ویرایش اول");

    const remote = { ...project, data: { title: "ویرایش دستگاه دیگر" }, version: 2 };
    const settled = finishOperation(queued, first, [remote], "تعارض");
    expect(settled.conflicts[0].operation).toEqual(first);
    expect(optimisticRecords(settled)[project.id].data.title).toBe("ویرایش دستگاه دیگر");
  });

  it("guards restore against concurrent creation while allowing tombstone recovery", () => {
    const entry = { id: project.id, kind: project.kind, data: project.data, createOnly: true };
    expect(() => makeChanges(withServerRecords(emptySnapshot, [project]), [entry], [])).toThrow();
    const deleted = { ...project, deleted_at: stamp, version: 2 };
    expect(makeChanges(withServerRecords(emptySnapshot, [deleted]), [entry], [])[0]).toMatchObject({
      action: "save", createOnly: true, expectedVersion: 2,
    });
  });
});
