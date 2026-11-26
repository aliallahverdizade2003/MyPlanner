"use client";

import { Pause, Play, Square, Timer } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button, EmptyState, Field, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import { addDays, dayStart, todayKey, weekStart } from "@/lib/dates";
import { elapsedSeconds, formatDuration, includedSeconds, pomodoroRemaining } from "@/lib/tracking/metrics";
import { useTracking } from "@/lib/tracking/provider";
import type { TimeSession } from "@/lib/tracking/types";
import { formNumber, formTags, formText, getTitle, RecordOptions, useTrackingPreferences } from "./shared";

export function StartTimerForm({ focus = false }: { focus?: boolean }) {
  const { records } = useData();
  const { timer, busy, online, act } = useTracking();
  const [projectId, setProjectId] = useState("");
  const [mode, setMode] = useState(focus ? "pomodoro" : "timer");
  const [error, setError] = useState("");
  const projects = records.filter((record) => record.kind === "project" && record.data.status !== "archived");
  const selectedProject = projectId || projects[0]?.id || "";
  const tasks = records.filter((record) => record.kind === "task" && record.data.project_id === selectedProject
    && record.data.status !== "cancelled" && record.data.status !== "done");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const taskId = formText(data, "task") || undefined;
    const title = formText(data, "title");
    setError("");
    let pomodoro;
    if (mode === "pomodoro") {
      const focusMinutes = formNumber(data, "focus");
      const shortMinutes = formNumber(data, "short");
      const longMinutes = formNumber(data, "long");
      const cycles = formNumber(data, "cycles");
      if (![focusMinutes, shortMinutes, longMinutes, cycles].every(Number.isInteger)
        || focusMinutes < 1 || focusMinutes > 180 || shortMinutes < 1 || shortMinutes > 60
        || longMinutes < 1 || longMinutes > 180 || cycles < 1 || cycles > 24) {
        setError("مقادیر پومودورو باید اعداد معتبر در محدودهٔ فرم باشند.");
        return;
      }
      pomodoro = { focusSeconds: focusMinutes * 60, shortBreakSeconds: shortMinutes * 60, longBreakSeconds: longMinutes * 60, cycles };
    }
    await act({ action: "start", projectId: selectedProject, taskId, title, note: formText(data, "note"), tags: formTags(data), pomodoro });
  }

  if (projects.length === 0) return <Panel><EmptyState icon={Timer} title="برای شروع تایمر یک پروژه ایجاد کنید." /></Panel>;

  return (
    <Panel className="stack">
      <h2>{timer ? "تغییر تایمر پروژه" : "شروع تایمر"}</h2>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="پروژه"><select required value={selectedProject} onChange={(event) => setProjectId(event.target.value)}><RecordOptions options={projects} /></select></Field>
          <Field label="کار مرتبط"><select name="task" key={selectedProject}><option value="">بدون کار مرتبط</option><RecordOptions options={tasks} /></select></Field>
          <Field label="روش ثبت"><select value={mode} onChange={(event) => setMode(event.target.value)}><option value="timer">تایمر معمولی</option><option value="pomodoro">پومودورو</option></select></Field>
          <Field label="عنوان فعالیت"><input name="title" maxLength={200} /></Field>
          {mode === "pomodoro" && (
            <>
              <Field label="تمرکز به دقیقه"><input name="focus" type="number" min={1} max={180} defaultValue={25} required /></Field>
              <Field label="استراحت کوتاه به دقیقه"><input name="short" type="number" min={1} max={60} defaultValue={5} required /></Field>
              <Field label="استراحت بلند به دقیقه"><input name="long" type="number" min={1} max={180} defaultValue={15} required /></Field>
              <Field label="تعداد چرخه‌ها"><input name="cycles" type="number" min={1} max={24} defaultValue={4} required /></Field>
            </>
          )}
          {!focus && <Field label="برچسب‌ها" hint="با ویرگول جدا کنید."><input name="tags" /></Field>}
          <Field label="یادداشت"><textarea name="note" maxLength={5000} /></Field>
        </div>
        {mode === "pomodoro" && <small className="muted">پس از هر چهار چرخه، در صورت باقی‌ماندن چرخه، استراحت بلند اجرا می‌شود. تغییر چرخه هنگام دسترسی به برنامه همگام می‌شود.</small>}
        {error && <p role="alert" className="danger-text">{error}</p>}
        <div className="actions"><Button disabled={busy || !online || !selectedProject}><Play size={17} /> {timer ? "تعویض تایمر" : "شروع"}</Button></div>
      </form>
    </Panel>
  );
}

