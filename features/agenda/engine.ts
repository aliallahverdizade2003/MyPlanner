import { addDays, dateKey, dayStart, weekday, wallDateTime } from "@/lib/dates";
import type { PlannerRecord, SaveRecord } from "@/lib/data/types";
import {
  plannedBlocks,
  freeIntervals,
  type Interval,
} from "@/features/scheduling/model";
import { ZONE } from "./term";
export type Outcome = {
  state: "done" | "partial" | "missed";
  minutes: number;
  reason?: string;
  recovery?: string;
};
export function outcomes(row: PlannerRecord) {
  return (row.data.results || {}) as Record<string, Outcome>;
}
export function actual(records: PlannerRecord[], task: string) {
  return records
    .filter((r) => r.kind === "event" && r.data.task_id === task)
    .reduce(
      (n, r) =>
        n + Object.values(outcomes(r)).reduce((v, o) => v + o.minutes, 0),
      0,
    );
}
export function materialize(
  records: PlannerRecord[],
  entries: SaveRecord[],
  removed: string[],
) {
  const next = new Map(records.map((r) => [r.id, r]));
  for (const id of removed) next.delete(id);
  for (const e of entries)
    if (e.id)
      next.set(e.id, {
        ...next.get(e.id),
        created_at: "",
        updated_at: "",
        ...e,
        id: e.id,
      });
  return [...next.values()];
}
const duration = (r: PlannerRecord) =>
  (Date.parse(String(r.data.end_at)) - Date.parse(String(r.data.start_at))) /
  60000;
