import type { PlannerRecord } from "@/lib/data/types";
import {
  addDays, clockMinutes, dateKey, dayStart, formatClock, isDateKey,
  minutesClock, todayKey, wallDateTime, weekday,
} from "@/lib/dates";

export const eventLabels = {
  flexible: "کار انعطاف‌پذیر",
  study: "مطالعه",
  exercise: "ورزش",
  personal: "کار شخصی",
  meeting: "جلسه",
  break: "استراحت",
  fixed: "رویداد ثابت",
  university: "کلاس دانشگاه",
  holiday: "تعطیلی",
} as const;

export type EventType = keyof typeof eventLabels;
export type Exception = { start_time: string; end_time: string } | null;
export type Exceptions = Record<string, Exception>;

export interface Recurrence {
  frequency: "daily" | "weekly";
  weekdays: number[];
  until: string;
  exceptions?: Exceptions;
}

export interface PlannedBlock {
  id: string;
  title: string;
  start: Date;
  end: Date;
  kind: EventType;
  fixed: boolean;
  locked: boolean;
  projectId?: string;
  taskId?: string;
  note?: string;
  color?: string;
  source: PlannerRecord;
  occurrenceDate: string;
  repeats: boolean;
}

type Fields = Record<string, unknown>;

export function readString(data: Fields, key: string, fallback = "") {
  return typeof data[key] === "string" ? data[key] : fallback;
}

export function readNumber(data: Fields, key: string, fallback = 0) {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function isClock(value: unknown): value is string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function getExceptions(value: unknown): Exceptions {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries = Object.entries(value).filter((entry): entry is [string, Exception] => {
    const [key, data] = entry;
    return isDateKey(key) && (
      data === null || (typeof data === "object" && isClock(data.start_time) && isClock(data.end_time) && data.end_time > data.start_time)
    );
  });
  return Object.fromEntries(entries);
}

export function getRecurrence(value: unknown): Recurrence | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const data = value as Fields;
  const { frequency, until } = data;
  if (frequency !== "daily" && frequency !== "weekly") return undefined;
  const weekdays = Array.isArray(data.weekdays)
    ? data.weekdays.filter((day): day is number => Number.isInteger(day) && day >= 0 && day < 7)
    : [];
  return { frequency, weekdays, until: isDateKey(until) ? until : "9999-12-31", exceptions: getExceptions(data.exceptions) };
}

function getEventType(value: unknown): EventType {
  return typeof value === "string" && Object.hasOwn(eventLabels, value) ? value as EventType : "flexible";
}

function getEventRecord(record: PlannerRecord, day: string, timeZone: string): PlannedBlock[] {
  const { data } = record;
  const start = new Date(readString(data, "start_at"));
  const end = new Date(readString(data, "end_at"));
  if (!Number.isFinite(start.valueOf()) || !Number.isFinite(end.valueOf()) || end <= start) return [];
  const zone = readString(data, "time_zone", timeZone);
  const origin = dateKey(start, zone);
  const recurrence = getRecurrence(data.recurrence);
  const base = {
    title: readString(data, "title", "رویداد"),
    kind: getEventType(data.event_type), fixed: data.is_fixed === true || data.is_locked === true,
    locked: data.is_locked === true, projectId: readString(data, "project_id") || undefined,
    taskId: readString(data, "task_id") || undefined, note: readString(data, "description"),
    source: record, repeats: Boolean(recurrence),
  };
  if (!recurrence) return [{ ...base, id: record.id, start, end, occurrenceDate: origin }];

  const duration = end.valueOf() - start.valueOf();
  const startClock = formatClock(start, zone, "en");
  const first = dateKey(new Date(dayStart(day, timeZone).valueOf() - duration), zone);
  const last = dateKey(new Date(dayStart(addDays(day, 1), timeZone).valueOf() - 1), zone);
  const dates: PlannedBlock[] = [];
  const weekdays = recurrence.weekdays.length ? recurrence.weekdays : [weekday(origin)];
  for (let cursor = first < origin ? origin : first; cursor <= last && cursor <= recurrence.until; cursor = addDays(cursor, 1)) {
    if (cursor !== origin && recurrence.frequency === "weekly" && !weekdays.includes(weekday(cursor))) continue;
    const exception = recurrence.exceptions?.[cursor];
    if (exception === null) continue;
    const occurrenceStart = exception ? wallDateTime(cursor, exception.start_time, zone) :
      cursor === origin ? start : wallDateTime(cursor, startClock, zone);
    const occurrenceEnd = exception ? wallDateTime(cursor, exception.end_time, zone) :
      new Date(occurrenceStart.valueOf() + duration);
    if (occurrenceEnd <= occurrenceStart) continue;
    dates.push({ ...base, id: `${record.id}:${cursor}`, start: occurrenceStart, end: occurrenceEnd, occurrenceDate: cursor });
  }
  return dates;
}