export function ActiveTimerPanel({ focus = false }: { focus?: boolean }) {
  const { records } = useData();
  const { timer, sessions, nowMs, act, busy, online, loading } = useTracking();
  const { timeZone, formatNumber } = useTrackingPreferences();
  const [noteOpen, setNoteOpen] = useState(false);
  if (!timer) return <Panel><EmptyState icon={Timer} title={loading ? "در حال دریافت وضعیت تایمر…" : "تایمر فعالی ندارید."} /></Panel>;

  const project = records.find(({ id }) => id === timer.project_id);
  const task = records.find(({ id }) => id === timer.task_id);
  const paused = timer.status === "paused";
  const inBreak = !!timer.pomodoro?.breakStartedAt;
  const pomodoroSeconds = pomodoroRemaining(timer, nowMs);
  const today = todayKey(timeZone);
  const week = weekStart(today);
  const forProject = [...sessions.filter(({ project_id }) => project_id === timer.project_id), timer];
  const inPeriod = (start: string, end: string) => forProject.reduce((sum, session) => {
    return sum + includedSeconds(session, dayStart(start, timeZone).getTime(), dayStart(end, timeZone).getTime(), timeZone, nowMs);
  }, 0);

  function note(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (timer) void act({ action: "details", sessionId: timer.id, note: formText(new FormData(event.currentTarget), "note") })
      .then((ok) => { if (ok) setNoteOpen(false); });
  }

  return (
    <Panel className={`tracking-active stack${focus ? " tracking-active-focus" : ""}`}>
      <div className="tracking-summary">
        <Badge tone={paused ? "amber" : "green"}><span aria-live="polite">{inBreak ? "استراحت پومودورو" : paused ? "مکث" : "در حال ثبت"}</span></Badge>
        {timer.pomodoro && <Badge>چرخهٔ {formatNumber(timer.pomodoro.cycle)} از {formatNumber(timer.pomodoro.cycles)}</Badge>}
      </div>
      <h2>{getTitle(project, "پروژهٔ حذف‌شده")}</h2>
      {(task || timer.title) && <p>{timer.title || getTitle(task)}</p>}
      <div className="tracking-clock" dir="ltr" aria-label={pomodoroSeconds === null ? "زمان ثبت‌شده" : "زمان باقی‌ماندهٔ چرخه"} role="timer">
        {formatNumber(formatDuration(pomodoroSeconds ?? elapsedSeconds(timer, nowMs), true))}
      </div>
      {!focus && <div className="tracking-summary muted">
        <span>امروز {formatNumber(formatDuration(inPeriod(today, addDays(today, 1))))}</span>
        <span>هفتهٔ جاری {formatNumber(formatDuration(inPeriod(week, addDays(week, 7))))}</span>
      </div>}
      {!online && <small className="muted">وضعیت نمایش‌داده‌شده آخرین وضعیت ذخیره‌شده است. برای کنترل تایمر به اینترنت وصل شوید.</small>}
      <div className="actions">
        <Button variant="secondary" disabled={!online || busy}
          onClick={() => void act({ action: inBreak ? "pomodoro-next" : paused ? "resume" : "pause", sessionId: timer.id })}>
          {paused ? <Play size={17} /> : <Pause size={17} />}
          {inBreak ? "شروع چرخهٔ بعد" : paused ? "ادامه" : "مکث"}
        </Button>
        <Button variant="danger" disabled={!online || busy} onClick={() => void act({ action: "stop", sessionId: timer.id })}><Square size={17} /> پایان</Button>
        <Button variant="ghost" disabled={!online || busy} onClick={() => setNoteOpen(!noteOpen)}>{noteOpen ? "بستن یادداشت" : "یادداشت سریع"}</Button>
      </div>
      {timer.note && !noteOpen && <p className="muted">{timer.note}</p>}
      {noteOpen && <form className="stack" key={timer.id} onSubmit={note}>
        <Field label="یادداشت"><textarea name="note" defaultValue={timer.note} maxLength={5000} /></Field>
        <div><Button disabled={!online || busy}>ذخیرهٔ یادداشت</Button></div>
      </form>}
    </Panel>
  );
}

export function SessionDetailsForm({ session, onClose }: { session: TimeSession; onClose: () => void }) {
  const { busy, online, act } = useTracking();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (await act({ action: "details", sessionId: session.id, title: formText(data, "title"),
      note: formText(data, "note"), tags: formTags(data) })) onClose();
  }
  return (
    <Panel className="stack">
      <h2>ویرایش جزئیات جلسه</h2>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="عنوان فعالیت"><input name="title" defaultValue={session.title} maxLength={200} /></Field>
          <Field label="برچسب‌ها" hint="با ویرگول جدا کنید."><input name="tags" defaultValue={session.tags.join("، ")} /></Field>
          <Field label="یادداشت"><textarea name="note" defaultValue={session.note} maxLength={5000} /></Field>
        </div>
        <div className="actions"><Button disabled={!online || busy}>ذخیرهٔ جزئیات</Button><Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
      </form>
    </Panel>
  );
}
