import type { PlannerRecord } from "@/lib/data/types";
import {
  DEFAULT_TIME_ZONE, addDays, dateKey, dayStart, isDateKey, jalaliParts, monthStart,
  nextMonthStart, shiftMonth, todayKey, weekStart, weekday,
} from "@/lib/dates";
import type { TimeSession } from "@/lib/tracking/types";
import { includedSeconds, pauseIntervals, workIntervals } from "@/lib/tracking/metrics";
import { plannedBlocks } from "@/features/scheduling/model";

export type GoalPeriod = "day" | "week" | "month" | "year" | "custom";
export type GoalType = "time" | "tasks" | "tests" | "sessions" | "resource";
export type HabitStatus = "done" | "missed" | "rest" | "excused";
export type DayRange = { start: string; end: string };

const DATE_UNIT = 86_400_000;

export const periodNames: Record<GoalPeriod, string> = {
  day: "روزانه", week: "هفتگی", month: "ماهانه", year: "سالانه", custom: "بازه دلخواه",
};

export const goalTypeNames: Record<GoalType, string> = {
  time: "زمان ثبت‌شده", tasks: "کار تکمیل‌شده", tests: "تعداد تست", sessions: "تعداد جلسه", resource: "پیشرفت منابع",
};

export const habitStatusNames: Record<HabitStatus, string> = {
  done: "انجام شد", missed: "انجام نشد", rest: "استراحت", excused: "معاف",
};

export function stringField(data: PlannerRecord["data"], key: string) {
  return typeof data[key] === "string" ? data[key] : "";
}

export function numberField(data: PlannerRecord["data"], key: string) {
  return typeof data[key] === "number" && Number.isFinite(data[key]) ? data[key] : 0;
}

export function listDays({ start, end }: DayRange) {
  const days = [];
  for (let day = start; day < end; day = addDays(day, 1)) days.push(day);
  return days;
}

export function rangeLength({ start, end }: DayRange) {
  return (Date.parse(end) - Date.parse(start)) / DATE_UNIT;
}

export function periodRange(period: Exclude<GoalPeriod, "custom">, day: string): DayRange {
  switch (period) {
    case "week": {
      const start = weekStart(day);
      return { start, end: addDays(start, 7) };
    }
    case "month":
      return { start: monthStart(day), end: nextMonthStart(day) };
    case "year": {
      const start = monthStart(day);
      const { month } = jalaliParts(day);
      const first = shiftMonth(start, 1 - month);
      return { start: first, end: shiftMonth(first, 12) };
    }
    default:
      return { start: day, end: addDays(day, 1) };
  }
}

export function previousPeriod(period: Exclude<GoalPeriod, "custom">, range: DayRange) {
  return periodRange(period, addDays(range.start, -1));
}

type TimeInterval = [number, number];

export type TimelineEntry = {
  id: string;
  sessionId: string;
  title: string;
  projectId: string;
  taskId: string | null;
  day: string;
  start: number | null;
  end: number | null;
  seconds: number;
  rest: boolean;
};

type DayMetrics = {
  date: string;
  recordedSeconds: number;
  plannedSeconds: number;
  completedTasks: number;
};

export function continuitySummary(days: DayMetrics[], through: string) {
  const elapsed = days.filter(({ date }) => date <= through);
  const active = elapsed.filter(({ recordedSeconds }) => recordedSeconds > 0);
  const total = active.reduce((sum, day) => sum + day.recordedSeconds, 0);
  const average = active.length ? total / active.length : 0;
  let current = 0;
  let longest = 0;
  for (const day of elapsed) {
    current = day.recordedSeconds > 0 ? current + 1 : 0;
    longest = Math.max(current, longest);
  }
  return {
    current, longest, activeCount: active.length, withoutActivity: elapsed.length - active.length, activeDayAverage: average,
    light: active.filter((day) => day.recordedSeconds < average),
    high: active.filter((day) => day.recordedSeconds >= average),
    best: [...active].sort((left, right) => right.recordedSeconds - left.recordedSeconds)[0],
  };
}

type Breakdown = {
  id: string;
  title: string;
  color: string;
  recordedSeconds: number;
  plannedSeconds: number;
  completedTasks: number;
};

