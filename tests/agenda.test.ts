import { describe, it, expect } from "vitest";
import { reflow, materialize } from "@/features/agenda/engine";
import { plannedBlocks } from "@/features/scheduling/model";
import { wallDateTime } from "@/lib/dates";
import type { PlannerRecord } from "@/lib/data/types";
const day = "2026-12-03",
  at = (time: string) => wallDateTime(day, time, "Asia/Tehran").toISOString();
const row = (
  kind: PlannerRecord["kind"],
  data: PlannerRecord["data"],
): PlannerRecord => ({
  kind,
  id: crypto.randomUUID(),
  data,
  created_at: "",
  updated_at: "",
});
describe("offline agenda", () => {
  it("fills reserved time once, keeps locked events, and retains credited minutes after a partial session", () => {
    const task = row("task", {
      smart: true,
      title: "Task",
      due_at: at("22:00"),
      estimated_seconds: 7200,
      splittable: true,
      min_minutes: 30,
    });
    const reserve = row("event", {
      title: "Window",
      start_at: at("17:00"),
      end_at: at("20:00"),
      reserve: true,
      is_locked: true,
    });
    const fixed = row("event", {
      title: "Class",
      start_at: at("18:00"),
      end_at: at("19:00"),
      is_locked: true,
    });
    const base = [task, reserve, fixed];
    const plan = reflow(base, +new Date(at("16:30")));
    expect(plan.entries.map((e) => e.data.start_at)).toEqual([
      at("17:00"),
      at("19:00"),
    ]);
    const saved = materialize(base, plan.entries, []),
      blocks = plannedBlocks(saved, day);
    expect(blocks.filter((b) => b.source.id === reserve.id)).toHaveLength(0);
    const session = saved.find((r) => r.id === plan.entries[0].id)!;
    session.data.results = { [day]: { state: "partial", minutes: 20 } };
    const next = reflow(saved, +new Date(at("18:10")));
    const final = materialize(saved, next.entries, next.removed);
    const pending = final.filter((r) => r.data.generated && !r.data.results);
    expect(
      pending.reduce(
        (n, r) =>
          n +
          (Date.parse(String(r.data.end_at)) -
            Date.parse(String(r.data.start_at))) /
            60000,
        0,
      ),
    ).toBe(100);
  });
  it("keeps unsplittable tasks out of intervals shorter than the estimate", () => {
    const t = row("task", {
      smart: true,
      title: "T",
      estimated_seconds: 10800,
      due_at: at("17:00"),
      splittable: false,
    });
    expect(reflow([t], Date.parse(at("16:00"))).entries).toHaveLength(0);
  });
});
