"use client";

import { useMemo, useState } from "react";
import { ChartNoAxesCombined } from "lucide-react";
import {
  Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { addDays, formatClock, jalaliParts, weekStart, WEEKDAYS } from "@/lib/dates";
import { useTracking } from "@/lib/tracking/provider";
import { GoalSummary } from "./goals";
import {
  activityReport, habitMetrics, listDays, numberField, periodNames, periodRange, previousPeriod, stringField,
} from "./model";
import { Statistic, TimeNavigation, useInsightLocale } from "./presentation";
import styles from "./insights.module.css";

type Report = ReturnType<typeof activityReport>;
type Period = "day" | "week" | "month" | "last7" | "custom";

const chartColors = ["#4a9978", "#427c96", "#bb8b45", "#7764ae", "#ae676b", "#79954d", "#607f87", "#aaa260"];
const tooltipStyle = { background: "var(--surface)", color: "var(--ink)", borderColor: "var(--border)", borderRadius: 10 };

function ReportCharts({ report }: { report: Report }) {
  const { decimal, duration, date } = useInsightLocale();
  const [stacked, setStacked] = useState(false);
  const byProject = report.projects.filter((project) => project.recordedSeconds > 0);
  const hoursByDay = new Map<string, Map<string, number>>();
  if (stacked) {
    for (const entry of report.timeline) {
      if (entry.rest) continue;
      const values = hoursByDay.get(entry.day) ?? new Map<string, number>();
      values.set(entry.projectId, (values.get(entry.projectId) ?? 0) + entry.seconds / 3_600);
      hoursByDay.set(entry.day, values);
    }
  }
  const rows = report.days.map((day) => {
    const values: Record<string, string | number> = {
      date: day.date, label: decimal(jalaliParts(day.date).day),
      recorded: day.recordedSeconds / 3_600, planned: day.plannedSeconds / 3_600,
    };
    if (stacked) byProject.forEach(({ id }, index) => { values[`p${index}`] = hoursByDay.get(day.date)?.get(id) ?? 0; });
    return values;
  });

  return <div className={styles.cardGrid}>
    <Panel className="stack">
      <div className={styles.header}>
        <h2>فعالیت روزانه</h2>
        {byProject.length > 0 && <Button variant="ghost" size="sm" onClick={() => setStacked(!stacked)}>
          {stacked ? "نمایش مجموع" : "تفکیک پروژه‌ها"}
        </Button>}
      </div>
      <div className={styles.chart}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 5, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
            <XAxis dataKey="label" reversed minTickGap={8} tick={{ fontSize: 11, fill: "var(--muted)" }} />
            <YAxis width={35} tickFormatter={decimal} tick={{ fontSize: 11, fill: "var(--muted)" }} />
            <Legend />
            <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "var(--ink)" }}
              labelFormatter={(_, payload) => payload[0]?.payload?.date ? date(payload[0].payload.date) : ""}
              formatter={(number, label) => [duration(Number(number) * 3_600), label]} />
            {stacked ? byProject.map((project, index) => <Bar key={project.id} dataKey={`p${index}`} name={project.title}
              stackId="recorded" fill={project.color || chartColors[index % chartColors.length]} />)
              : <Bar dataKey="recorded" name="زمان ثبت‌شده" fill="#559778" radius={[5, 5, 0, 0]} />}
            <Line dataKey="planned" name="زمان برنامه" type="monotone" stroke="#b27c34" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details><summary>جدول زمان روزانه</summary><div className={styles.tableScroll}>
        <table>
          <thead><tr><th>تاریخ</th><th>ثبت‌شده</th><th>برنامه</th></tr></thead>
          <tbody>{report.days.map((day) => <tr key={day.date}><td>{date(day.date)}</td>
            <td>{duration(day.recordedSeconds)}</td><td>{duration(day.plannedSeconds)}</td></tr>)}</tbody>
        </table>
      </div></details>
    </Panel>
    <Panel className="stack">
      <h2>سهم پروژه‌ها از زمان ثبت‌شده</h2>
      {byProject.length > 0 ? <>
        <div className={styles.chart}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <PieChart>
              <Pie data={byProject} dataKey="recordedSeconds" nameKey="title" innerRadius="47%" outerRadius="75%" paddingAngle={2}>
                {byProject.map(({ id, color }, index) => <Cell stroke="var(--surface)" key={id} fill={color || chartColors[index % chartColors.length]} />)}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={(value, name) => [duration(Number(value)), name]} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className={styles.textList}>
          {byProject.map(({ id, title, recordedSeconds, color }, index) => <li key={id}>
            <span className={styles.colorDot} style={{ background: color || chartColors[index % chartColors.length] }} />
            {title} · {duration(recordedSeconds)} · {decimal(100 * recordedSeconds / report.recordedSeconds)}٪
          </li>)}
        </ul>
      </> : <EmptyState title="در این بازه زمانی برای پروژه‌ها ثبت نشده است." />}
    </Panel>
  </div>;
}