export function sumUnionSeconds(intervals: TimeInterval[]) {
  const ordered = [...intervals].sort(([left], [right]) => left - right);
  let right = -Infinity;
  let sum = 0;
  for (const [start, end] of ordered) {
    sum += Math.max(0, end - Math.max(start, right));
    right = Math.max(right, end);
  }
  return sum / 1_000;
}

function completedSession(session: TimeSession) {
  return session.status === "completed";
}

function localTimestampDate(value: unknown, timeZone: string) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return "";
  return dateKey(new Date(value), timeZone);
}

export function activityReport(
  records: PlannerRecord[],
  sessions: TimeSession[],
  start: string,
  end: string,
  timeZone = DEFAULT_TIME_ZONE,
  projectId?: string,
) {
  const days = listDays({ start, end });
  const daily = new Map<string, DayMetrics>();
  const bounds = new Map<string, TimeInterval>();
  const projects = new Map<string, Breakdown>();
  const tasks = new Map<string, Breakdown>();
  const recordById = new Map(records.map((record) => [record.id, record]));
  const complete: PlannerRecord[] = [];
  const pending: PlannerRecord[] = [];
  const overdue: PlannerRecord[] = [];
  const timeline: TimelineEntry[] = [];
  const intervals: TimeInterval[] = [];
  const now = todayKey(timeZone);
  let plannedSeconds = 0;
  let recordedSeconds = 0;
  let timerSeconds = 0;
  let restSeconds = 0;
  let unknownSeconds = 0;

  function entry(group: Map<string, Breakdown>, id: string) {
    const existing = group.get(id);
    if (existing) return existing;
    const record = recordById.get(id);
    const summary = {
      id, title: record ? stringField(record.data, "title") : "بدون پروژه",
      color: record ? stringField(record.data, "color") || "#3e8e83" : "#80909d",
      recordedSeconds: 0, plannedSeconds: 0, completedTasks: 0,
    };
    group.set(id, summary);
    return summary;
  }

  let dayStartAt = days.length ? dayStart(days[0], timeZone).getTime() : 0;
  for (const day of days) {
    const from = dayStartAt;
    const next = dayStart(addDays(day, 1), timeZone).getTime();
    bounds.set(day, [from, next]);
    dayStartAt = next;
    const metrics: DayMetrics = { date: day, recordedSeconds: 0, plannedSeconds: 0, completedTasks: 0 };
    daily.set(day, metrics);
    for (const block of plannedBlocks(records, day, timeZone)) {
      const assignedProject = block.projectId || (block.taskId && stringField(recordById.get(block.taskId)?.data ?? {}, "project_id")) || "";
      if (projectId && assignedProject !== projectId) continue;
      const seconds = (Math.min(block.end.getTime(), next) - Math.max(block.start.getTime(), from)) / 1_000;
      metrics.plannedSeconds += seconds;
      plannedSeconds += seconds;
      entry(projects, assignedProject).plannedSeconds += seconds;
      if (block.taskId) entry(tasks, block.taskId).plannedSeconds += seconds;
    }
  }

  for (const task of records.filter(({ kind }) => kind === "task")) {
    const assignedProject = stringField(task.data, "project_id");
    if (projectId && assignedProject !== projectId) continue;
    const doneAt = localTimestampDate(task.data.completed_at, timeZone);
    if (task.data.status === "done" && doneAt >= start && doneAt < end) {
      complete.push(task);
      const day = daily.get(doneAt);
      if (day) day.completedTasks += 1;
      entry(projects, assignedProject).completedTasks += 1;
    }
    if (task.data.status === "done" || task.data.status === "cancelled") continue;
    const due = localTimestampDate(task.data.due_at, timeZone);
    const scheduled = stringField(task.data, "scheduled_date");
    if ((due >= start && due < end) || (scheduled >= start && scheduled < end)) pending.push(task);
    if (due && due < now && due < end) overdue.push(task);
  }

  function register(session: TimeSession, day: string, duration: number, part?: TimeInterval, rest = false) {
    const dailyEntry = daily.get(day);
    if (!dailyEntry) return;
    timeline.push({
      id: `${session.id}:${rest ? "rest" : "work"}:${day}:${part?.[0] ?? "manual"}`,
      sessionId: session.id, title: session.title, projectId: session.project_id,
      taskId: session.task_id, day, start: part?.[0] ?? null, end: part?.[1] ?? null,
      seconds: duration, rest,
    });
    if (rest) {
      restSeconds += duration;
      return;
    }
    recordedSeconds += duration;
    dailyEntry.recordedSeconds += duration;
    entry(projects, session.project_id).recordedSeconds += duration;
    if (session.task_id) entry(tasks, session.task_id).recordedSeconds += duration;
    if (session.source !== "manual") timerSeconds += duration;
    if (part) intervals.push(part);
    else unknownSeconds += duration;
  }

  function distribute(session: TimeSession, [begin, finish]: TimeInterval, rest = false) {
    if (!days.length) return;
    const from = bounds.get(start)![0];
    const to = bounds.get(days[days.length - 1])![1];
    if (begin >= to || finish <= from) return;
    const first = dateKey(new Date(Math.max(begin, from)), timeZone);
    const last = dateKey(new Date(Math.min(finish, to) - 1), timeZone);
    for (let day = first; day <= last; day = addDays(day, 1)) {
      const [from, to] = bounds.get(day)!;
      const left = Math.max(begin, from);
      const right = Math.min(finish, to);
      if (left < right) register(session, day, (right - left) / 1_000, [left, right], rest);
    }
  }

  const seen = new Set<string>();
  for (const session of sessions) {
    if (!completedSession(session) || seen.has(session.id) || (projectId && session.project_id !== projectId)) continue;
    seen.add(session.id);
    if (session.manual_duration_seconds && session.local_date && session.segments.length === 0) {
      register(session, session.local_date, session.manual_duration_seconds);
    }
    const finished = session.finished_at ? Date.parse(session.finished_at) : 0;
    workIntervals(session, finished).forEach(({ start, end }) => distribute(session, [start, end]));
    if (session.source !== "manual") {
      pauseIntervals(session, finished).forEach(({ start, end }) => distribute(session, [start, end], true));
    }
  }

  const sortBreakdown = (values: Map<string, Breakdown>) => [...values.values()].sort(
    (left, right) => right.recordedSeconds - left.recordedSeconds || right.plannedSeconds - left.plannedSeconds,
  );
  return {
    recordedSeconds, timerSeconds, restSeconds, uniqueSeconds: sumUnionSeconds(intervals), unknownSeconds, plannedSeconds,
    completedTasks: complete.length, pendingTasks: pending.length, overdueTasks: overdue.length,
    complete, pending, overdue, projects: sortBreakdown(projects), tasks: sortBreakdown(tasks), days: [...daily.values()],
    timeline: timeline.sort((left, right) => left.day.localeCompare(right.day) || (left.start ?? Infinity) - (right.start ?? Infinity)),
  };
}