function getClassRecord(record: PlannerRecord, day: string, timeZone: string): PlannedBlock[] {
  const { data } = record;
  const startDate = readString(data, "start_date");
  const endDate = readString(data, "end_date");
  const start = readString(data, "start_time");
  const end = readString(data, "end_time");
  if (!isDateKey(startDate) || !isDateKey(endDate) || !isClock(start) || !isClock(end) || end <= start) return [];

  const zone = readString(data, "time_zone", timeZone);
  const first = dateKey(dayStart(day, timeZone), zone);
  const last = dateKey(new Date(dayStart(addDays(day, 1), timeZone).valueOf() - 1), zone);
  const dates: PlannedBlock[] = [];
  const repeats = data.repeat === true;
  const exceptions = getExceptions(data.exceptions);
  for (let cursor = first; cursor <= last; cursor = addDays(cursor, 1)) {
    if (cursor < startDate || cursor > endDate) continue;
    if (repeats ? weekday(cursor) !== data.weekday : cursor !== startDate) continue;

    const exception = exceptions[cursor];
    if (exception === null) continue;
    const begins = wallDateTime(cursor, exception?.start_time ?? start, zone);
    const ends = wallDateTime(cursor, exception?.end_time ?? end, zone);
    if (ends <= begins) continue;
    dates.push({
      id: `${record.id}:${cursor}`, title: readString(data, "title", "کلاس دانشگاه"),
      start: begins, end: ends, fixed: true, locked: true, kind: "university",
      color: readString(data, "color"), note: readString(data, "description"), source: record,
      occurrenceDate: cursor, repeats,
    });
  }
  return dates;
}

export function plannedBlocks(records: readonly PlannerRecord[], day: string, timeZone?: string): PlannedBlock[] {
  if (!isDateKey(day)) return [];
  const start = dayStart(day, timeZone);
  const end = dayStart(addDays(day, 1), timeZone);
  const zone = timeZone ?? "Asia/Tehran";
  const blocks = records.flatMap((record) => {
    if (record.kind === "event") return getEventRecord(record, day, zone);
    if (record.kind === "class") return getClassRecord(record, day, zone);
    return [];
  }).filter((record) => record.start < end && record.end > start)
    .sort((a, b) => a.start.valueOf() - b.start.valueOf());
  // Reserved study/work windows are capacity: only show the unused portion.
  const occupied = blocks
    .filter((block) => !block.source.data.reserve && !block.source.data.milestone)
    .map((block) => ({ start: +block.start, end: +block.end }));
  return blocks.flatMap((block) => {
    if (!block.source.data.reserve) return [block];
    return freeIntervals({ start: +block.start, end: +block.end }, occupied).map((slot) => ({
      ...block,
      id: block.id + ":" + slot.start,
      start: new Date(slot.start),
      end: new Date(slot.end),
    }));
  }).sort((a, b) => +a.start - +b.start);
}

export function totalPlannedSeconds(
  records: readonly PlannerRecord[], startInclusive: string, endExclusive: string, timeZone?: string, projectId?: string,
) {
  const relevant = records.filter(({ kind, data }) =>
    (kind === "event" || kind === "class") && (!projectId || data.project_id === projectId),
  );
  let seconds = 0;
  for (let day = startInclusive; day < endExclusive; day = addDays(day, 1)) {
    const start = dayStart(day, timeZone).valueOf();
    const end = dayStart(addDays(day, 1), timeZone).valueOf();
    for (const block of plannedBlocks(relevant, day, timeZone)) {
      seconds += (Math.min(end, block.end.valueOf()) - Math.max(start, block.start.valueOf())) / 1000;
    }
  }
  return seconds;
}

export interface Interval { start: number; end: number }
export interface TaskDemand {
  id: string;
  title: string;
  projectId?: string;
  seconds: number;
  dueAt?: number;
  priority: number;
  goalGap?: number;
}
export interface ProposedBlock extends Interval {
  task: TaskDemand;
  reason: "deadline" | "priority" | "goal" | "estimate";
}

