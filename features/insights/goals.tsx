"use client";
import { ArchiveTabs } from "@/features/tracking/archive";

import { useState, type FormEvent } from "react";
import { Plus, Target } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { addDays } from "@/lib/dates";
import { useTracking } from "@/lib/tracking/provider";
import { goalSnapshot, goalTypeNames, numberField, periodNames, stringField, type GoalPeriod, type GoalType } from "./model";
import { FormActions, Progress, Statistic, useInsightLocale } from "./presentation";
import styles from "./insights.module.css";

export function GoalSummary({ goal, asOf, onEdit }: { goal: PlannerRecord; asOf?: string; onEdit?: () => void }) {
  const { records } = useData();
  const { sessions } = useTracking();
  const { timeZone, today, decimal, date, shortDate, duration } = useInsightLocale();
  const value = goalSnapshot(goal, records, sessions, asOf ?? today, timeZone);
  if (!value) return null;
  const project = records.find(({ id }) => id === goal.data.project_id);
  const title = stringField(goal.data, "title");
  const display = value.type === "time" ? duration : (number: number) => (
    value.type === "resource" ? `${decimal(number)}٪` : decimal(number)
  );
  return <Panel className="stack">
    <div className={styles.header}>
      <div>
        <h3>{title}</h3>
        <small className={styles.muted}>{project ? stringField(project.data, "title") : "همهٔ پروژه‌ها"}</small>
      </div>
      <div className={styles.actions}>
        <Badge>{periodNames[value.period]}</Badge>
        {onEdit && <Button variant="ghost" size="sm" onClick={onEdit}>ویرایش</Button>}
      </div>
    </div>
    {value.active ? <>
      <div className={styles.metrics}>
        <Statistic title={goalTypeNames[value.type]} value={display(value.actual)} />
        <Statistic title="هدف" value={display(value.target)} />
        <Statistic title="باقی‌مانده" value={display(value.remaining)} />
      </div>
      <div>
        <strong>{value.percentage === null ? "درصد تعریف نشده" : `${decimal(value.percentage)}٪ پیشرفت`}</strong>
        <Progress percentage={value.percentage} label={`پیشرفت ${title}`} />
      </div>
      <small className={styles.muted}>
        {date(value.range.start)} تا {date(addDays(value.range.end, -1))}
        {value.prior && <> · دوره قبل {display(value.prior.actual)} ({decimal(value.prior.percentage ?? 0)}٪)</>}
      </small>
      {value.trend.length > 1 && onEdit && <div className={`${styles.chart} ${styles.chartSmall}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={value.trend.map((point) => ({ ...point, label: shortDate(point.date) }))}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={20} />
            <YAxis tickFormatter={(number) => `${decimal(number)}٪`} width={43} />
            <Tooltip formatter={(number) => [`${decimal(Number(number))}٪`, "پیشرفت"]} />
            <Line type="monotone" dataKey="value" stroke="#308477" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>}
    </> : <p className={styles.muted}>در بازهٔ انتخابی، این هدف فعال نیست.</p>}
  </Panel>;
}

function GoalEditor({ entry, onClose }: { entry: PlannerRecord | null; onClose: () => void }) {
  const { records, save, remove } = useData();
  const { digits, today } = useInsightLocale();
  const initial = entry?.data ?? {};
  const [type, setType] = useState<GoalType>(() => (stringField(initial, "goal_type") || "time") as GoalType);
  const [period, setPeriod] = useState<GoalPeriod>(() => (stringField(initial, "period_type") || "week") as GoalPeriod);
  const [start, setStart] = useState(() => stringField(initial, "start_date") || today);
  const [end, setEnd] = useState(() => stringField(initial, "end_date"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const projects = records.filter(({ kind }) => kind === "project");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const amount = Number(form.get("target"));
    const target = type === "time" ? Math.round(amount * 3_600) : amount;
    if (!title || !(target > 0) || !start || (end && end < start) || (period === "custom" && !end)) {
      setError("عنوان، مقدار هدف و بازهٔ تاریخ را بررسی کنید.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await save("goal", {
        title, project_id: String(form.get("project_id") ?? "") || undefined,
        goal_type: type, measurement_unit: type === "time" ? "seconds" : type === "resource" ? "percent" : "count",
        target_value: target, period_type: period, start_date: start, end_date: end || undefined,
      }, entry?.id);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "ذخیرهٔ هدف انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteGoal() {
    if (!entry || !window.confirm("این هدف حذف شود؟")) return;
    setBusy(true);
    try {
      await remove(entry.id);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "حذف هدف انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  const unit = type === "time" ? "ساعت" : type === "resource" ? "درصد" : "تعداد";
  const oldTarget = stringField(initial, "goal_type") === type
    ? numberField(initial, "target_value") / (type === "time" ? 3_600 : 1)
    : 0;

  return <Panel className="stack">
    <h2>{entry ? "ویرایش هدف" : "هدف تازه"}</h2>
    <form onSubmit={submit} className="stack">
      <div className="form-grid">
        <Field label="عنوان هدف">
          <input name="title" required maxLength={240} defaultValue={stringField(initial, "title")} />
        </Field>
        <Field label="پروژه">
          <select name="project_id" defaultValue={stringField(initial, "project_id")}>
            <option value="">همهٔ پروژه‌ها</option>
            {projects.map(({ id, data }) => <option key={id} value={id}>{stringField(data, "title")}</option>)}
          </select>
        </Field>
        <Field label="شاخص">
          <select value={type} onChange={(event) => setType(event.target.value as GoalType)}>
            {Object.entries(goalTypeNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label={`مقدار هدف، ${unit}`}>
          <input key={type} name="target" type="number" step={type === "time" ? "any" : type === "resource" ? "0.1" : "1"}
            min={type === "time" || type === "resource" ? "0.01" : "1"} max={type === "time" ? 8760 : type === "resource" ? 100 : 1_000_000}
            required defaultValue={oldTarget || undefined} />
        </Field>
        <Field label="دوره">
          <select value={period} onChange={(event) => setPeriod(event.target.value as GoalPeriod)}>
            {Object.entries(periodNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <JalaliDateInput label="تاریخ شروع" value={start} onChange={setStart} digits={digits} required />
        <JalaliDateInput label="تاریخ پایان" value={end} onChange={setEnd} digits={digits} required={period === "custom"} />
      </div>
      {type === "resource" && <p className={styles.muted}>میانگین درصد پیشرفت منابع ثبت‌شدهٔ پروژه نمایش داده می‌شود.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <FormActions editing={!!entry} saving={busy} onCancel={onClose} onRemove={entry ? deleteGoal : undefined} />
    </form>
  </Panel>;
}

export function GoalsPage() {
  const { records, loading } = useData();
  const { today, digits } = useInsightLocale();
  const [editor, setEditor] = useState<PlannerRecord | null | undefined>(undefined);
  const [day, setDay] = useState("");
  const [history, setHistory] = useState(false);
  const past = (r: PlannerRecord) => !!r.data.end_date && String(r.data.end_date) < today;
  const all = records.filter(({ kind }) => kind === "goal");
  const goals = all.filter((r) => past(r) === history);
  return <div className="stack">
    <PageHeader title="اهداف" description="هدف‌های زمانی و قابل اندازه‌گیری برای هر پروژه"
      actions={<Button onClick={() => setEditor(null)}><Plus size={17} /> هدف تازه</Button>} />
    <ArchiveTabs history={history} onChange={setHistory} label="اهداف گذشته" count={all.filter(past).length} />
    {editor !== undefined && <GoalEditor key={editor?.id ?? "new"} entry={editor} onClose={() => setEditor(undefined)} />}
    {goals.length > 0 && <Panel>
      <JalaliDateInput label="نمایش پیشرفت در تاریخ" value={day || today} onChange={setDay} digits={digits} />
    </Panel>}
    {goals.length > 0 ? <div className={styles.cardGrid}>
      {goals.map((goal) => <GoalSummary key={goal.id} goal={goal} asOf={day || today} onEdit={() => setEditor(goal)} />)}
    </div> : !loading && editor === undefined && <Panel>
      <EmptyState icon={Target} title={history ? "بایگانی خالی است." : "هنوز هدفی ایجاد نکرده‌اید."}
        action={<Button onClick={() => setEditor(null)}>ایجاد اولین هدف</Button>} />
    </Panel>}
  </div>;
}