function measureGoal(
  type: GoalType, records: PlannerRecord[], sessions: TimeSession[], range: DayRange,
  timeZone: string, projectId: string,
) {
  const inRange = (value: string) => value >= range.start && value < range.end;
  if (type === "time" || type === "sessions") {
    const from = dayStart(range.start, timeZone).getTime();
    const to = dayStart(range.end, timeZone).getTime();
    let amount = 0;
    const seen = new Set<string>();
    for (const session of sessions) {
      if (!completedSession(session) || seen.has(session.id) || (projectId && session.project_id !== projectId)) continue;
      seen.add(session.id);
      if (type === "time") amount += includedSeconds(
        session, from, to, timeZone, session.finished_at ? Date.parse(session.finished_at) : 0,
      );
      else {
        const origin = localTimestampDate(session.started_at, timeZone) || session.local_date;
        if (origin && inRange(origin)) amount += 1;
      }
    }
    return amount;
  }
  if (type === "tasks") return records.filter(({ kind, data }) => kind === "task" && data.status === "done" &&
    (!projectId || projectId === data.project_id) && inRange(localTimestampDate(data.completed_at, timeZone))).length;
  const subjects = new Set(records.filter(({ kind, data }) => kind === "subject" &&
    (!projectId || projectId === data.project_id)).map(({ id }) => id));
  const source = records.filter(({ kind, data }) => subjects.has(stringField(data, "subject_id")) &&
    (type === "tests" ? kind === "test" && inRange(stringField(data, "date")) : kind === "resource"));
  if (type === "tests") return source.reduce((sum, { data }) => sum + numberField(data, "total"), 0);
  const measurable = source.filter(({ data }) => numberField(data, "total") > 0);
  return measurable.length ? 100 * measurable.reduce((sum, { data }) => (
    sum + numberField(data, "completed") / numberField(data, "total")
  ), 0) / measurable.length : 0;
}

