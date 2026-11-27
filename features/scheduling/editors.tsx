"use client";

import { type FormEvent, useState } from "react";
import { Button, Field, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { addDays, formatClock, dateKey, JALALI_MONTHS, WEEKDAYS, wallDateTime, weekday } from "@/lib/dates";
import { JalaliDateInput } from "./date-input";
import {
  eventLabels, getExceptions, getRecurrence, readNumber, readString,
  type EventType, type PlannedBlock, type SchedulePreferences,
} from "./model";

const weekdayOrder = [6, 0, 1, 2, 3, 4, 5];
const colors = ["#635bdb", "#18785d", "#ae522e", "#a83c70", "#286fc0", "#80602e"];
const typeOptions = Object.entries(eventLabels).filter(([value]) => value !== "university");

function getError(error: unknown) {
  return error instanceof Error ? error.message : "ذخیره انجام نشد. دوباره تلاش کنید.";
}

export function EventEditor({
  record, initialDay, initialType, prefs, onClose,
}: {
  record?: PlannerRecord;
  initialDay: string;
  initialType?: EventType;
  prefs: SchedulePreferences;
  onClose: () => void;
}) {
  const { records, save } = useData();
  const data = record?.data ?? {};
  const timeZone = readString(data, "time_zone", prefs.timeZone);
  const startAt = record ? new Date(readString(data, "start_at")) : undefined;
  const endAt = record ? new Date(readString(data, "end_at")) : undefined;
  const recurrence = getRecurrence(data.recurrence);
  const [date, setDate] = useState(startAt ? dateKey(startAt, timeZone) : initialDay);
  const [endDate, setEndDate] = useState(endAt && data.event_type !== "holiday" ? dateKey(endAt, timeZone) : date);
  const [until, setUntil] = useState(recurrence?.until === "9999-12-31" ? "" : recurrence?.until ?? "");
  const [kind, setKind] = useState(readString(data, "event_type", initialType ?? "flexible"));
  const [frequency, setFrequency] = useState(recurrence?.frequency ?? "");
  const [weekdays, setWeekdays] = useState(recurrence?.weekdays ?? []);
  const [project, setProject] = useState(readString(data, "project_id"));
  const [fixed, setFixed] = useState(data.is_fixed === true);
  const [locked, setLocked] = useState(data.is_locked === true);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNote("");
    const values = new FormData(event.currentTarget);
    const holiday = kind === "holiday";
    const first = wallDateTime(date, holiday ? "00:00" : String(values.get("start")), timeZone);
    const last = wallDateTime(holiday ? addDays(date, 1) : endDate, holiday ? "00:00" : String(values.get("end")), timeZone);
    if (last <= first || (frequency && !holiday && endDate !== date)) {
      return setNote("ساعت پایان باید بعد از شروع باشد. رویداد تکرارشونده باید در یک روز تمام شود.");
    }
    if (frequency && until && until < date) return setNote("پایان تکرار باید پس از شروع باشد.");
    if (data.is_locked === true && !values.get("confirm")) return setNote("برای ویرایش رویداد قفل‌شده، تغییر را تأیید کنید.");
    setBusy(true);
    try {
      await save("event", { ...data, pinned: data.generated ? true : data.pinned,
        title: String(values.get("title")).trim(), description: String(values.get("description") ?? ""),
        event_type: kind, start_at: first.toISOString(), end_at: last.toISOString(), time_zone: timeZone,
        project_id: project || undefined, task_id: String(values.get("task") ?? "") || undefined,
        is_fixed: holiday || fixed || locked, is_locked: holiday || locked,
        source: data.source ?? "manual",
        recurrence: frequency ? {
          frequency, weekdays, until: until || undefined, exceptions: recurrence?.exceptions,
        } : undefined,
      }, record?.id);
      onClose();
    } catch (error) {
      setNote(getError(error));
    } finally {
      setBusy(false);
    }
  }

  const projects = records.filter((item) => item.kind === "project" && (item.data.status !== "archived" || item.id === project));
  const tasks = records.filter((item) => item.kind === "task" && (!project || item.data.project_id === project));
  return <Panel className="stack">
    <h2>{record ? "ویرایش رویداد" : "افزودن رویداد"}</h2>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="عنوان"><input autoFocus required name="title" maxLength={240} defaultValue={readString(data, "title")} /></Field>
        <Field label="نوع"><select value={kind} onChange={(e) => setKind(e.target.value)}>
          {typeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        <Field label="تاریخ شروع"><JalaliDateInput value={date} required digits={prefs.digits} onChange={(next) => {
          if (!endDate || endDate === date || endDate < next) setEndDate(next);
          setDate(next);
        }} /></Field>
        {kind !== "holiday" && <>
          <Field label="تاریخ پایان"><JalaliDateInput value={endDate} required digits={prefs.digits} onChange={setEndDate} /></Field>
          <Field label="ساعت شروع"><input name="start" dir="ltr" type="time" required defaultValue={startAt ? formatClock(startAt, timeZone, "en") : "09:00"} /></Field>
          <Field label="ساعت پایان"><input name="end" dir="ltr" type="time" required defaultValue={endAt ? formatClock(endAt, timeZone, "en") : "10:00"} /></Field>
        </>}
        <Field label="پروژه"><select value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">بدون پروژه</option>
          {projects.map((item) => <option key={item.id} value={item.id}>{readString(item.data, "title")}</option>)}
        </select></Field>
        <Field label="کار مرتبط"><select key={project} name="task" defaultValue={tasks.some((item) => item.id === data.task_id) ? readString(data, "task_id") : ""}>
          <option value="">بدون کار</option>
          {tasks.map((item) => <option key={item.id} value={item.id}>{readString(item.data, "title")}</option>)}
        </select></Field>
        <Field label="تکرار"><select value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
          <option value="">بدون تکرار</option><option value="daily">روزانه</option><option value="weekly">هفتگی</option>
        </select></Field>
        {frequency && <Field label="پایان تکرار (اختیاری)"><JalaliDateInput value={until} onChange={setUntil} digits={prefs.digits} /></Field>}
      </div>
      {frequency === "weekly" && <fieldset className="actions">
        <legend>روزهای تکرار</legend>
        {weekdayOrder.map((key) => <label className="row" key={key}><input type="checkbox" checked={weekdays.includes(key)} onChange={(e) => {
          setWeekdays(e.target.checked ? [...weekdays, key] : weekdays.filter((day) => day !== key));
        }} />{WEEKDAYS[key]}</label>)}
      </fieldset>}
      <Field label="توضیحات"><textarea name="description" rows={3} maxLength={8000} defaultValue={readString(data, "description")} /></Field>
      <div className="actions">
        <label className="row"><input type="checkbox" checked={fixed || locked || kind === "holiday"} disabled={locked || kind === "holiday"} onChange={(e) => setFixed(e.target.checked)} /> ساعت ثابت</label>
        <label className="row"><input type="checkbox" checked={locked || kind === "holiday"} disabled={kind === "holiday"} onChange={(e) => setLocked(e.target.checked)} /> قفل رویداد</label>
        {data.is_locked === true && <label className="row"><input type="checkbox" name="confirm" required /> تغییر رویداد قفل‌شده را تأیید می‌کنم</label>}
      </div>
      {note && <p className="notice" role="alert">{note}</p>}
      <div className="actions"><Button type="submit" disabled={busy}>ذخیره رویداد</Button><Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
    </form>
  </Panel>;
}

export function ClassEditor({
  record, prefs, onClose,
}: {
  record?: PlannerRecord;
  prefs: SchedulePreferences;
  onClose: () => void;
}) {
  const { save } = useData();
  const data = record?.data ?? {};
  const [start, setStart] = useState(readString(data, "start_date", prefs.today));
  const [end, setEnd] = useState(readString(data, "end_date", addDays(prefs.today, 120)));
  const [repeat, setRepeat] = useState(data.repeat !== false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const from = String(values.get("start_time"));
    const to = String(values.get("end_time"));
    if (to <= from || (repeat && end < start)) return setNote("تاریخ و ساعت پایان باید بعد از شروع باشد.");
    setNote("");
    setBusy(true);
    try {
      await save("class", {
        ...data, title: String(values.get("title")).trim(), professor: String(values.get("professor")),
        location: String(values.get("location")), weekday: repeat ? Number(values.get("weekday")) : weekday(start),
        start_time: from, end_time: to, start_date: start, end_date: repeat ? end : start, repeat,
        color: String(values.get("color")), description: String(values.get("description")),
        time_zone: readString(data, "time_zone", prefs.timeZone),
      }, record?.id);
      onClose();
    } catch (error) {
      setNote(getError(error));
    } finally {
      setBusy(false);
    }
  }

  return <Panel className="stack">
    <h2>{record ? "ویرایش کلاس" : "افزودن کلاس"}</h2>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="نام درس"><input required autoFocus name="title" maxLength={240} defaultValue={readString(data, "title")} /></Field>
        <Field label="استاد"><input name="professor" maxLength={240} defaultValue={readString(data, "professor")} /></Field>
        <Field label="محل"><input name="location" maxLength={240} defaultValue={readString(data, "location")} /></Field>
        <Field label="تکرار"><select value={repeat ? "weekly" : "once"} onChange={(e) => setRepeat(e.target.value === "weekly")}>
          <option value="weekly">هفته‌ای یک بار</option><option value="once">یک جلسه</option>
        </select></Field>
        {repeat && <Field label="روز هفته"><select name="weekday" defaultValue={readNumber(data, "weekday", weekday(start || prefs.today))}>
          {weekdayOrder.map((day) => <option key={day} value={day}>{WEEKDAYS[day]}</option>)}
        </select></Field>}
        <Field label={repeat ? "شروع ترم" : "تاریخ کلاس"}><JalaliDateInput required value={start} onChange={setStart} digits={prefs.digits} /></Field>
        {repeat && <Field label="پایان ترم"><JalaliDateInput required value={end} onChange={setEnd} digits={prefs.digits} /></Field>}
        <Field label="ساعت شروع"><input type="time" dir="ltr" name="start_time" required defaultValue={readString(data, "start_time", "08:00")} /></Field>
        <Field label="ساعت پایان"><input type="time" dir="ltr" name="end_time" required defaultValue={readString(data, "end_time", "09:30")} /></Field>
        <Field label="رنگ"><select name="color" defaultValue={readString(data, "color", colors[0])}>
          {colors.map((color, index) => <option key={color} value={color}>{["بنفش", "سبز", "نارنجی", "صورتی", "آبی", "قهوه‌ای"][index]}</option>)}
        </select></Field>
      </div>
      <Field label="توضیحات"><textarea name="description" rows={3} maxLength={8000} defaultValue={readString(data, "description")} /></Field>
      {record && <label className="row"><input type="checkbox" required /> ویرایش زمان‌بندی کلاس را تأیید می‌کنم</label>}
      {note && <p className="notice" role="alert">{note}</p>}
      <div className="actions"><Button type="submit" disabled={busy}>ذخیره کلاس</Button><Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
    </form>
  </Panel>;
}

export function OccurrenceEditor({
  block, prefs, onClose,
}: {
  block: PlannedBlock;
  prefs: SchedulePreferences;
  onClose: () => void;
}) {
  const { save } = useData();
  const [mode, setMode] = useState("change");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { source, occurrenceDate } = block;
  const recurrence = getRecurrence(source.data.recurrence);
  const exceptions = getExceptions(source.kind === "class" ? source.data.exceptions : recurrence?.exceptions);
  const timeZone = readString(source.data, "time_zone", prefs.timeZone);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const start = String(values.get("start"));
    const end = String(values.get("end"));
    if (mode === "change" && end <= start) return setError("ساعت پایان باید بعد از شروع باشد.");
    const next = { ...exceptions };
    if (mode === "restore") delete next[occurrenceDate];
    else next[occurrenceDate] = mode === "cancel" ? null : { start_time: start, end_time: end };
    const data = source.kind === "class" ? { ...source.data, exceptions: next } :
      { ...source.data, recurrence: { ...recurrence, exceptions: next } };
    setBusy(true);
    setError("");
    try {
      await save(source.kind, data, source.id);
      onClose();
    } catch (issue) {
      setError(getError(issue));
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    <div className="form-grid">
      <Field label="تغییر این جلسه"><select value={mode} onChange={(e) => setMode(e.target.value)}>
        <option value="change">تغییر ساعت</option><option value="cancel">لغو این جلسه</option>
        {Object.hasOwn(exceptions, occurrenceDate) && <option value="restore">بازگرداندن ساعت سری</option>}
      </select></Field>
      {mode === "change" && <>
        <Field label="ساعت شروع"><input type="time" name="start" dir="ltr" required defaultValue={formatClock(block.start, timeZone, "en")} /></Field>
        <Field label="ساعت پایان"><input type="time" name="end" dir="ltr" required defaultValue={formatClock(block.end, timeZone, "en")} /></Field>
      </>}
    </div>
    {block.locked && <label className="row"><input type="checkbox" required /> تغییر این جلسه را تأیید می‌کنم</label>}
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="actions"><Button type="submit" disabled={busy}>ذخیره تغییر جلسه</Button><Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
  </form>;
}

export function DayPicker({
  value, onChange, prefs,
}: {
  value: string;
  onChange: (value: string) => void;
  prefs: SchedulePreferences;
}) {
  const [draft, setDraft] = useState<{ from: string; value: string }>();
  const selected = draft?.from === value ? draft.value : value;
  return <div className="actions">
    <Button type="button" variant="secondary" onClick={() => onChange(addDays(value, -1))}>روز قبل</Button>
    <Button type="button" variant="secondary" onClick={() => onChange(prefs.today)}>امروز</Button>
    <Button type="button" variant="secondary" onClick={() => onChange(addDays(value, 1))}>روز بعد</Button>
    <form className="row" onSubmit={(event) => {
      event.preventDefault();
      if (selected) onChange(selected);
    }}>
      <JalaliDateInput value={selected} onChange={(next) => setDraft({ from: value, value: next })} label="انتخاب تاریخ شمسی" digits={prefs.digits} required />
      <Button type="submit" variant="secondary">برو</Button>
    </form>
  </div>;
}

export function jalaliMonthTitle(year: number, month: number, digits: "fa" | "en") {
  return `${JALALI_MONTHS[month - 1]} ${new Intl.NumberFormat(digits === "fa" ? "fa-IR" : "en-US", { useGrouping: false }).format(year)}`;
}
