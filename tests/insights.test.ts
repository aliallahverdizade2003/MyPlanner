import { describe, expect, it } from "vitest";
import { activityReport, goalProgress, goalSnapshot, habitMetrics, periodRange } from "@/features/insights/model";
import type { PlannerRecord, RecordKind } from "@/lib/data/types";
import type { TimeSession, TimeSegment } from "@/lib/tracking/types";

const saturday = "2026-05-30";
const sunday = "2026-05-31";
const stamp = "2026-05-30T20:00:00Z";

function record(id: string, kind: RecordKind, data: PlannerRecord["data"]): PlannerRecord {
  return { id, kind, data, created_at: stamp, updated_at: stamp };
}

function session(id: string, values: Partial<TimeSession> = {}): TimeSession {
  return {
    id, project_id: "project", task_id: "task", source: "timer", status: "completed",
    title: "فعالیت", note: "", tags: [], local_date: null, manual_duration_seconds: null,
    started_at: null, finished_at: null, segments: [], pomodoro: null, created_at: stamp, updated_at: stamp, ...values,
  };
}

function segment(id: string, started_at: string, ended_at: string): TimeSegment {
  return { id, started_at, ended_at };
}

describe("activity report", () => {
  it("clips work and plan at local midnight, excludes pauses and keeps timed overlap separate", () => {
    const project = record("project", "project", { title: "پروژه" });
    const task = record("task", "task", { title: "کار", project_id: project.id, status: "done", completed_at: "2026-05-30T21:30:00Z" });
    const event = record("event", "event", {
      title: "کار برنامه‌ریزی‌شده", event_type: "flexible", task_id: task.id,
      start_at: stamp, end_at: "2026-05-30T21:00:00Z",
    });
    const timer = session("timer", {
      started_at: stamp,
      finished_at: "2026-05-30T21:30:00Z",
      segments: [
        segment("work-1", stamp, "2026-05-30T21:00:00Z"),
        segment("work-2", "2026-05-30T21:15:00Z", "2026-05-30T21:30:00Z"),
      ],
    });
    const exact = session("exact", {
      source: "manual",
      segments: [segment("manual-1", "2026-05-30T20:45:00Z", "2026-05-30T21:15:00Z")],
    });
    const duration = session("duration", { source: "manual", local_date: sunday, manual_duration_seconds: 2700 });
    const entries = [timer, exact, duration, timer];
    const report = activityReport([project, task, event], entries, saturday, "2026-06-01", "Asia/Tehran", project.id);
    expect(report.days.map(({ recordedSeconds, plannedSeconds }) => [recordedSeconds, plannedSeconds]))
      .toEqual([[1800, 1800], [7200, 1800]]);
    expect(report).toMatchObject({
      recordedSeconds: 9000, plannedSeconds: 3600, timerSeconds: 4500,
      restSeconds: 900, uniqueSeconds: 5400, unknownSeconds: 2700,
      completedTasks: 1,
    });
    expect(report.projects).toHaveLength(1);
    expect(report.projects[0].recordedSeconds).toBe(report.recordedSeconds);
    expect(report.tasks[0].recordedSeconds).toBe(report.recordedSeconds);
  });
});

describe("goal progress", () => {
  it("uses Saturday boundaries and counts manually recorded time above the target", () => {
    const goal = record("goal", "goal", {
      title: "هدف", project_id: "project", goal_type: "time", measurement_unit: "seconds",
      period_type: "week", start_date: saturday, target_value: 21_600,
    });
    const half = session("half", { source: "manual", local_date: saturday, manual_duration_seconds: 10_800 });
    const extra = session("extra", { source: "manual", local_date: sunday, manual_duration_seconds: 14_400 });
    const prior = session("prior", { source: "manual", local_date: "2026-05-29", manual_duration_seconds: 21_600 });
    expect(periodRange("week", sunday)).toEqual({ start: saturday, end: "2026-06-06" });
    expect(goalSnapshot(goal, [], [half, prior], sunday)).toMatchObject({ percentage: 50, remaining: 10_800, prior: null });
    expect(goalSnapshot(goal, [], [half, extra, prior], sunday)?.percentage).toBeCloseTo(116.66667);
    expect(goalProgress(3600, 0).percentage).toBeNull();
  });
});

describe("habit streak", () => {
  it("skips rest, excused and inactive days while preserving an incomplete current day", () => {
    const habit = record("habit", "habit", {
      start_date: saturday, weekdays: [6, 0, 1, 2, 3], target_count: 2,
    });
    const logs = [
      record("first", "habit_log", { habit_id: habit.id, date: saturday, status: "done", count: 2 }),
      record("rest", "habit_log", { habit_id: habit.id, date: sunday, status: "rest", count: 0 }),
      record("excused", "habit_log", { habit_id: habit.id, date: "2026-06-01", status: "excused", count: 0 }),
      record("second", "habit_log", { habit_id: habit.id, date: "2026-06-02", status: "done", count: 2 }),
    ];
    expect(habitMetrics(habit, logs, "2026-06-03")).toMatchObject({
      current: 2, best: 2, completed: 2, occurrences: 4, adherence: 100,
    });
    expect(habitMetrics(habit, logs, "2026-06-04")).toMatchObject({
      current: 0, best: 2, eligible: 3, completed: 2,
    });
  });
});