export function freeIntervals(window: Interval, commitments: readonly Interval[]) {
  const busy = commitments.filter(({ start, end }) => end > start && start < window.end && end > window.start)
    .slice().sort((first, second) => first.start - second.start);
  let position = window.start;
  const free: Interval[] = [];
  for (const time of busy) {
    if (time.start > position) free.push({ start: position, end: time.start });
    position = Math.max(position, time.end);
  }
  if (position < window.end) free.push({ start: position, end: window.end });
  return free;
}

export function planTasks({
  window, commitments, tasks, breakMinutes, minimumBlockMinutes = 15, maxBlockMinutes = 90,
}: {
  window: Interval;
  commitments: readonly Interval[];
  tasks: readonly TaskDemand[];
  breakMinutes: number;
  minimumBlockMinutes?: number;
  maxBlockMinutes?: number;
}) {
  const available = freeIntervals(window, commitments);
  const capacitySeconds = available.reduce((sum, slot) => sum + (slot.end - slot.start) / 1000, 0);
  const neededSeconds = tasks.reduce((sum, task) => sum + task.seconds, 0);
  const ordered = [...tasks].sort((a, b) =>
    (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || b.priority - a.priority ||
    (b.goalGap ?? 0) - (a.goalGap ?? 0) || b.seconds - a.seconds || a.title.localeCompare(b.title, "fa"),
  );
  const remaining = new Map(ordered.map((task) => [task.id, task.seconds]));
  const proposals: ProposedBlock[] = [];
  for (const slot of available) {
    let cursor = slot.start;
    while (cursor < slot.end) {
      const space = (slot.end - cursor) / 1000;
      const task = ordered.find(({ id }) => {
        const seconds = remaining.get(id) ?? 0;
        return seconds > 0 && space >= Math.min(seconds, minimumBlockMinutes * 60);
      });
      if (!task) break;

      const seconds = Math.min(remaining.get(task.id) ?? 0, space, maxBlockMinutes * 60);
      const end = cursor + seconds * 1000;
      const reason = task.dueAt ? "deadline" : task.priority > 1 ? "priority" : task.goalGap ? "goal" : "estimate";
      proposals.push({ start: cursor, end, task, reason });
      remaining.set(task.id, (remaining.get(task.id) ?? 0) - seconds);
      cursor = end + breakMinutes * 60_000;
    }
  }
  return {
    proposals, capacitySeconds, neededSeconds,
    overloadSeconds: Math.max(neededSeconds - capacitySeconds, 0),
    remaining: ordered.map((task) => ({ task, seconds: remaining.get(task.id) ?? 0 })).filter(({ seconds }) => seconds > 0),
  };
}

export interface SchedulePreferences {
  timeZone: string;
  digits: "fa" | "en";
  start: string;
  end: string;
  rest: number;
  today: string;
}

export function schedulePreferences(records: readonly PlannerRecord[]): SchedulePreferences {
  const data = records.find(({ kind }) => kind === "settings")?.data ?? {};
  const timeZone = readString(data, "timezone", "Asia/Tehran");
  const digits = data.digits === "en" ? "en" : "fa";
  const start = readString(data, "working_start", "07:00");
  const end = readString(data, "working_end", "23:00");
  const displayTimes = isClock(start) && isClock(end) && start < end ? { start, end } : { start: "07:00", end: "23:00" };
  return { timeZone, digits, ...displayTimes, rest: Math.min(Math.max(readNumber(data, "rest_minutes", 10), 0), 120), today: todayKey(timeZone) };
}

export function formatDuration(seconds: number, digits: "fa" | "en") {
  const minutes = Math.round(seconds / 60);
  const formatter = new Intl.NumberFormat(digits === "fa" ? "fa-IR" : "en-US");
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${formatter.format(rest)} دقیقه`;
  const duration = `${formatter.format(hours)} ساعت`;
  return rest ? `${duration} و ${formatter.format(rest)} دقیقه` : duration;
}

export function visibleMinutes(date: Date, day: string, timeZone: string) {
  const key = dateKey(date, timeZone);
  if (key < day) return 0;
  if (key > day) return 1440;
  return clockMinutes(formatClock(date, timeZone, "en")) + date.getUTCSeconds() / 60;
}

export function nextClock(start: string, minutes: number) {
  return minutesClock(Math.min(clockMinutes(start) + minutes, 1439));
}
