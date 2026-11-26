import { describe, expect, it } from "vitest";
import { csvFrom, makeBackup, previewImport } from "@/features/transfer/model";
import type { PlannerRecord } from "@/lib/data/types";

const user = "156a3b78-2695-4eef-9006-2554b0b9d021";
const projectId = "69ae4717-ff6a-4d29-95eb-ccf573848dbc";
const created = "2026-03-01T00:00:00.000Z";
const project: PlannerRecord = {
  kind: "project", id: projectId, data: { title: "کتاب" }, created_at: created, updated_at: created,
};
const lecture: PlannerRecord = {
  kind: "class", id: "a33bbdfc-2499-429d-8634-9d86d2d40ef0", created_at: created, updated_at: created,
  data: {
    title: "کلاس آزمایشی", start_time: "01:00", end_time: "02:00", start_date: "2026-03-01",
    end_date: "2026-04-01", repeat: true, weekday: 6, time_zone: "Asia/Tehran",
  },
};

describe("portable planner data", () => {
  it("matches an existing project and checks a recurring class across midnight", () => {
    const data = JSON.stringify({
      version: 1, projects: [{ title: "كتاب" }], tasks: [{ title: "یادداشت", project: "کتاب", estimated_minutes: 15 }],
      events: [
        { title: "جلسه شب", start_at: "2026-03-20T23:30:00+03:30", end_at: "2026-03-21T01:30:00+03:30" },
      ],
    });
    const preview = previewImport(data, [project, lecture], user, "Asia/Tehran", "fa");
    expect(preview.skipped).toBe(1);
    expect(preview.entries[0]).toMatchObject({ kind: "task", data: { project_id: projectId, estimated_seconds: 900 } });
    expect(preview.overlaps).toEqual(["«جلسه شب» با «کلاس آزمایشی» (ثابت) هم‌پوشانی دارد."]);
  });

  it("does not restore existing records or restore into another account", () => {
    const backup = makeBackup([project, lecture], [], user, "Asia/Tehran");
    const encoded = JSON.stringify(backup);
    const preview = previewImport(encoded, [project], user, "Asia/Tehran", "fa");
    expect(preview.skipped).toBe(1);
    expect(preview.entries).toHaveLength(1);
    expect(preview.entries[0]).toMatchObject({ id: lecture.id, createOnly: true });
    expect(() => previewImport(encoded, [], projectId, "Asia/Tehran", "fa")).toThrow();
  });

  it("writes formula-like titles as literal text in CSV", () => {
    const backup = makeBackup([{ ...project, data: { title: "=1+1" } }], [], user, "Asia/Tehran");
    expect(csvFrom(backup)).toContain(`"'=1+1"`);
  });
});
