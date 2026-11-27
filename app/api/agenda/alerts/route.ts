import { NextResponse } from "next/server";
import { database } from "@/lib/local/store";
import type { PlannerRecord } from "@/lib/data/types";
import { plannedBlocks } from "@/features/scheduling/model";
import { todayKey, formatClock } from "@/lib/dates";
import { outcomes } from "@/features/agenda/engine";
import { ZONE } from "@/features/agenda/term";

export const dynamic = "force-dynamic";
export async function GET() {
  const db = await database();
  const prefs = (
    await db.query<PlannerRecord>(
      "select data from planner_records where kind='settings' and deleted_at is null",
    )
  ).rows[0]?.data;
  const available = process.env.MYPLANNER_NATIVE === "1";
  const respond = (alerts: { key: string; message: string }[]) =>
    NextResponse.json(
      { available, alerts },
      { headers: { "Cache-Control": "no-store" } },
    );
  if (
    !available ||
    !prefs?.desktop_reminders ||
    prefs.reminders_enabled === false
  )
    return respond([]);
  const rows = (
    await db.query<PlannerRecord>(
      "select id,kind,data from planner_records where kind in ('event','class') and deleted_at is null",
    )
  ).rows;
  const now = Date.now(),
    blocks = plannedBlocks(rows, todayKey(ZONE), ZONE);
  const active = blocks
    .filter(
      (b) =>
        +b.start <= now &&
        (b.source.data.milestone ? now - +b.start < 30000 : +b.end > now),
    )
    .at(-1);
  if (!active) return respond([]);
  const key =
    active.occurrenceDate +
    (active.source.data.reserve
      ? "_" + formatClock(active.start, ZONE, "en")
      : "");
  if (outcomes(active.source)[key]) return respond([]);
  const timer = (
    await db.query<{ id: string; started_at: string; task_id: string | null }>(
      "select id,started_at,task_id from planner_time_sessions where status='running' and deleted_at is null limit 1",
    )
  ).rows[0];
  const previous =
    timer &&
    Date.parse(timer.started_at) < +active.start &&
    (!active.taskId || active.taskId !== timer.task_id);
  return respond([
    {
      key:
        active.id +
        ":" +
        active.start.toISOString() +
        (previous ? ":" + timer.id : ""),
      message:
        "اکنون وقت " +
        active.title +
        " است." +
        (previous ? " تایمر کار قبلی هنوز روشن است." : ""),
    },
  ]);
}
