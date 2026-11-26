"use client";

import { CalendarClock, Clock3, History, Plus, Timer } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { useData } from "@/lib/data/provider";
import {
  addDays, dayStart, formatClock, formatJalali, monthStart, nextMonthStart, todayKey, wallDateTime, weekStart,
} from "@/lib/dates";
import { elapsedSeconds, formatDuration, includedSeconds, pauseIntervals, workIntervals } from "@/lib/tracking/metrics";
import { useTracking } from "@/lib/tracking/provider";
import type { ManualTime, TimeSession } from "@/lib/tracking/types";
import {
  formNumber, formTags, formText, getTitle, RecordOptions, sourceLabels, TextOptions, useTrackingPreferences,
} from "./shared";
import { ActiveTimerPanel, SessionDetailsForm, StartTimerForm } from "./timer-controls";

function ManualForm({ session, onClose }: { session?: TimeSession; onClose: () => void }) {
  const { records } = useData();
  const { act, busy, online } = useTracking();
  const { digits, timeZone } = useTrackingPreferences();
  const [mode, setMode] = useState(session?.started_at ? "exact" : "duration");
  const [date, setDate] = useState(session?.local_date ?? todayKey(timeZone));
  const [project, setProject] = useState(session?.project_id ?? "");
  const [error, setError] = useState("");
  const projects = records.filter((row) => row.kind === "project");
  const selectedProject = project || projects[0]?.id || "";
  const tasks = records.filter((row) => row.kind === "task" && row.data.project_id === selectedProject);
  const priorStart = session?.started_at ? formatClock(new Date(session.started_at), timeZone, "en") : "";
  const priorEnd = session?.finished_at ? formatClock(new Date(session.finished_at), timeZone, "en") : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!selectedProject || !date) return setError("پروژه و تاریخ فعالیت را مشخص کنید.");
    const data = new FormData(event.currentTarget);
    const manual: ManualTime = {
      projectId: selectedProject, taskId: formText(data, "task") || undefined, localDate: date,
      title: formText(data, "title"), note: formText(data, "note"), tags: formTags(data),
    };
    if (mode === "exact") {
      const start = formText(data, "start");
      const end = formText(data, "end");
      if (!start || !end || start === end) return setError("ساعت آغاز و پایان باید معتبر و متفاوت باشند.");
      manual.startedAt = wallDateTime(date, start, timeZone).toISOString();
      manual.endedAt = wallDateTime(end < start ? addDays(date, 1) : date, end, timeZone).toISOString();
    } else {
      const duration = Math.round(formNumber(data, "minutes") * 60);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) return setError("مدت باید بیشتر از صفر و حداکثر ۲۴ ساعت باشد.");
      manual.durationSeconds = duration;
    }
    const ok = session ? await act({ ...manual, action: "edit", sessionId: session.id }) : await act({ ...manual, action: "manual" });
    if (ok) onClose();
  }

  if (!projects.length) return <Panel><EmptyState title="برای ثبت زمان ابتدا یک پروژه ایجاد کنید." /></Panel>;
  return (
    <Panel className="stack">
      <h2>{session ? "ویرایش ثبت دستی" : "ثبت دستی زمان"}</h2>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="پروژه"><select value={selectedProject} onChange={(event) => setProject(event.target.value)} required><RecordOptions options={projects} /></select></Field>
          <Field label="کار مرتبط"><select name="task" key={selectedProject} defaultValue={session?.task_id ?? ""}>
            <option value="">بدون کار مرتبط</option><RecordOptions options={tasks} />
          </select></Field>
          <Field label="تاریخ فعالیت"><JalaliDateInput value={date} onChange={setDate} required digits={digits} /></Field>
          <Field label="روش ثبت"><select value={mode} onChange={(event) => setMode(event.target.value)}><option value="duration">فقط مدت</option><option value="exact">با ساعت شروع و پایان</option></select></Field>
          {mode === "duration" ? (
            <Field label="مدت به دقیقه"><input name="minutes" inputMode="decimal" dir="ltr" required defaultValue={session?.manual_duration_seconds ? session.manual_duration_seconds / 60 : ""} /></Field>
          ) : (
            <>
              <Field label="ساعت شروع"><input name="start" type="time" required dir="ltr" defaultValue={priorStart} /></Field>
              <Field label="ساعت پایان" hint="اگر قبل از شروع باشد، پایان در روز بعد حساب می‌شود."><input name="end" type="time" required dir="ltr" defaultValue={priorEnd} /></Field>
            </>
          )}
          <Field label="عنوان فعالیت"><input name="title" maxLength={200} defaultValue={session?.title} /></Field>
          <Field label="برچسب‌ها" hint="با ویرگول جدا کنید."><input name="tags" defaultValue={session?.tags.join("، ")} /></Field>
          <Field label="توضیحات"><textarea name="note" maxLength={5000} defaultValue={session?.note} /></Field>
        </div>
        {error && <p role="alert" className="danger-text">{error}</p>}
        <div className="actions"><Button disabled={busy || (!!session && !online)}>{online ? "ذخیرهٔ زمان" : "افزودن به صف همگام‌سازی"}</Button>
          <Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
      </form>
    </Panel>
  );
}