function ComparisonTable({ rows, title }: { rows: Report["projects"]; title: string }) {
  const { decimal, duration } = useInsightLocale();
  if (!rows.length) return null;
  return <Panel className="stack">
    <h2>{title}</h2>
    <div className={styles.tableScroll}>
      <table>
        <thead><tr><th>عنوان</th><th>برنامه</th><th>ثبت‌شده</th><th>اختلاف</th><th>تحقق زمان</th></tr></thead>
        <tbody>{rows.map(({ id, title, plannedSeconds, recordedSeconds }) => {
          const difference = recordedSeconds - plannedSeconds;
          return <tr key={id}>
            <th scope="row">{title}</th><td>{duration(plannedSeconds)}</td><td>{duration(recordedSeconds)}</td>
            <td>{difference < 0 ? "−" : difference > 0 ? "+" : ""}{duration(Math.abs(difference))}</td>
            <td>{plannedSeconds > 0 ? `${decimal(100 * recordedSeconds / plannedSeconds)}٪` : "—"}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </Panel>;
}

function ActivityCalendar({ report, onSelect }: { report: Report; onSelect: (day: string) => void }) {
  const { decimal, date, duration } = useInsightLocale();
  const largest = Math.max(...report.days.map(({ recordedSeconds }) => recordedSeconds), 1);
  return <Panel className="stack">
    <h2>تقویم فعالیت ماه</h2>
    <div className={styles.heatmap}>
      {[WEEKDAYS[6], ...WEEKDAYS.slice(0, 6)].map((day) => <span key={day}>{day}</span>)}
      {report.days[0] && listDays({ start: weekStart(report.days[0].date), end: report.days[0].date })
        .map((day) => <span aria-hidden="true" key={day} />)}
      {report.days.map(({ date: key, recordedSeconds }) => {
        const strength = recordedSeconds > 0 ? Math.round(12 + 69 * recordedSeconds / largest) : 0;
        const label = `${date(key)}، ${duration(recordedSeconds)}`;
        return <button type="button" key={key} onClick={() => onSelect(key)} aria-label={label} title={label}
          style={strength ? { backgroundColor: `color-mix(in srgb, var(--accent) ${strength}%, var(--surface))` } : undefined}>
          {decimal(jalaliParts(key).day)}
        </button>;
      })}
    </div>
  </Panel>;
}

function Timeline({ report, records }: { report: Report; records: PlannerRecord[] }) {
  const { digits, duration, timeZone } = useInsightLocale();
  const byId = new Map(records.map((record) => [record.id, record]));
  const exact = report.timeline.filter((entry) => entry.start !== null);
  const unspecified = report.timeline.filter((entry) => entry.start === null);
  return <Panel className="stack">
    <h2>خط زمانی واقعی</h2>
    {exact.length > 0 ? <ol className={styles.timeline}>
      {exact.map(({ id, start, end, title, seconds, projectId, rest }) => <li key={id}>
        <span><strong>{rest ? "استراحت" : title || stringField(byId.get(projectId)?.data ?? {}, "title") || "فعالیت"}</strong>
          {rest && title ? ` · ${title}` : ""}</span>
        <span>
          <time dir="ltr">{formatClock(new Date(start!), timeZone, digits)}</time> تا{" "}
          <time dir="ltr">{formatClock(new Date(end!), timeZone, digits)}</time> · {duration(seconds)}
        </span>
      </li>)}
    </ol> : <EmptyState title="فعالیتی با ساعت مشخص در این روز ثبت نشده است." />}
    {unspecified.length > 0 && <div>
      <h3>فعالیت‌های بدون ساعت مشخص</h3>
      <ul className={styles.textList}>{unspecified.map(({ id, title, seconds, projectId }) => <li key={id}>
        {title || stringField(byId.get(projectId)?.data ?? {}, "title") || "فعالیت"} · {duration(seconds)}
      </li>)}</ul>
    </div>}
  </Panel>;
}

function MonthlyStatus({ records, range, projectId }: {
  records: PlannerRecord[];
  range: { start: string; end: string };
  projectId: string;
}) {
  const { decimal, today } = useInsightLocale();
  const habits = records.filter(({ kind, data }) => kind === "habit" && (!projectId || data.project_id === projectId));
  const logs = records.filter(({ kind }) => kind === "habit_log");
  const subjects = new Set(records.filter(({ kind, data }) => kind === "subject" &&
    (!projectId || data.project_id === projectId)).map(({ id }) => id));
  const tests = records.filter(({ kind, data }) => kind === "test" && subjects.has(stringField(data, "subject_id")) &&
    stringField(data, "date") >= range.start && stringField(data, "date") < range.end);
  const questions = tests.reduce((sum, { data }) => sum + numberField(data, "total"), 0);
  const correct = tests.reduce((sum, { data }) => sum + numberField(data, "correct"), 0);
  if (!habits.length && !tests.length) return null;
  return <div className={styles.cardGrid}>
    {habits.length > 0 && <Panel className="stack">
      <h2>عادت‌ها در ماه</h2>
      <ul className={styles.textList}>{habits.map((habit) => {
        const value = habitMetrics(habit, logs, today, range);
        return <li key={habit.id}>{stringField(habit.data, "title")} · {decimal(value.adherence)}٪ پایبندی · {decimal(value.occurrences)} نوبت</li>;
      })}</ul>
    </Panel>}
    {tests.length > 0 && <Panel className="stack">
      <h2>مطالعه در ماه</h2>
      <div className={styles.metrics}>
        <Statistic title="جلسه‌های تست" value={decimal(tests.length)} />
        <Statistic title="تست‌های ثبت‌شده" value={decimal(questions)} />
        <Statistic title="درصد پاسخ صحیح" value={`${decimal(questions ? 100 * correct / questions : 0)}٪`} />
      </div>
    </Panel>}
  </div>;
}

export function ReportsPage() {
  const { records, loading } = useData();
  const { sessions, loading: trackingLoading } = useTracking();
  const { today, timeZone, duration, decimal, date } = useInsightLocale();
  const [period, setPeriod] = useState<Period>("day");
  const [selected, setSelected] = useState("");
  const [projectId, setProject] = useState("");
  const day = selected || today;
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const first = customStart || day, last = customEnd || day;
  const valid = last >= first && last < addDays(first, 366);
  const range = period === "last7" ? { start: addDays(day, -6), end: addDays(day, 1) }
    : period === "custom" ? valid ? {start:first,end:addDays(last,1)} : {start:day,end:day} : periodRange(period, day);
  const { start, end } = range;
  const prior = period === "last7" || period === "custom" ? { start:addDays(start, -Math.round((Date.parse(end)-Date.parse(start))/86400000)), end:start } : previousPeriod(period, range);
  const report = useMemo(() => activityReport(records, sessions, start, end, timeZone, projectId || undefined),
    [records, sessions, start, end, timeZone, projectId]);
  const priorReport = useMemo(() => activityReport(records, sessions, prior.start, prior.end, timeZone, projectId || undefined),
    [records, sessions, prior.start, prior.end, timeZone, projectId]);
  const projects = records.filter(({ kind }) => kind === "project");
  const goals = records.filter(({ kind, data }) => kind === "goal" && data.period_type === period &&
    (!projectId || data.project_id === projectId));
  const review = records.find(({ kind, data }) => kind === "review" && data.period_type === period && data.start_date === start);
  const active = report.days.filter((entry) => entry.recordedSeconds > 0);
  const best = [...active].sort((left, right) => right.recordedSeconds - left.recordedSeconds)[0];
  let bestRun = 0;
  let run = 0;
  for (const entry of report.days) {
    run = entry.recordedSeconds > 0 ? run + 1 : 0;
    bestRun = Math.max(run, bestRun);
  }
  const change = report.recordedSeconds - priorReport.recordedSeconds;
  const hasData = report.recordedSeconds > 0 || report.restSeconds > 0 || report.plannedSeconds > 0;
  const difference = change === 0 ? "برابر دوره قبل" : `${duration(Math.abs(change))} ${change > 0 ? "بیشتر" : "کمتر"} از دوره قبل`;

  return <div className="stack">
    <PageHeader title="گزارش‌ها" description="زمان ثبت‌شده، کارها و مقایسه با برنامه" />
    <Panel className="stack">
      <div className={styles.header}>
        <div className={styles.actions} aria-label="دورهٔ گزارش" role="group">
          {(["day", "week", "month", "last7", "custom"] as const).map((value) => <Button key={value} onClick={() => setPeriod(value)}
            aria-pressed={value === period} variant={value === period ? "secondary" : "ghost"}>{value === "last7" ? "هفت روز اخیر" : periodNames[value]}</Button>)}
        </div>
        <Field label="پروژه">
          <select value={projectId} onChange={(event) => setProject(event.target.value)}>
            <option value="">همهٔ پروژه‌ها</option>
            {projects.map(({ id, data }) => <option key={id} value={id}>{stringField(data, "title")}</option>)}
          </select>
        </Field>
      </div>
      {period==="custom" ? <div className="form-grid"><JalaliDateInput label="از تاریخ" value={first} onChange={setCustomStart}/><JalaliDateInput label="تا تاریخ" value={last} onChange={setCustomEnd}/>{!valid&&<p role="alert">بازه باید به ترتیب تاریخ و حداکثر ۳۶۶ روز باشد.</p>}</div> : period==="last7" ? <JalaliDateInput label="هفت روز منتهی به" value={day} onChange={setSelected}/> : <TimeNavigation period={period} value={day} onChange={setSelected} range={range} />}
    </Panel>
    <Panel className="stack">
      <h2>خلاصهٔ بازه</h2>
      <div className={styles.metrics}>
        <Statistic title="مجموع زمان ثبت‌شده" value={duration(report.recordedSeconds)} note={difference} />
        <Statistic title="زمان مفید تایمر" value={duration(report.timerSeconds)} />
        <Statistic title="استراحت تایمر" value={duration(report.restSeconds)} />
        <Statistic title="زمان یکتای ساعت‌دار" value={duration(report.uniqueSeconds)} />
        <Statistic title="زمان بدون ساعت مشخص" value={duration(report.unknownSeconds)} />
        <Statistic title="زمان برنامه" value={duration(report.plannedSeconds)}
          note={report.plannedSeconds > 0 ? `${decimal(100 * report.recordedSeconds / report.plannedSeconds)}٪ تحقق زمان` : undefined} />
        <Statistic title="کارهای تکمیل‌شده" value={decimal(report.completedTasks)} />
        <Statistic title="کارهای باقی‌ماندهٔ بازه" value={decimal(report.pendingTasks)} />
        <Statistic title="کارهای عقب‌افتاده" value={decimal(report.overdueTasks)} />
        {period !== "day" && <>
          <Statistic title="میانگین روزانه" value={duration(report.recordedSeconds / Math.max(1, report.days.length))} />
          <Statistic title="تعداد روزهای فعال" value={decimal(active.length)} />
          <Statistic title="بیشترین استمرار در بازه" value={`${decimal(bestRun)} روز`} />
          {best && <Statistic title="پرفعالیت‌ترین روز" value={duration(best.recordedSeconds)} note={date(best.date)} />}
        </>}
      </div>
    </Panel>
    {!hasData && !loading && !trackingLoading && <Panel>
      <EmptyState icon={ChartNoAxesCombined} title="در این بازه هنوز زمانی ثبت یا برنامه‌ریزی نشده است." />
    </Panel>}
    {hasData && period !== "day" && <ReportCharts report={report} />}
    {period === "month" && <ActivityCalendar report={report} onSelect={(key) => { setSelected(key); setPeriod("day"); }} />}
    <ComparisonTable rows={report.projects} title="برنامه و عملکرد پروژه‌ها" />
    <ComparisonTable rows={report.tasks} title="برنامه و عملکرد کارها" />
    {period === "day" && <Timeline report={report} records={records} />}
    {goals.length > 0 && <section className="stack">
      <h2>اهداف بازه</h2><div className={styles.cardGrid}>{goals.map((goal) => <GoalSummary goal={goal} asOf={day} key={goal.id} />)}</div>
    </section>}
    {period === "month" && <MonthlyStatus records={records} range={range} projectId={projectId} />}
    {review && stringField(review.data, "notes") && <Panel className="stack">
      <h2>{period === "day" ? "یادداشت روزانه" : "یادداشت هفتگی"}</h2><p>{stringField(review.data, "notes")}</p>
    </Panel>}
  </div>;
}
