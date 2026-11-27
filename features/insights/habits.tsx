"use client";
import { ArchiveTabs } from "@/features/tracking/archive";

import { useState, type FormEvent } from "react";
import { Flame, Plus } from "lucide-react";
import { Badge, Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { addDays, jalaliParts, weekStart, weekday } from "@/lib/dates";
import { habitMetrics, habitStatusNames, listDays, numberField, periodRange, stringField, type HabitStatus } from "./model";
import { FormActions, stableRecordId, Statistic, TimeNavigation, useInsightLocale } from "./presentation";
import styles from "./insights.module.css";

const daysOfWeek = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

function HabitEditor({ entry, onClose }: { entry: PlannerRecord | null; onClose: () => void }) {
  const { records, save, remove } = useData();
  const { today, digits } = useInsightLocale();
  const initial = entry?.data ?? {};
  const [start, setStart] = useState(() => stringField(initial, "start_date") || today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const projects = records.filter(({ kind }) => kind === "project");
  const weekdays = Array.isArray(initial.weekdays) ? initial.weekdays : daysOfWeek.map((_, index) => index);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selectedDays = form.getAll("weekdays").map(Number);
    const title = String(form.get("title") ?? "").trim();
    if (!title || !start || selectedDays.length === 0) {
      setError("عنوان، تاریخ شروع و حداقل یک روز فعال را وارد کنید.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await save("habit", {
        title, description: String(form.get("description") ?? "").trim(),
        color: String(form.get("color")), icon: String(form.get("icon") ?? "").trim(),
        project_id: String(form.get("project_id") ?? "") || undefined,
        weekdays: selectedDays, target_count: Number(form.get("target_count")),
        duration_minutes: Number(form.get("duration_minutes")), start_date: start,
        reminder_time: String(form.get("reminder_time") ?? "") || undefined,
        status: String(form.get("status")),
      }, entry?.id);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "ذخیرهٔ عادت انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteHabit() {
    if (!entry || !window.confirm("این عادت حذف شود؟")) return;
    setBusy(true);
    try {
      await remove(entry.id);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "حذف عادت انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <Panel className="stack">
    <h2>{entry ? "ویرایش عادت" : "عادت تازه"}</h2>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="عنوان عادت"><input name="title" maxLength={240} defaultValue={stringField(initial, "title")} required /></Field>
        <Field label="پروژه">
          <select name="project_id" defaultValue={stringField(initial, "project_id")}>
            <option value="">بدون پروژه</option>
            {projects.map(({ id, data }) => <option value={id} key={id}>{stringField(data, "title")}</option>)}
          </select>
        </Field>
        <Field label="رنگ"><input aria-label="رنگ عادت" name="color" type="color" defaultValue={stringField(initial, "color") || "#3e8e83"} /></Field>
        <Field label="نشانه"><input name="icon" maxLength={16} defaultValue={stringField(initial, "icon")} /></Field>
        <Field label="تعداد تکرار در هر روز فعال">
          <input name="target_count" type="number" min={1} max={1_000_000} step={1} defaultValue={numberField(initial, "target_count") || 1} required />
        </Field>
        <Field label="مدت هر نوبت، دقیقه">
          <input name="duration_minutes" type="number" min={0} max={1_000_000} step={1} defaultValue={numberField(initial, "duration_minutes")} required />
        </Field>
        <JalaliDateInput label="تاریخ شروع" value={start} onChange={setStart} digits={digits} required />
        <Field label="ساعت یادآوری"><input name="reminder_time" type="time" defaultValue={stringField(initial, "reminder_time")} dir="ltr" /></Field>
        <Field label="وضعیت">
          <select name="status" defaultValue={stringField(initial, "status") || "active"}>
            <option value="active">فعال</option><option value="archived">بایگانی‌شده</option>
          </select>
        </Field>
      </div>
      <fieldset>
        <legend>روزهای فعال</legend>
        <div className={styles.statusList}>
          {daysOfWeek.map((day, index) => <label key={day}>
            <input name="weekdays" type="checkbox" value={(index + 6) % 7} defaultChecked={weekdays.includes((index + 6) % 7)} />
            {day}
          </label>)}
        </div>
      </fieldset>
      <Field label="توضیح"><textarea name="description" rows={2} maxLength={8000} defaultValue={stringField(initial, "description")} /></Field>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <FormActions editing={!!entry} saving={busy} onCancel={onClose} onRemove={entry ? deleteHabit : undefined} />
    </form>
  </Panel>;
}

function HabitLog({ habit, day, existing }: { habit: PlannerRecord; day: string; existing?: PlannerRecord }) {
  const { save, remove, userId } = useData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<HabitStatus>(() => (stringField(existing?.data ?? {}, "status") || "done") as HabitStatus);
  const target = numberField(habit.data, "target_count");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = status === "done" ? Number(new FormData(event.currentTarget).get("count")) : 0;
    setBusy(true);
    setError("");
    try {
      await save("habit_log", { habit_id: habit.id, date: day, status, count },
        existing?.id ?? await stableRecordId("habit-log", userId, habit.id, day));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "ذخیرهٔ وضعیت انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!existing) return;
    setBusy(true);
    setError("");
    try {
      await remove(existing.id);
      setStatus("done");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "حذف ثبت انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    <div className="form-grid">
      <Field label="وضعیت این روز">
        <select value={status} onChange={(event) => setStatus(event.target.value as HabitStatus)}>
          {Object.entries(habitStatusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      {status === "done" && <Field label="تعداد انجام‌شده">
        <input key={existing?.updated_at ?? "new"} name="count" type="number" min={1} max={1_000_000} step={1}
          defaultValue={numberField(existing?.data ?? {}, "count") || target} required />
      </Field>}
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.actions}>
      <Button size="sm" type="submit" disabled={busy}>ثبت وضعیت</Button>
      {existing && <Button size="sm" type="button" variant="ghost" onClick={clear} disabled={busy}>پاک کردن ثبت این روز</Button>}
    </div>
  </form>;
}

function HabitCard({
  habit, logs, selectedDay, onDay, onEdit,
}: {
  habit: PlannerRecord; logs: PlannerRecord[]; selectedDay: string; onDay: (value: string) => void; onEdit: () => void;
}) {
  const { decimal, date, today } = useInsightLocale();
  const { title, color, icon, description, status, start_date, weekdays } = habit.data;
  const month = periodRange("month", selectedDay);
  const week = periodRange("week", selectedDay);
  const monthly = habitMetrics(habit, logs, today, month);
  const weekly = habitMetrics(habit, logs, today, week);
  const target = numberField(habit.data, "target_count");
  const existing = monthly.entries.get(selectedDay);
  const archived = status === "archived";
  const enabled = !archived && typeof start_date === "string" && selectedDay >= start_date && selectedDay <= today &&
    Array.isArray(weekdays) && weekdays.includes(weekday(selectedDay));

  return <Panel className="stack">
    <div className={styles.header}>
      <h2><span className={styles.colorDot} style={{ background: typeof color === "string" ? color : "#3e8e83" }} />
        {typeof icon === "string" && icon && <span aria-hidden="true">{icon} </span>}
        {String(title)}
      </h2>
      <div className={styles.actions}>
        {archived && <Badge>بایگانی‌شده</Badge>}
        <Button variant="ghost" size="sm" onClick={onEdit}>ویرایش</Button>
      </div>
    </div>
    {typeof description === "string" && description && <p>{description}</p>}
    <div className={styles.metrics}>
      <Statistic title="استمرار فعلی" value={`${decimal(monthly.current)} روز`} />
      <Statistic title="بهترین استمرار" value={`${decimal(monthly.best)} روز`} />
      <Statistic title="پایبندی این هفته" value={`${decimal(weekly.adherence)}٪`} note={`${decimal(weekly.completed)} از ${decimal(weekly.eligible)} روز`} />
      <Statistic title="پایبندی این ماه" value={`${decimal(monthly.adherence)}٪`} note={`${decimal(monthly.occurrences)} نوبت ثبت‌شده`} />
    </div>
    <div>
      <h3>تقویم عادت</h3>
      <div className={styles.heatmap}>
        {daysOfWeek.map((day) => <span key={day}>{day}</span>)}
        {listDays({ start: weekStart(month.start), end: month.start }).map((day) => <span aria-hidden="true" key={day} />)}
        {listDays(month).map((day) => {
          const log = monthly.entries.get(day)?.data;
          const state = log?.status as HabitStatus | undefined;
          const label = state ? habitStatusNames[state] : "بدون ثبت";
          const count = numberField(log ?? {}, "count");
          const heat = state === "done" ? count >= target ? "#9edaca" : "#d5eee7"
            : state === "missed" ? "#f2c9c6" : state ? "#d9dcf5" : undefined;
          return <button className={heat ? styles.heatCell : undefined} key={day} type="button" onClick={() => onDay(day)}
            aria-pressed={day === selectedDay} aria-label={`${date(day)}، ${label}`} title={label}
            style={heat ? { backgroundColor: heat } : undefined}>{decimal(jalaliParts(day).day)}</button>;
        })}
      </div>
    </div>
    <h3>{date(selectedDay)}</h3>
    {enabled ? <HabitLog key={`${habit.id}:${selectedDay}:${existing?.updated_at ?? ""}`} habit={habit} day={selectedDay} existing={existing} />
      : <small className={styles.muted}>{existing ? habitStatusNames[existing.data.status as HabitStatus] : "این روز برای ثبت عادت فعال نیست."}</small>}
  </Panel>;
}

export function HabitsPage() {
  const { records, loading } = useData();
  const { today } = useInsightLocale();
  const [editor, setEditor] = useState<PlannerRecord | null | undefined>(undefined);
  const [selected, setSelected] = useState("");
  const day = selected || today;
  const [history, setHistory] = useState(false);
  const past = (r: PlannerRecord) => r.data.status === "archived";
  const all = records.filter(({ kind }) => kind === "habit");
  const habits = all.filter((r) => past(r) === history);
  const logs = records.filter(({ kind }) => kind === "habit_log");

  return <div className="stack">
    <PageHeader title="عادت‌ها" description="ثبت روزانه و مشاهدهٔ استمرار عادت‌ها"
      actions={<Button onClick={() => setEditor(null)}><Plus size={17} /> عادت تازه</Button>} />
    <ArchiveTabs history={history} onChange={setHistory} label="عادت‌های بایگانی" count={all.filter(past).length} />
    {editor !== undefined && <HabitEditor key={editor?.id ?? "new"} entry={editor} onClose={() => setEditor(undefined)} />}
    {habits.length > 0 && <Panel>
      <TimeNavigation period="day" range={{ start: day, end: addDays(day, 1) }} value={day} onChange={setSelected} label="تاریخ ثبت عادت" />
    </Panel>}
    {habits.length > 0 ? <div className={styles.cardGrid}>
      {habits.map((habit) => <HabitCard key={habit.id} habit={habit} logs={logs} selectedDay={day} onDay={setSelected} onEdit={() => setEditor(habit)} />)}
    </div> : !loading && editor === undefined && <Panel>
      <EmptyState icon={Flame} title={history ? "بایگانی خالی است." : "هنوز عادتی ایجاد نکرده‌اید."} action={<Button onClick={() => setEditor(null)}>ایجاد اولین عادت</Button>} />
    </Panel>}
  </div>;
}
