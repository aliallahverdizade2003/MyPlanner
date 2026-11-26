"use client";

import Link from "next/link";
import { CalendarDays, LockKeyhole, Plus, Timer } from "lucide-react";
import { useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { Badge, Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import {
  addDays, clockMinutes, dayStart, formatClock, formatJalali, isDateKey, minutesClock, normalizeDigits,
  toPersianDigits, weekday, WEEKDAYS,
} from "@/lib/dates";
import { workIntervals } from "@/lib/tracking/metrics";
import { useTracking } from "@/lib/tracking/provider";
import type { TimeSession } from "@/lib/tracking/types";
import { JalaliDateInput } from "./date-input";
import { DayPicker, EventEditor, OccurrenceEditor } from "./editors";
import { PlannerPanel } from "./planner";
import {
  eventLabels, formatDuration, plannedBlocks, readString, schedulePreferences, visibleMinutes,
  type SchedulePreferences,
} from "./model";
import styles from "./scheduling.module.css";

type Block = {
  id: string;
  title: string;
  start: Date;
  end: Date;
  color?: string;
  projectId?: string;
  fixed?: boolean;
  locked?: boolean;
  note?: string;
};

function dayLabel(day: string, prefs: SchedulePreferences) {
  const date = formatJalali(day);
  return `${WEEKDAYS[weekday(day)]}، ${prefs.digits === "fa" ? date : normalizeDigits(date)}`;
}

function timeLabel(start: Date, end: Date, prefs: SchedulePreferences) {
  return `${formatClock(start, prefs.timeZone, prefs.digits)} تا ${formatClock(end, prefs.timeZone, prefs.digits)}`;
}

function projectColor(projects: PlannerRecord[], projectId?: string) {
  const color = readString(projects.find(({ id }) => id === projectId)?.data ?? {}, "color");
  return /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
}

function actualBlocks(sessions: TimeSession[], day: string, prefs: SchedulePreferences, now: number): Block[] {
  const from = dayStart(day, prefs.timeZone).valueOf();
  const to = dayStart(addDays(day, 1), prefs.timeZone).valueOf();
  return sessions.flatMap((session) => workIntervals(session, now)
    .filter(({ start, end }) => start < to && end > from)
    .map(({ start, end }, index) => ({
      id: `${session.id}:${index}`, title: session.title, start: new Date(Math.max(from, start)), end: new Date(Math.min(to, end)),
      projectId: session.project_id, note: session.note,
    }))).sort((a, b) => a.start.valueOf() - b.start.valueOf());
}

function Timetable({
  title, blocks, day, prefs, projects, now, onSelect,
}: {
  title: string; blocks: Block[]; day: string; prefs: SchedulePreferences; projects: PlannerRecord[];
  now: number; onSelect: (id: string) => void;
}) {
  const entries = blocks.map((block) => ({
    block,
    start: visibleMinutes(block.start, day, prefs.timeZone),
    end: visibleMinutes(block.end, day, prefs.timeZone),
  }));
  const initialStart = clockMinutes(prefs.start);
  const initialEnd = clockMinutes(prefs.end);
  const from = Math.min(initialStart, ...entries.map(({ start }) => Math.floor(start / 30) * 30));
  const to = Math.max(initialEnd, ...entries.map(({ end }) => Math.ceil(end / 30) * 30));
  const hours = Array.from({ length: Math.floor((to - from) / 30) + 1 }, (_, index) => from + index * 30);
  const total = to - from;
  const offset = (minute: number) => `${100 * (minute - from) / total}%`;
  const clock = (value: number) => prefs.digits === "fa" ? toPersianDigits(minutesClock(value)) : minutesClock(value);
  const lanes: number[] = [];
  const placed = entries.map((entry, index) => {
    const found = lanes.findIndex((end) => end <= entry.start);
    const lane = found === -1 ? lanes.length : found;
    lanes[lane] = entry.end;
    const overlap = entries.some((other, position) => position !== index &&
      other.block.start < entry.block.end && other.block.end > entry.block.start);
    return { ...entry, lane, overlap };
  });
  const nowMinute = now ? visibleMinutes(new Date(now), day, prefs.timeZone) : -1;
  const conflict = placed.some((entry) => entry.overlap);
  const color = (block: Block) => block.color || projectColor(projects, block.projectId) ||
    (block.fixed ? "#318066" : title === "عملکرد واقعی" ? "#287993" : "#7363bf");
  const nowVisible = day === prefs.today && nowMinute >= from && nowMinute < to;
  return <div className="stack">
    <div className="actions"><h3>{title}</h3>
      {conflict && <Badge tone="amber">تداخل زمانی</Badge>}
      {nowVisible && <small>اکنون <bdi>{formatClock(new Date(now), prefs.timeZone, prefs.digits)}</bdi></small>}
    </div>
    <div className={styles.timelineScroll} tabIndex={0} aria-label={`محور ساعتی ${title}`}>
      <div className={styles.timeline} style={{ minWidth: `${Math.max(660, total * 1.1)}px` }}>
        <div className={styles.axis} aria-hidden="true">
          {hours.filter((minute, index) => index % 2 === 0 && minute < to - 20).map((minute) => <bdi
            className={styles.axisLabel} key={minute} style={{ insetInlineStart: offset(minute) }}>{clock(minute)}</bdi>)}
          <bdi className={`${styles.axisLabel} ${styles.endLabel}`}>{clock(to)}</bdi>
        </div>
        <div className={styles.track} style={{ height: `${Math.max(1, lanes.length) * 54 + 8}px` }}>
          <div className={styles.timedGrid} aria-hidden="true">
            {hours.map((minute, index) => <span key={minute} className={`${styles.gridLine} ${index % 2 === 0 ? styles.hourLine : ""}`}
              style={{ insetInlineStart: offset(minute) }} />)}
          </div>
          {placed.map(({ block, start, end, lane, overlap }) => <button key={block.id} type="button" className={styles.timelineBlock}
            onClick={() => onSelect(block.id)} data-conflict={overlap} title={`${block.title} · ${timeLabel(block.start, block.end, prefs)}`}
            style={{
              "--block-color": color(block), insetInlineStart: offset(start), inlineSize: `${100 * Math.max(end - start, 1) / total}%`,
              insetBlockStart: `${lane * 54 + 4}px`, blockSize: "48px",
            } as CSSProperties}>
            <strong>{block.title}</strong><small>{timeLabel(block.start, block.end, prefs)}</small>
          </button>)}
          {nowVisible && <span className={styles.nowLine} aria-hidden="true" style={{ insetInlineStart: offset(nowMinute) }} />}
        </div>
      </div>
    </div>
    <ol className={styles.mobileTimeline} aria-label={title}>
      {placed.map(({ block, overlap }) => <li key={block.id}>
        <span><bdi>{formatClock(block.start, prefs.timeZone, prefs.digits)}</bdi><br /><bdi>{formatClock(block.end, prefs.timeZone, prefs.digits)}</bdi></span>
        <button type="button" onClick={() => onSelect(block.id)} className={styles.timelineBlock} data-conflict={overlap}
          style={{ "--block-color": color(block) } as CSSProperties}>
          <strong>{block.title}</strong><small>{overlap ? "تداخل زمانی" : block.locked ? "قفل‌شده" : block.fixed ? "ثابت" : "جزئیات"}</small>
        </button>
      </li>)}
    </ol>
  </div>;
}

function TransferTasks({ day, prefs }: { day: string; prefs: SchedulePreferences }) {
  const { records, saveMany } = useData();
  const tasks = records.filter(({ kind, data }) => {
    const scheduled = readString(data, "scheduled_date");
    return kind === "task" && data.status !== "done" && data.status !== "cancelled" && scheduled && scheduled <= day;
  });
  const [selected, setSelected] = useState("");
  const [target, setTarget] = useState(addDays(day, 1));
  const [mode, setMode] = useState("tomorrow");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const task = tasks.find(({ id }) => id === selected);

  async function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!task) return;
    const original = readString(task.data, "scheduled_date");
    const next = mode === "inbox" ? undefined : mode === "tomorrow" ? addDays(day, 1) : target;
    if (next === original) return setResult("تاریخ جدید با تاریخ فعلی یکسان است.");
    const obsolete = plannedBlocks(records, original, prefs.timeZone)
      .filter((block) => block.taskId === task.id && block.source.data.source === "planner" && !block.fixed && !block.locked && !block.repeats)
      .map(({ source }) => source.id);
    setBusy(true);
    setResult("");
    try {
      await saveMany([{ kind: "task", id: task.id, data: {
        ...task.data, status: mode === "inbox" ? "inbox" : task.data.status === "inbox" ? "todo" : task.data.status, scheduled_date: next,
      } }], [...new Set(obsolete)]);
      setSelected("");
      setResult("کار منتقل شد.");
    } catch (issue) {
      setResult(issue instanceof Error ? issue.message : "انتقال انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  if (!tasks.length && !result) return null;
  return <Panel className="stack">
    <h2>کارهای عقب‌افتاده یا ناتمام</h2>
    {tasks.length > 0 && <form className="stack" onSubmit={transfer}>
      <div className="form-grid">
        <Field label="کار"><select required value={selected} onChange={(event) => setSelected(event.target.value)}>
          <option value="">انتخاب کنید</option>
          {tasks.map(({ id, data }) => <option key={id} value={id}>{readString(data, "title")}</option>)}
        </select></Field>
        <Field label="انتقال به"><select value={mode} onChange={(event) => setMode(event.target.value)}>
          <option value="tomorrow">روز بعد</option><option value="date">تاریخ دیگر</option><option value="inbox">صندوق ورودی</option>
        </select></Field>
        {mode === "date" && <Field label="تاریخ جدید"><JalaliDateInput value={target} onChange={setTarget} digits={prefs.digits} required /></Field>}
      </div>
      <p className="muted">بلوک‌های خودکار انعطاف‌پذیرِ تاریخ پیشین برداشته می‌شوند. جلسات زمانی و رویدادهای دستی حفظ می‌شوند.</p>
      <Button type="submit" disabled={!task || busy}>انتقال کار</Button>
    </form>}
    {result && <p role="status" className="notice">{result}</p>}
  </Panel>;
}

export function SchedulePage({ initialDate, initialTemplate }: { initialDate?: string; initialTemplate?: string }) {
  const { records, loading, remove } = useData();
  const { sessions, nowMs, busy: timerBusy, error: timerError, online, act } = useTracking();
  const prefs = schedulePreferences(records);
  const [chosenDay, setChosenDay] = useState<{ from?: string; value: string }>();
  const day = chosenDay && chosenDay.from === initialDate ? chosenDay.value : isDateKey(initialDate) ? initialDate : prefs.today;
  const [view, setView] = useState<"planned" | "actual" | "both">("planned");
  const [editing, setEditing] = useState<{ record?: PlannerRecord }>();
  const [planning, setPlanning] = useState(Boolean(initialTemplate));
  const [selectedPlan, setSelectedPlan] = useState<string>();
  const [selectedActual, setSelectedActual] = useState<string>();
  const [one, setOne] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const blocks = useMemo(() => plannedBlocks(records, day, prefs.timeZone), [day, prefs.timeZone, records]);
  const actual = actualBlocks(sessions, day, prefs, nowMs || Date.now());
  const projects = records.filter(({ kind }) => kind === "project");
  const planned = blocks.find(({ id }) => id === selectedPlan);
  const real = actual.find(({ id }) => id === selectedActual);
  const planProject = projects.find(({ id }) => id === planned?.projectId);
  const untimed = sessions.filter((session) => session.local_date === day && session.manual_duration_seconds !== null);

  function choose(next: string) {
    setChosenDay({ from: initialDate, value: next });
    setSelectedPlan(undefined);
    setSelectedActual(undefined);
    setEditing(undefined);
    setPlanning(false);
    setError("");
    setResult("");
  }

  function showPlan(id: string) {
    setSelectedPlan(id); setSelectedActual(undefined); setOne(false); setDeleting(false); setError(""); setResult("");
  }

  async function erase(id: string) {
    setBusy(true);
    try {
      await remove(id);
      setSelectedPlan(undefined);
      setDeleting(false);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "حذف انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="stack">
    <PageHeader title="برنامه روز" description={dayLabel(day, prefs)} actions={<div className="actions">
      <Link className="button btn-secondary" href="/tasks">افزودن کار</Link>
      <Button variant="secondary" onClick={() => { setEditing({}); setPlanning(false); }}><Plus size={17} /> افزودن رویداد</Button>
      <Button onClick={() => { setPlanning(true); setEditing(undefined); }}>برنامه‌ریزی روز</Button>
    </div>} />
    {editing && <EventEditor key={editing.record?.id ?? day} record={editing.record} initialDay={day} prefs={prefs} onClose={() => setEditing(undefined)} />}
    {planning && <PlannerPanel key={day + (initialTemplate ?? "")} day={day} prefs={prefs} sessions={sessions} initialTemplate={initialTemplate} onClose={() => setPlanning(false)} />}
    <Panel className="stack">
      <DayPicker value={day} prefs={prefs} onChange={choose} />
      <div className="actions" role="group" aria-label="نمای جدول">
        <Button variant={view === "planned" ? "default" : "secondary"} aria-pressed={view === "planned"} onClick={() => setView("planned")}>برنامه</Button>
        <Button variant={view === "actual" ? "default" : "secondary"} aria-pressed={view === "actual"} onClick={() => setView("actual")}>عملکرد واقعی</Button>
        <Button variant={view === "both" ? "default" : "secondary"} aria-pressed={view === "both"} onClick={() => setView("both")}>مقایسه</Button>
      </div>
      {loading && <p role="status">در حال دریافت برنامه…</p>}
      {view !== "actual" && <>
        <Timetable title="برنامه ثبت‌شده" day={day} blocks={blocks} prefs={prefs} projects={projects} now={nowMs} onSelect={showPlan} />
        {!blocks.length && !loading && <EmptyState icon={CalendarDays}
          title={day === prefs.today ? "برای امروز هنوز برنامه‌ای ثبت نشده است." : "برای این روز هنوز برنامه‌ای ثبت نشده است."} />}
      </>}
      {view !== "planned" && <>
        <Timetable title="عملکرد واقعی" day={day} blocks={actual} prefs={prefs} projects={projects} now={nowMs} onSelect={(id) => { setSelectedActual(id); setSelectedPlan(undefined); }} />
        {untimed.length > 0 && <div><h3>ثبت‌های بدون ساعت دقیق</h3><ul className={styles.blockList}>{untimed.map((session) =>
          <li key={session.id}><strong>{session.title}</strong><span>{formatDuration(session.manual_duration_seconds ?? 0, prefs.digits)}</span></li>)}</ul></div>}
        {!actual.length && !untimed.length && !loading && <EmptyState icon={Timer} title="فعالیتی در این روز ثبت نشده است." />}
      </>}
    </Panel>
    {planned && <Panel className="stack" aria-label="جزئیات بلوک برنامه">
      <div className="line"><h2>{planned.title}</h2><Button variant="ghost" size="sm" onClick={() => setSelectedPlan(undefined)}>بستن</Button></div>
      <div className={styles.summary}>
        <span><small>نوع</small>{eventLabels[planned.kind]}</span>
        <span><small>تاریخ</small>{dayLabel(day, prefs)}</span>
        <span><small>ساعت</small>{timeLabel(planned.start, planned.end, prefs)}</span>
        <span><small>مدت</small>{formatDuration((planned.end.valueOf() - planned.start.valueOf()) / 1000, prefs.digits)}</span>
        {planProject && <span><small>پروژه</small>{readString(planProject.data, "title")}</span>}
      </div>
      {planned.note && <p>{planned.note}</p>}
      <div className="actions">
        {planned.locked && <Badge><LockKeyhole size={13} /> قفل‌شده</Badge>}
        {planned.fixed && <Badge>ساعت ثابت</Badge>}
        {planned.source.kind === "event" ? <Button variant="secondary" onClick={() => {
          setEditing({ record: planned.source }); setPlanning(false);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}>ویرایش {planned.repeats ? "سری" : "رویداد"}</Button> : <Link className="button btn-secondary" href="/university">مدیریت سری کلاس</Link>}
        {planned.repeats && <Button variant="secondary" onClick={() => setOne(true)}>تغییر این جلسه</Button>}
        {planned.source.kind === "event" && <Button variant="danger" onClick={() => setDeleting(true)}>{planned.repeats ? "حذف سری" : "حذف رویداد"}</Button>}
        {planned.projectId && planProject?.data.status !== "archived" && <Button disabled={!online || timerBusy}
          onClick={async () => {
            if (!planned.projectId) return;
            setResult("");
            const started = await act({ action: "start", projectId: planned.projectId, taskId: planned.taskId, title: planned.title });
            if (started) setResult("تایمر پروژه شروع شد.");
          }}>شروع تایمر</Button>}
      </div>
      {one && <OccurrenceEditor block={planned} prefs={prefs} onClose={() => setOne(false)} />}
      {deleting && <div className="notice" role="alert">
        <p>{planned.repeats ? "حذف همه جلسه‌های این سری را تأیید می‌کنید؟" : "حذف این رویداد را تأیید می‌کنید؟"}</p>
        <div className="actions"><Button variant="danger" disabled={busy} onClick={() => { void erase(planned.source.id); }}>تأیید حذف</Button>
          <Button variant="ghost" onClick={() => setDeleting(false)}>انصراف</Button></div>
      </div>}
      {(result || error || timerError) && <p role="status" className="notice">{result || error || timerError}</p>}
    </Panel>}
    {real && <Panel className="stack">
      <div className="line"><h2>{real.title}</h2><Button variant="ghost" onClick={() => setSelectedActual(undefined)}>بستن</Button></div>
      <p>{timeLabel(real.start, real.end, prefs)} · {formatDuration((real.end.valueOf() - real.start.valueOf()) / 1000, prefs.digits)}</p>
      {real.note && <p>{real.note}</p>}
      <Link className="text-link" href="/timers">تاریخچه و ویرایش زمان</Link>
    </Panel>}
    <TransferTasks key={day} day={day} prefs={prefs} />
  </div>;
}
