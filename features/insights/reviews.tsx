"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ListChecks } from "lucide-react";
import { Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord, SaveRecord } from "@/lib/data/types";
import { useTracking } from "@/lib/tracking/provider";
import { GoalSummary } from "./goals";
import { activityReport, habitMetrics, periodRange, stringField, type DayRange } from "./model";
import { FormActions, stableRecordId, Statistic, TimeNavigation, useInsightLocale } from "./presentation";
import styles from "./insights.module.css";

type Period = "day" | "week";

function TaskList({ tasks, title }: { tasks: PlannerRecord[]; title: string }) {
  return <Panel className="stack">
    <h2>{title}</h2>
    {tasks.length ? <ul className={styles.textList}>{tasks.map((task) => <li key={task.id}>
      {stringField(task.data, "title")}
    </li>)}</ul> : <p className={styles.muted}>کاری در این فهرست نیست.</p>}
  </Panel>;
}

function ReviewEditor({
  entry, period, range, pending, onClose,
}: {
  entry?: PlannerRecord;
  period: Period;
  range: DayRange;
  pending: PlannerRecord[];
  onClose: () => void;
}) {
  const { records, saveMany, remove, userId } = useData();
  const { date } = useInsightLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const initial = entry?.data ?? {};
  const previous = Array.isArray(initial.carry_task_ids)
    ? initial.carry_task_ids.filter((id): id is string => typeof id === "string")
    : [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const carry = period === "day" ? form.getAll("carry").map(String) : [];
    const carryIds = [...new Set([...previous, ...carry])];
    if (carryIds.length > 200) {
      setError("برای این مرور حداکثر ۲۰۰ کار قابل انتقال است.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const id = entry?.id ?? await stableRecordId("review", userId, period, range.start);
      const updates: SaveRecord[] = [{
        id, kind: "review", data: {
          period_type: period, start_date: range.start,
          achievements: String(form.get("achievements") ?? "").trim(),
          obstacles: String(form.get("obstacles") ?? "").trim(),
          notes: String(form.get("notes") ?? "").trim(),
          next_plan: String(form.get("next_plan") ?? "").trim(),
          carry_task_ids: carryIds,
        },
      }];
      for (const taskId of carry) {
        const task = records.find(({ id, kind }) => id === taskId && kind === "task");
        if (task && task.data.status !== "done" && task.data.status !== "cancelled") {
          updates.push({ id: task.id, kind: "task", data: { ...task.data, scheduled_date: range.end } });
        }
      }
      await saveMany(updates);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "ذخیرهٔ مرور انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteReview() {
    if (!entry || !window.confirm("این یادداشت مرور حذف شود؟")) return;
    setBusy(true);
    try {
      await remove(entry.id);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "حذف مرور انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <Panel className="stack">
    <h2>{entry ? "ویرایش مرور" : "ثبت مرور"} · {date(range.start)}</h2>
    <form className="stack" onSubmit={submit}>
      <Field label="مهم‌ترین دستاوردها"><textarea name="achievements" rows={2} maxLength={8000} defaultValue={stringField(initial, "achievements")} /></Field>
      <Field label="مشکلات و عوامل حواس‌پرتی"><textarea name="obstacles" rows={2} maxLength={8000} defaultValue={stringField(initial, "obstacles")} /></Field>
      <Field label="یادداشت شخصی"><textarea name="notes" rows={2} maxLength={8000} defaultValue={stringField(initial, "notes")} /></Field>
      <Field label={period === "day" ? "برنامه فردا" : "برنامه پیشنهادی هفته آینده"}>
        <textarea name="next_plan" rows={2} maxLength={8000} defaultValue={stringField(initial, "next_plan")} />
      </Field>
      {period === "day" && pending.length > 0 && <fieldset className={styles.checkboxList}>
        <legend>انتقال کارها به {date(range.end)}</legend>
        {pending.map((task) => <label key={task.id}><input type="checkbox" name="carry" value={task.id} />{stringField(task.data, "title")}</label>)}
      </fieldset>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <FormActions editing={!!entry} saving={busy} onCancel={onClose} onRemove={entry ? deleteReview : undefined} />
    </form>
  </Panel>;
}

export function ReviewsPage() {
  const { records, loading } = useData();
  const { sessions } = useTracking();
  const { today, date, decimal, duration, timeZone } = useInsightLocale();
  const [period, setPeriod] = useState<Period>("day");
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState(false);
  const day = selected || today;
  const range = periodRange(period, day);
  const { start, end } = range;
  const report = useMemo(() => activityReport(records, sessions, start, end, timeZone), [records, sessions, start, end, timeZone]);
  const entry = records.find(({ kind, data }) => kind === "review" && data.period_type === period && data.start_date === start);
  const goals = records.filter(({ kind, data }) => kind === "goal" && data.period_type === period);
  const habits = records.filter(({ kind }) => kind === "habit");
  const logs = records.filter(({ kind }) => kind === "habit_log");
  const sections = {
    achievements: "دستاوردها",
    obstacles: "مشکلات و عوامل حواس‌پرتی",
    notes: "یادداشت شخصی",
    next_plan: period === "day" ? "برنامه فردا" : "برنامه هفته آینده",
  };
  const transferred = entry && Array.isArray(entry.data.carry_task_ids)
    ? records.filter((task) => (entry.data.carry_task_ids as unknown[]).includes(task.id))
    : [];

  return <div className="stack">
    <PageHeader title="مرور دوره‌ای" description="مرور کارهای انجام‌شده و ثبت نکات روز یا هفته" />
    <Panel className="stack">
      <div className={styles.actions} role="group" aria-label="دورهٔ مرور">
        <Button aria-pressed={period === "day"} variant={period === "day" ? "secondary" : "ghost"}
          onClick={() => { setPeriod("day"); setEditing(false); }}>مرور روزانه</Button>
        <Button aria-pressed={period === "week"} variant={period === "week" ? "secondary" : "ghost"}
          onClick={() => { setPeriod("week"); setEditing(false); }}>مرور هفتگی</Button>
      </div>
      <TimeNavigation period={period} value={day} range={range} label="تاریخ مرور"
        onChange={(value) => { setSelected(value); setEditing(false); }} />
    </Panel>
    <Panel className="stack">
      <h2>عملکرد دوره</h2>
      <div className={styles.metrics}>
        <Statistic title="مجموع زمان" value={duration(report.recordedSeconds)} />
        <Statistic title="کارهای تکمیل‌شده" value={decimal(report.completedTasks)} />
        <Statistic title="کارهای باقی‌مانده" value={decimal(report.pendingTasks)} />
        <Statistic title="کارهای عقب‌افتاده" value={decimal(report.overdueTasks)} />
      </div>
      {period === "week" && report.projects.some((project) => project.recordedSeconds > 0) && <ul className={styles.textList}>
        {report.projects.filter((project) => project.recordedSeconds > 0).map((project) => (
          <li key={project.id}>{project.title} · {duration(project.recordedSeconds)}</li>
        ))}
      </ul>}
    </Panel>
    {editing ? <ReviewEditor key={`${period}:${start}`} entry={entry} period={period} range={range}
      pending={report.pending} onClose={() => setEditing(false)} />
      : entry ? <Panel className="stack">
        <div className={styles.header}><h2>مرور ثبت‌شده</h2><Button variant="ghost" onClick={() => setEditing(true)}>ویرایش مرور</Button></div>
        {Object.entries(sections).filter(([key]) => stringField(entry.data, key)).map(([key, label]) => <div key={key}>
          <h3>{label}</h3><p className={styles.multiline}>{stringField(entry.data, key)}</p>
        </div>)}
        {transferred.length > 0 && <div>
          <h3>کارهای منتقل‌شده به {date(end)}</h3>
          <ul className={styles.textList}>{transferred.map((task) => <li key={task.id}>{stringField(task.data, "title")}</li>)}</ul>
        </div>}
      </Panel> : !loading && <Panel>
        <EmptyState icon={ListChecks} title="برای این بازه هنوز مروری ثبت نشده است."
          action={<Button onClick={() => setEditing(true)}>ثبت مرور</Button>} />
      </Panel>}
    <div className={styles.cardGrid}>
      <TaskList tasks={report.complete} title="کارهای تکمیل‌شده" />
      <TaskList tasks={report.pending} title="کارهای باقی‌ماندهٔ بازه" />
      {period === "week" && <TaskList tasks={report.overdue} title="کارهای عقب‌افتاده" />}
      {period === "week" && habits.length > 0 && <Panel className="stack">
        <h2>عادت‌های هفته</h2>
        <ul className={styles.textList}>{habits.map((habit) => {
          const result = habitMetrics(habit, logs, today, range);
          return <li key={habit.id}>{stringField(habit.data, "title")} · {decimal(result.completed)} روز · {decimal(result.adherence)}٪ پایبندی</li>;
        })}</ul>
      </Panel>}
    </div>
    {goals.length > 0 && <section className="stack">
      <h2>اهداف دوره</h2>
      <div className={styles.cardGrid}>{goals.map((goal) => <GoalSummary key={goal.id} goal={goal} asOf={day} />)}</div>
    </section>}
  </div>;
}