export function goalProgress(actual: number, target: number) {
  return {
    actual,
    target,
    remaining: Math.max(0, target - actual),
    percentage: target > 0 ? 100 * actual / target : null,
  };
}

export function goalSnapshot(
  goal: PlannerRecord, records: PlannerRecord[], sessions: TimeSession[],
  asOf = todayKey(), timeZone = DEFAULT_TIME_ZONE,
) {
  const { data } = goal;
  const period = stringField(data, "period_type") as GoalPeriod;
  const type = stringField(data, "goal_type") as GoalType;
  const goalStart = stringField(data, "start_date");
  const endKey = stringField(data, "end_date");
  const goalEnd = isDateKey(endKey) ? addDays(endKey, 1) : null;
  if (!isDateKey(goalStart) || !Object.hasOwn(periodNames, period) || !Object.hasOwn(goalTypeNames, type)) return null;
  const base: DayRange = period === "custom"
    ? { start: goalStart, end: goalEnd ?? addDays(goalStart, 1) }
    : periodRange(period, asOf);
  const projectId = stringField(data, "project_id");
  const target = numberField(data, "target_value");
  function actual(window: DayRange) {
    const start = window.start < goalStart ? goalStart : window.start;
    const end = goalEnd && goalEnd < window.end ? goalEnd : window.end;
    return start < end ? measureGoal(type, records, sessions, { start, end }, timeZone, projectId) : null;
  }
  const current = actual(base);
  const points = [];
  if (period !== "custom" && type !== "resource") {
    let range = base;
    for (let index = 0; index < 6; index += 1) {
      const value = actual(range);
      if (value !== null) points.unshift({ date: range.start, value: goalProgress(value, target).percentage ?? 0, actual: value });
      range = previousPeriod(period, range);
    }
  }
  const prior = period === "custom" || type === "resource" ? null : actual(previousPeriod(period, base));
  return {
    ...goalProgress(current ?? 0, target), period, type, range: base, trend: points,
    active: current !== null,
    prior: prior === null ? null : goalProgress(prior, target),
  };
}

export function habitMetrics(habit: PlannerRecord, logs: PlannerRecord[], today: string, range?: DayRange) {
  const { data } = habit;
  const start = stringField(data, "start_date");
  const weekdays = Array.isArray(data.weekdays) ? data.weekdays : [];
  const target = Math.max(1, numberField(data, "target_count"));
  const entries = new Map(
    logs.filter((log) => log.data.habit_id === habit.id && isDateKey(log.data.date))
      .map((log) => [stringField(log.data, "date"), log]),
  );
  let current = 0;
  let best = 0;
  let eligible = 0;
  let completed = 0;
  let occurrences = 0;

  if (isDateKey(start)) {
    for (let day = start; day <= today; day = addDays(day, 1)) {
      if (!weekdays.includes(weekday(day))) continue;
      const log = entries.get(day);
      if (log?.data.status === "rest" || log?.data.status === "excused") continue;
      const count = log?.data.status === "done" ? numberField(log.data, "count") : 0;
      const success = count >= target;
      if (success) {
        current += 1;
        best = Math.max(best, current);
      } else if (day < today || log?.data.status === "missed") current = 0;
      if (range && (day < range.start || day >= range.end)) continue;
      occurrences += count;
      if (day < today || success || log?.data.status === "missed") eligible += 1;
      if (success) completed += 1;
    }
  }
  return { current, best, completed, occurrences, eligible, adherence: eligible ? 100 * completed / eligible : 0, entries };
}
