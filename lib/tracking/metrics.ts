import { dayStart, DEFAULT_TIME_ZONE, toPersianDigits } from "@/lib/dates";
import type { TimeSession } from "./types";

export type TimeInterval = { start: number; end: number };

export function workIntervals(session: TimeSession, nowMs = Date.now()): TimeInterval[] {
  const intervals = session.segments.map((segment) => ({
    start: Date.parse(segment.started_at),
    end: segment.ended_at ? Date.parse(segment.ended_at) : nowMs,
  }));
  const pomodoro = session.pomodoro;
  if (pomodoro && session.status === "running" && intervals.length > 0) {
    const cycleStart = Date.parse(pomodoro.cycleStartedAt);
    const last = intervals.at(-1)!;
    const previous = intervals.slice(0, -1).reduce((sum, interval) => {
      return sum + Math.max(0, interval.end - Math.max(interval.start, cycleStart));
    }, 0);
    const remaining = Math.max(0, pomodoro.focusSeconds * 1000 - previous);
    last.end = Math.min(last.end, last.start + remaining);
  }
  return intervals.filter(({ start, end }) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((first, second) => first.start - second.start);
}

export function elapsedSeconds(session: TimeSession, nowMs = Date.now()) {
  if (session.manual_duration_seconds !== null) return session.manual_duration_seconds;
  return workIntervals(session, nowMs).reduce((sum, { start, end }) => sum + (end - start) / 1000, 0);
}

export function includedSeconds(
  session: TimeSession,
  from = -Infinity,
  to = Infinity,
  timezone = DEFAULT_TIME_ZONE,
  nowMs = Date.now(),
) {
  if (session.manual_duration_seconds !== null && session.local_date) {
    const instant = dayStart(session.local_date, timezone).getTime();
    return instant >= from && instant < to ? session.manual_duration_seconds : 0;
  }
  return workIntervals(session, nowMs).reduce((sum, { start, end }) => {
    return sum + Math.max(0, Math.min(end, to) - Math.max(start, from)) / 1000;
  }, 0);
}

export function pauseIntervals(session: TimeSession, nowMs = Date.now()): TimeInterval[] {
  const work = workIntervals(session, nowMs);
  const pauses: TimeInterval[] = [];
  for (let index = 0; index < work.length - 1; index++) {
    const end = work[index].end;
    const next = work[index + 1].start;
    if (next > end) pauses.push({ start: end, end: next });
  }
  const last = work.at(-1);
  const finished = session.finished_at ? Date.parse(session.finished_at) : nowMs;
  if (last && session.status !== "running" && session.source !== "manual" && finished > last.end) {
    pauses.push({ start: last.end, end: finished });
  }
  return pauses;
}

export function pomodoroRemaining(session: TimeSession, nowMs: number) {
  const pomodoro = session.pomodoro;
  if (!pomodoro) return null;
  if (pomodoro.breakStartedAt) {
    const longBreak = pomodoro.cycle % 4 === 0;
    const duration = longBreak ? pomodoro.longBreakSeconds : pomodoro.shortBreakSeconds;
    return Math.max(0, duration - (nowMs - Date.parse(pomodoro.breakStartedAt)) / 1000);
  }
  const cycleStart = Date.parse(pomodoro.cycleStartedAt);
  return Math.max(0, pomodoro.focusSeconds - includedSeconds(session, cycleStart, Infinity, DEFAULT_TIME_ZONE, nowMs));
}

export function formatDuration(seconds: number, digital = false) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  if (digital) return toPersianDigits([hours, minutes, total % 60].map((value) => String(value).padStart(2, "0")).join(":"));
  if (hours && minutes) return toPersianDigits(`${hours} ساعت و ${minutes} دقیقه`);
  if (hours) return toPersianDigits(`${hours} ساعت`);
  if (minutes) return toPersianDigits(`${minutes} دقیقه`);
  return total ? toPersianDigits(`${total} ثانیه`) : "۰ دقیقه";
}