function HistoryPanel({ initialProject }: { initialProject: string }) {
  const { sessions, busy, online, act } = useTracking();
  const { records } = useData();
  const { digits, timeZone, formatNumber } = useTrackingPreferences();
  const [editor, setEditor] = useState<string | null>(null);
  const [project, setProject] = useState(initialProject);
  const [source, setSource] = useState("");
  const [range, setRange] = useState("all");
  const [date, setDate] = useState(() => todayKey(timeZone));
  const [tag, setTag] = useState("");
  const [search, setSearch] = useState("");
  const projects = records.filter((row) => row.kind === "project");
  const tasks = records.filter((row) => row.kind === "task");
  const fromDate = range === "day" ? date : range === "week" ? weekStart(date) : monthStart(date);
  const toDate = range === "day" ? addDays(date, 1) : range === "week" ? addDays(fromDate, 7) : nextMonthStart(date);
  const from = range === "all" ? -Infinity : dayStart(fromDate, timeZone).getTime();
  const to = range === "all" ? Infinity : dayStart(toDate, timeZone).getTime();
  const visible = sessions.filter((item) => (
    (!project || item.project_id === project) && (!source || item.source === source)
    && (!tag.trim() || item.tags.some((value) => value.toLowerCase().includes(tag.trim().toLowerCase())))
    && (!search.trim() || [item.title, item.note].some((value) => value.toLowerCase().includes(search.trim().toLowerCase())))
    && (range === "all" || includedSeconds(item, from, to, timeZone) > 0)
  )).sort((a, b) => (b.started_at ?? b.local_date ?? b.created_at).localeCompare(a.started_at ?? a.local_date ?? a.created_at));
  const selected = sessions.find((item) => item.id === editor);

  return (
    <div className="stack">
      {selected && (selected.source === "manual" && projects.some(({ id }) => id === selected.project_id)
        ? <ManualForm session={selected} key={selected.id} onClose={() => setEditor(null)} />
        : <SessionDetailsForm session={selected} key={selected.id} onClose={() => setEditor(null)} />)}
      {sessions.length > 0 && <Panel className="form-grid">
        <Field label="دوره"><select value={range} onChange={(event) => setRange(event.target.value)}>
          <option value="all">کل تاریخچه</option><option value="day">روز</option><option value="week">هفته</option><option value="month">ماه</option>
        </select></Field>
        {range !== "all" && <Field label="تاریخ مرجع"><JalaliDateInput value={date} onChange={(next) => { if (next) setDate(next); }} digits={digits} required /></Field>}
        <Field label="پروژه"><select value={project} onChange={(event) => setProject(event.target.value)}><option value="">همه</option><RecordOptions options={projects} /></select></Field>
        <Field label="نوع ثبت"><select value={source} onChange={(event) => setSource(event.target.value)}><option value="">همه</option><TextOptions options={sourceLabels} /></select></Field>
        <Field label="برچسب"><input value={tag} onChange={(event) => setTag(event.target.value)} /></Field>
        <Field label="جست‌وجوی عنوان یا توضیح"><input value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
      </Panel>}
      {visible.length === 0 ? <Panel><EmptyState icon={History} title={sessions.length ? "جلسه‌ای با این فیلتر پیدا نشد." : "هنوز جلسه‌ای ثبت نکرده‌اید."} /></Panel> : (
        <Panel className="table-wrap">
          <table>
            <caption className="sr-only">جلسه‌های ثبت‌شده</caption>
            <thead><tr><th>فعالیت</th><th>تاریخ و ساعت</th><th>مدت در دوره</th><th>نوع ثبت</th><th>عملیات</th></tr></thead>
            <tbody>{visible.map((session) => {
              const projectName = getTitle(projects.find(({ id }) => id === session.project_id), "پروژهٔ حذف‌شده");
              const taskName = session.task_id ? getTitle(tasks.find(({ id }) => id === session.task_id), "کارِ حذف‌شده") : "";
              return <tr key={session.id}>
                <td><strong>{session.title || projectName}</strong><br /><small className="muted">{[session.title && projectName, taskName, session.note].filter(Boolean).join(" · ")}</small>
                  {session.tags.length > 0 && <div className="tracking-summary">{session.tags.map((value, index) => <Badge key={index}>{value}</Badge>)}</div>}
                </td>
                <td>{formatNumber(formatJalali(session.started_at ?? session.local_date ?? session.created_at, timeZone))}
                  <br /><small className="muted">{session.started_at && session.finished_at
                    ? <bdi>{formatClock(new Date(session.started_at), timeZone, digits)} تا {formatClock(new Date(session.finished_at), timeZone, digits)}</bdi>
                    : "بدون ساعت دقیق"}</small>
                </td>
                <td>{formatNumber(formatDuration(includedSeconds(session, from, to, timeZone)))}</td>
                <td>{sourceLabels[session.source]}</td>
                <td><div className="actions">
                  <Button size="sm" variant="outline" onClick={() => setEditor(session.id)}>ویرایش</Button>
                  <Button size="sm" variant="ghost" disabled={busy || !online} onClick={() => {
                    if (window.confirm("این جلسه از تاریخچه و گزارش‌ها حذف شود؟")) void act({ action: "delete", sessionId: session.id });
                  }}>حذف</Button>
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}

function TimelinePanel() {
  const { sessions, timer, nowMs } = useTracking();
  const { records } = useData();
  const { digits, timeZone, formatNumber } = useTrackingPreferences();
  const [date, setDate] = useState(() => todayKey(timeZone));
  const start = dayStart(date, timeZone).getTime();
  const end = dayStart(addDays(date, 1), timeZone).getTime();
  const projectName = (session: TimeSession) => getTitle(records.find(({ id }) => id === session.project_id), "پروژهٔ حذف‌شده");
  const all = timer ? [...sessions, timer] : sessions;
  const ranges = all.flatMap((session) => [
    ...workIntervals(session, nowMs).map((interval) => ({ ...interval, label: session.title || projectName(session), kind: "work" })),
    ...pauseIntervals(session, nowMs).map((interval) => ({ ...interval, label: `استراحت · ${projectName(session)}`, kind: "break" })),
  ].filter((interval) => interval.start < end && interval.end > start)
    .map((interval) => ({ ...interval, start: Math.max(start, interval.start), end: Math.min(end, interval.end), id: session.id })))
    .sort((first, second) => first.start - second.start);
  const durations = sessions.filter((session) => session.local_date === date && session.manual_duration_seconds !== null);

  return (
    <div className="stack">
      <Panel className="form-grid"><Field label="تاریخ خط زمانی"><JalaliDateInput value={date} onChange={(next) => { if (next) setDate(next); }} digits={digits} required /></Field></Panel>
      <Panel className="stack">
        <h2>فعالیت‌های ساعت‌دار</h2>
        {ranges.length ? <ol className="tracking-timeline">{ranges.map((range, index) => (
          <li key={`${range.id}:${index}`} className={range.kind === "break" ? "tracking-break" : undefined}>
            <span dir="ltr">{formatClock(new Date(range.start), timeZone, digits)} – {formatClock(new Date(range.end), timeZone, digits)}</span>
            <strong>{range.label}</strong>
          </li>
        ))}</ol> : <EmptyState icon={CalendarClock} title="فعالیت ساعت‌داری برای این روز ثبت نشده است." />}
      </Panel>
      <Panel className="stack">
        <h2>فعالیت‌های بدون ساعت دقیق</h2>
        {durations.length ? durations.map((session) => <p key={session.id}>{session.title || projectName(session)} · {formatNumber(formatDuration(elapsedSeconds(session)))}</p>)
          : <small className="muted">فعلاً فعالیتی ثبت نشده است.</small>}
      </Panel>
    </div>
  );
}

const tabs = [
  { id: "timer", label: "تایمرها", icon: Timer }, { id: "manual", label: "ثبت دستی", icon: Plus },
  { id: "history", label: "تاریخچه", icon: History }, { id: "timeline", label: "خط زمانی", icon: Clock3 },
] as const;

export function TimersPage({ initialManual = false, initialProject = "" }: { initialManual?: boolean; initialProject?: string }) {
  const { error, online, pending } = useTracking();
  const { formatNumber } = useTrackingPreferences();
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>(initialManual ? "manual" : initialProject ? "history" : "timer");

  return (
    <div className="stack">
      <PageHeader title="ثبت زمان" description="تایمر پروژه‌ها، فعالیت‌های دستی و سوابق زمانی را مدیریت کنید."
        actions={<Button onClick={() => setTab("manual")}><Plus size={18} /> ثبت دستی زمان</Button>} />
      <nav className="actions tracking-tabs" aria-label="بخش‌های ثبت زمان">{tabs.map(({ id, label, icon: Icon }) => (
        <Button key={id} size="sm" variant={tab === id ? "secondary" : "ghost"} aria-pressed={tab === id} onClick={() => setTab(id)}>
          <Icon size={16} /> {label}
        </Button>
      ))}</nav>
      {!online && <p className="notice">آفلاین هستید. ثبت دستی جدید در صف می‌ماند و کنترل تایمر تا اتصال دوباره در دسترس نیست.</p>}
      {pending > 0 && <p role="status" className="notice">{formatNumber(pending)} ثبت دستی در صف همگام‌سازی است.</p>}
      {error && <p role="alert" className="notice">{error}</p>}
      {tab === "timer" && <><ActiveTimerPanel /><StartTimerForm /></>}
      {tab === "manual" && <ManualForm onClose={() => setTab("history")} />}
      {tab === "history" && <HistoryPanel initialProject={initialProject} />}
      {tab === "timeline" && <TimelinePanel />}
    </div>
  );
}