export function reflow(records: PlannerRecord[], now = Date.now()) {
  const future = records.filter(
    (r) =>
      r.kind === "event" &&
      r.data.generated &&
      !r.data.pinned &&
      Date.parse(String(r.data.start_at)) > now &&
      !Object.keys(outcomes(r)).length,
  );
  const removable = new Set(future.map((r) => r.id)),
    base = records.filter((r) => !removable.has(r.id));
  const tasks = base.filter(
    (r) =>
      r.kind === "task" &&
      r.data.smart &&
      Date.parse(String(r.data.due_at)) > now &&
      !["done", "cancelled"].includes(String(r.data.status)),
  );
  const weight = (r: PlannerRecord) =>
    r.data.urgent
      ? 4
      : r.data.priority === "high"
        ? 3
        : r.data.priority === "low"
          ? 1
          : 2;
  tasks.sort(
    (a, b) =>
      Date.parse(String(a.data.due_at)) - Date.parse(String(b.data.due_at)) ||
      weight(b) - weight(a) ||
      a.id.localeCompare(b.id),
  );
  const prefs = base.find((r) => r.kind === "settings")?.data || {},
    today = dateKey(new Date(now), ZONE);
  const end = [
    addDays(today, 365),
    String(prefs.term_end || addDays(today, 90)),
    dateKey(
      new Date(
        Math.max(now, ...tasks.map((t) => Date.parse(String(t.data.due_at)))),
      ),
      ZONE,
    ),
  ].sort()[0];
  const slots: { day: string; rank: number; range: Interval }[] = [];
  const floor = Math.ceil(now / 60000) * 60000;
  for (
    let day =
      String(prefs.term_start || today) > today
        ? String(prefs.term_start)
        : today;
    tasks.length && day <= end;
    day = addDays(day, 1)
  ) {
    const blocks = plannedBlocks(base, day, ZONE);
    const isReserve = (b: (typeof blocks)[number]) =>
      b.source.data.reserve &&
      !Object.keys(outcomes(b.source)).some((k) => k.startsWith(day));
    const busy = blocks
      .filter((b) => !isReserve(b) && !b.source.data.milestone)
      .map((b) => ({ start: +b.start, end: +b.end }));
    function add(range: Interval, rank: number, extra: Interval[] = []) {
      for (const slot of freeIntervals(
        { start: Math.max(floor, range.start), end: range.end },
        [...busy, ...extra],
      ))
        if (slot.end > slot.start) slots.push({ day, rank, range: slot });
    }
    const reserves = blocks
      .filter(isReserve)
      .map((b) => ({ start: +b.start, end: +b.end }));
    reserves.forEach((slot) => add(slot, 0));
    const wake =
      blocks.find((b) => b.source.data.milestone && b.title.includes("بیدار"))
        ?.start ??
      wallDateTime(day, String(prefs.working_start || "08:00"), ZONE);
    const bed = wallDateTime(day, "23:00", ZONE);
    add({ start: +wake, end: +bed }, 1, reserves);
    if (weekday(day) !== 3) {
      const tomorrow = addDays(day, 1);
      const nextWake =
        plannedBlocks(base, tomorrow, ZONE).find(
          (b) => b.source.data.milestone && b.title.includes("بیدار"),
        )?.start ?? wallDateTime(tomorrow, "07:00", ZONE);
      const midnight = +dayStart(tomorrow, ZONE);
      const limit = Math.min(
        day === prefs.term_end ? midnight : Infinity,
        +nextWake - 6 * 3600000,
        midnight + (+nextWake - midnight >= 8 * 3600000 ? 3600000 : 0),
      );
      const nextBusy = plannedBlocks(base, tomorrow, ZONE).map((b) => ({
        start: +b.start,
        end: +b.end,
      }));
      add({ start: +bed, end: limit }, 2, nextBusy);
    }
  }
  const entries: SaveRecord[] = [],
    occupied: Interval[] = [];
  for (const t of tasks) {
    const deadline = Date.parse(String(t.data.due_at));
    const held = base
      .filter(
        (r) =>
          r.kind === "event" &&
          r.data.task_id === t.id &&
          !Object.keys(outcomes(r)).length &&
          Date.parse(String(r.data.end_at)) > now,
      )
      .reduce((n, r) => n + duration(r), 0);
    let left = Math.ceil(
      Number(t.data.estimated_seconds || 0) / 60 - actual(base, t.id) - held,
    );
    const used = new Set<string>(),
      min = Math.min(
        Math.max(1, left),
        Math.max(1, Number(t.data.min_minutes || 15)),
      );
    while (left > 0) {
      const choices = slots
        .filter(
          (s) =>
            (!t.data.scheduled_date || s.day >= String(t.data.scheduled_date)) &&
            (weekday(s.day) !== 3 || t.data.urgent) &&
            (s.rank < 2 ||
              (t.data.night &&
                (t.data.urgent || deadline - now < 72 * 3600000))),
        )
        .flatMap((s) =>
          freeIntervals(
            { start: s.range.start, end: Math.min(deadline, s.range.end) },
            occupied,
          ).map((r) => ({
            ...s,
            r,
            space: Math.floor((r.end - r.start) / 60000),
          })),
        )
        .filter(
          (s) =>
            s.space > 0 &&
            (t.data.splittable !== false
              ? s.space >= min && (s.space >= left || left >= 2 * min)
              : s.space >= left),
        );
      choices.sort(
        (a, b) =>
          a.rank - b.rank ||
          Number(used.has(a.day)) - Number(used.has(b.day)) ||
          a.r.start - b.r.start,
      );
      const c = choices[0];
      if (!c) break;
      let minutes =
        t.data.splittable === false
          ? left
          : Math.min(left, c.space, Math.max(120, min));
      if (left > minutes && left - minutes < min) minutes = left - min;
      if (minutes < min) break;
      const start = c.r.start,
        finish = start + minutes * 60000;
      left -= minutes;
      used.add(c.day);
      occupied.push({ start, end: finish });
      const date = new Date(start).toISOString(),
        until = new Date(finish).toISOString();
      const same = future.find(
        (r) =>
          r.data.task_id === t.id &&
          r.data.start_at === date &&
          r.data.end_at === until &&
          r.data.title === t.data.title &&
          r.data.agenda_category === t.data.agenda_category &&
          r.data.project_id === t.data.project_id,
      );
      if (same) {
        removable.delete(same.id);
        continue;
      }
      entries.push({
        id: crypto.randomUUID(),
        kind: "event",
        data: {
          title: t.data.title,
          agenda_category: t.data.agenda_category,
          task_id: t.id,
          project_id: t.data.project_id,
          generated: true,
          source: "planner",
          event_type: "flexible",
          start_at: date,
          end_at: until,
          time_zone: ZONE,
        },
      });
    }
  }
  return { entries, removed: [...removable] };
}
