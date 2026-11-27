"use client";
import { taskInHistory, useArchiveClock } from "@/features/tracking/archive";

import { useMemo, useState, type FormEvent } from "react";
import { Button, Field, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord, SaveRecord } from "@/lib/data/types";
import {
  addDays, dateKey, dayStart, formatClock, formatJalali, isDateKey, weekStart, wallDateTime,
} from "@/lib/dates";
import { includedSeconds } from "@/lib/tracking/metrics";
import type { TimeSession } from "@/lib/tracking/types";
import { JalaliDateInput } from "./date-input";
import {
  eventLabels, formatDuration, isClock, planTasks, plannedBlocks, readNumber, readString,
  type EventType, type ProposedBlock, type SchedulePreferences, type TaskDemand,
} from "./model";

type TemplateBlock = { title: string; start_time: string; end_time: string; event_type: EventType; is_fixed: boolean };
type Template = {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  rest_minutes: number;
  blocks?: TemplateBlock[];
};

export const builtInTemplates: Template[] = [
  { id: "study", title: "روز مطالعه", start_time: "08:00", end_time: "19:00", rest_minutes: 10 },
  { id: "university", title: "روز دانشگاه", start_time: "07:00", end_time: "20:00", rest_minutes: 15 },
  { id: "work", title: "روز کاری", start_time: "08:00", end_time: "18:00", rest_minutes: 10 },
  { id: "rest", title: "روز استراحت", start_time: "10:00", end_time: "16:00", rest_minutes: 25 },
  { id: "hybrid", title: "روز ترکیبی", start_time: "08:00", end_time: "20:00", rest_minutes: 15 },
];

export function getTemplate(record: PlannerRecord): Template {
  return {
    id: record.id, title: readString(record.data, "title"),
    start_time: readString(record.data, "start_time"), end_time: readString(record.data, "end_time"),
    rest_minutes: readNumber(record.data, "rest_minutes"), blocks: Array.isArray(record.data.blocks) ? record.data.blocks as TemplateBlock[] : [],
  };
}

type DraftBlock = { id: string; proposal: ProposedBlock; day: string; start: string; end: string };
interface Preview {
  drafts: DraftBlock[];
  remove: PlannerRecord[];
  capacity: number;
  overload: number;
  remaining: { task: TaskDemand; seconds: number }[];
  templateBlocks: TemplateBlock[];
}

const priority = { low: 1, medium: 2, high: 3 };
const reasons = { deadline: "مهلت انجام", priority: "اولویت کار", goal: "هدف هفتگی", estimate: "زمان تخمینی" };

function gapByProject(records: PlannerRecord[], sessions: TimeSession[], day: string, timeZone: string) {
  const result = new Map<string, number>();
  for (const { kind, data } of records) {
    const project = readString(data, "project_id");
    const goalFrom = readString(data, "start_date");
    const goalUntil = readString(data, "end_date");
    if (kind !== "goal" || data.goal_type !== "time" || data.period_type !== "week" || !project ||
      goalFrom > day || (goalUntil && goalUntil < day)) continue;
    const week = weekStart(day);
    const start = dayStart(goalFrom > week ? goalFrom : week, timeZone).valueOf();
    const end = dayStart(goalUntil && goalUntil < addDays(week, 7) ? addDays(goalUntil, 1) : addDays(week, 7), timeZone).valueOf();
    const progress = sessions.filter((session) => session.project_id === project)
      .reduce((total, session) => total + includedSeconds(session, start, end, timeZone), 0);
    result.set(project, Math.max(result.get(project) ?? 0, readNumber(data, "target_value") - progress));
  }
  return result;
}

function eventData(
  day: string, start: string, end: string, prefs: SchedulePreferences, options: Record<string, unknown>,
) {
  return {
    ...options, time_zone: prefs.timeZone,
    start_at: wallDateTime(day, start, prefs.timeZone).toISOString(),
    end_at: wallDateTime(day, end, prefs.timeZone).toISOString(),
  };
}

export function PlannerPanel({
  day, prefs, sessions, initialTemplate, onClose,
}: {
  day: string;
  prefs: SchedulePreferences;
  sessions: TimeSession[];
  initialTemplate?: string;
  onClose: () => void;
}) {
  const { records, saveMany } = useData();
  const now = useArchiveClock(records);
  const availableTasks = useMemo(() => records.filter((r) =>
    r.kind === "task" && !taskInHistory(r, now) && r.data.schedule_type !== "fixed" &&
    readNumber(r.data, "estimated_seconds") > 0,
  ), [records, now]);
  const templates = [...builtInTemplates, ...records.filter(({ kind }) => kind === "template").map(getTemplate)];
  const [chosen, setChosen] = useState(initialTemplate ?? "");
  const template = templates.find(({ id }) => id === chosen);
  const [selected, setSelected] = useState(() => new Set(availableTasks
    .filter(({ data }) => data.status !== "inbox" && readString(data, "scheduled_date") <= day)
    .map(({ id }) => id)));
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [templateApply, setTemplateApply] = useState(false);
  const displayDate = (date: string) => formatJalali(date, prefs.timeZone);

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPreview(undefined);
    const values = new FormData(event.currentTarget);
    const start = String(values.get("start"));
    const end = String(values.get("end"));
    const days = Number(values.get("days"));
    const rest = Number(values.get("rest"));
    if (end <= start || !Number.isInteger(days) || days < 1 || days > 7 || !Number.isInteger(rest) || rest < 0) {
      return setError("بازه کار، تعداد روزها و زمان استراحت را بررسی کنید.");
    }
    const gaps = gapByProject(records, sessions, day, prefs.timeZone);
    const through = addDays(day, days);
    const timeline = Array.from({ length: days }, (_, index) => {
      const date = addDays(day, index);
      return { date, blocks: plannedBlocks(records, date, prefs.timeZone) };
    });
    const removals = new Map<string, PlannerRecord>();
    if (replace) {
      for (const { blocks } of timeline) {
        for (const block of blocks) {
          if (block.fixed || block.locked || block.repeats || block.source.data.source !== "planner" ||
            !block.taskId || !selected.has(block.taskId) || block.start < dayStart(day, prefs.timeZone) ||
            block.end > dayStart(through, prefs.timeZone)) continue;
          removals.set(block.source.id, block.source);
        }
      }
    }

    const retainedSeconds = new Map<string, number>();
    const retained = new Set<string>();
    for (const { blocks } of timeline) {
      for (const block of blocks) {
        if (!block.taskId || removals.has(block.source.id) || retained.has(block.id)) continue;
        retained.add(block.id);
        const from = Math.max(block.start.valueOf(), dayStart(day, prefs.timeZone).valueOf());
        const to = Math.min(block.end.valueOf(), dayStart(through, prefs.timeZone).valueOf());
        retainedSeconds.set(block.taskId, (retainedSeconds.get(block.taskId) ?? 0) + (to - from) / 1000);
      }
    }
    const elapsedByTask = new Map<string, number>();
    for (const session of sessions) {
      if (!session.task_id) continue;
      elapsedByTask.set(session.task_id, (elapsedByTask.get(session.task_id) ?? 0) + includedSeconds(session));
    }
    let demands = availableTasks.filter(({ id }) => selected.has(id)).map(({ data, id }): TaskDemand => {
      const projectId = readString(data, "project_id") || undefined;
      const due = Date.parse(readString(data, "due_at"));
      return {
        id,
        title: readString(data, "title"), projectId,
        seconds: Math.max(readNumber(data, "estimated_seconds") - Math.ceil((retainedSeconds.get(id) ?? 0) + (elapsedByTask.get(id) ?? 0)), 0),
        dueAt: Number.isFinite(due) ? due : undefined,
        priority: priority[data.priority as keyof typeof priority] ?? priority.medium,
        goalGap: projectId ? gaps.get(projectId) : undefined,
      };
    }).filter(({ seconds }) => seconds > 0);

    const templateBlocks = templateApply ? template?.blocks ?? [] : [];
    const drafts: DraftBlock[] = [];
    let capacity = 0;
    const totalDemand = demands.reduce((sum, task) => sum + task.seconds, 0);
    for (const { date, blocks } of timeline) {
      const retainedBlocks = blocks.filter(({ source }) => !removals.has(source.id));
      const templateEvents = (date === day ? templateBlocks : []).map((block) => ({
        start: wallDateTime(date, block.start_time, prefs.timeZone).valueOf(),
        end: wallDateTime(date, block.end_time, prefs.timeZone).valueOf(),
      }));
      const result = planTasks({
        window: { start: wallDateTime(date, start, prefs.timeZone).valueOf(), end: wallDateTime(date, end, prefs.timeZone).valueOf() },
        commitments: [...retainedBlocks.map(({ start, end }) => ({ start: start.valueOf(), end: end.valueOf() })), ...templateEvents],
        tasks: demands, breakMinutes: rest,
      });
      capacity += result.capacitySeconds;
      demands = result.remaining.map(({ task, seconds }) => ({ ...task, seconds }));
      for (const proposal of result.proposals) {
        drafts.push({
          proposal, day: date, id: String(drafts.length),
          start: formatClock(new Date(proposal.start), prefs.timeZone, "en"),
          end: formatClock(new Date(proposal.end), prefs.timeZone, "en"),
        });
      }
    }
    setPreview({
      drafts, remove: [...removals.values()], capacity,
      overload: Math.max(totalDemand - capacity, 0),
      remaining: demands.map((task) => ({ task, seconds: task.seconds })),
      templateBlocks,
    });
  }

  function update(id: string, change: Partial<DraftBlock>) {
    setPreview((value) => value && { ...value, drafts: value.drafts.map((draft) => draft.id === id ? { ...draft, ...change } : draft) });
  }

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview) return;
    setError("");
    const remove = new Set(preview.remove.map(({ id }) => id));
    if (preview.remove.some(({ id, updated_at }) => records.find((record) => record.id === id)?.updated_at !== updated_at)) {
      return setError("بعضی بلوک‌ها تغییر کرده‌اند. دوباره پیش‌نمایش بسازید.");
    }
    if (preview.drafts.some((draft) => !availableTasks.some(({ id }) => id === draft.proposal.task.id))) {
      return setError("یکی از کارهای پیشنهادی تغییر کرده است. دوباره پیش‌نمایش بسازید.");
    }
    const next = [
      ...preview.templateBlocks.map((block) => ({
        day, start: block.start_time, end: block.end_time,
        fields: { title: block.title, event_type: block.event_type, is_fixed: block.is_fixed || block.event_type === "holiday", source: "template" },
      })),
      ...preview.drafts.map((draft) => ({
        day: draft.day, start: draft.start, end: draft.end,
        fields: {
          title: draft.proposal.task.title, event_type: "flexible", source: "planner",
          task_id: draft.proposal.task.id, project_id: draft.proposal.task.projectId,
        },
      })),
    ];
    if (!next.length && !remove.size) return;
    const prepared: SaveRecord[] = [];
    const seen: { start: number; end: number }[] = [];
    for (const block of next) {
      if (!isDateKey(block.day) || !isClock(block.start) || !isClock(block.end) || block.end <= block.start) {
        return setError("تاریخ و ساعت تمام بلوک‌ها را بررسی کنید.");
      }
      const data = eventData(block.day, block.start, block.end, prefs, block.fields);
      const start = Date.parse(data.start_at);
      const end = Date.parse(data.end_at);
      const reserved = plannedBlocks(records, block.day, prefs.timeZone).filter(({ source }) => !remove.has(source.id));
      if (end <= start || reserved.some((other) => start < other.end.valueOf() && end > other.start.valueOf()) ||
        seen.some((other) => start < other.end && end > other.start)) {
        return setError("بلوک‌ها با هم یا با برنامه ثبت‌شده تداخل دارند. زمان پیشنهاد را ویرایش کنید.");
      }
      seen.push({ start, end });
      prepared.push({ kind: "event", data });
    }

    setBusy(true);
    try {
      await saveMany(prepared, [...remove]);
      onClose();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "ثبت برنامه انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <Panel className="stack">
    <h2>برنامه‌ریزی روز</h2>
    <p>کارها را بر اساس مهلت، اولویت، کسری اهداف هفتگی و زمان آزاد بچینید.</p>
    <form className="stack" onSubmit={generate}>
      <div className="form-grid">
        <Field label="قالب روز"><select value={chosen} onChange={(event) => {
          setChosen(event.target.value);
          setTemplateApply(false);
        }}>
          <option value="">بازه کاری تنظیمات</option>
          {templates.map(({ id, title }) => <option value={id} key={id}>{title}</option>)}
        </select></Field>
        <Field label="آغاز زمان آزاد"><input key={`start:${chosen}`} type="time" name="start" dir="ltr" required defaultValue={template?.start_time ?? prefs.start} /></Field>
        <Field label="پایان زمان آزاد"><input key={`end:${chosen}`} type="time" name="end" dir="ltr" required defaultValue={template?.end_time ?? prefs.end} /></Field>
        <Field label="استراحت میان بلوک‌ها (دقیقه)"><input key={`rest:${chosen}`} type="number" name="rest" required min={0} max={120} defaultValue={template?.rest_minutes ?? prefs.rest} /></Field>
        <Field label="تعداد روزها برای تقسیم کار"><input type="number" name="days" min={1} max={7} required defaultValue={1} /></Field>
      </div>
      {Boolean(template?.blocks?.length) && <label className="row"><input type="checkbox" checked={templateApply}
        onChange={(event) => setTemplateApply(event.target.checked)} /> افزودن بلوک‌های قالب به روز اول</label>}
      <label className="row"><input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} /> برنامه‌ریزی مجدد بلوک‌های انعطاف‌پذیر پیشنهادشده</label>
      {availableTasks.length ? <fieldset className="stack">
        <legend>کارهای قابل برنامه‌ریزی</legend>
        {availableTasks.map(({ id, data }) => <label className="row" key={id}>
          <input type="checkbox" checked={selected.has(id)} onChange={(event) =>
            setSelected((current) => {
              const next = new Set(current);
              if (event.target.checked) next.add(id);
              else next.delete(id);
              return next;
            })} />
          {readString(data, "title")} · {formatDuration(readNumber(data, "estimated_seconds"), prefs.digits)}
        </label>)}
      </fieldset> : <p>برای دریافت پیشنهاد، یک کار منعطف با تخمین مدت ثبت کنید.</p>}
      <div className="actions"><Button type="submit">پیش‌نمایش پیشنهاد</Button><Button type="button" variant="ghost" onClick={onClose}>بستن</Button></div>
    </form>
    {preview && <form className="stack" onSubmit={apply}>
      <div className="actions"><h3>پیشنهاد برنامه</h3><span>زمان آزاد {formatDuration(preview.capacity, prefs.digits)}</span></div>
      {preview.overload > 0 && <p className="notice" role="status">{formatDuration(preview.overload, prefs.digits)} بیش از ظرفیت زمان آزاد برنامه‌ریزی شده است.</p>}
      {preview.remaining.length > 0 && <div>
        <strong>کارهای بدون زمان کافی</strong>
        <ul>{preview.remaining.map(({ task, seconds }) => <li key={task.id}>{task.title} · {formatDuration(seconds, prefs.digits)}</li>)}</ul>
      </div>}
      {preview.templateBlocks.length > 0 && <div>
        <strong>بلوک‌های قالب در {displayDate(day)}</strong>
        <ul>{preview.templateBlocks.map((block, index) => <li key={index}>
          {block.title} · <bdi dir="ltr">{block.start_time}–{block.end_time}</bdi> · {eventLabels[block.event_type]}
          <Button type="button" size="sm" variant="ghost" onClick={() => setPreview({
            ...preview, templateBlocks: preview.templateBlocks.filter((_, position) => position !== index),
          })}>حذف از پیشنهاد</Button>
        </li>)}</ul>
      </div>}
      {preview.drafts.length > 0 && <ul className="stack">{preview.drafts.map((draft) => <li key={draft.id} className="stack">
        <strong>{draft.proposal.task.title} · {reasons[draft.proposal.reason]}</strong>
        <div className="form-grid">
          <Field label="تاریخ"><JalaliDateInput value={draft.day} digits={prefs.digits} required onChange={(day) => update(draft.id, { day })} /></Field>
          <Field label="شروع"><input required type="time" dir="ltr" value={draft.start} onChange={(event) => update(draft.id, { start: event.target.value })} /></Field>
          <Field label="پایان"><input required type="time" dir="ltr" value={draft.end} onChange={(event) => update(draft.id, { end: event.target.value })} /></Field>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={() => setPreview({ ...preview, drafts: preview.drafts.filter(({ id }) => id !== draft.id) })}>حذف از پیشنهاد</Button>
      </li>)}</ul>}
      {preview.remove.length > 0 && <div>
        <p>بلوک‌های قبلی زیر با تأیید این پیشنهاد برداشته می‌شوند. خود کارها حفظ می‌شوند.</p>
        <ul>{preview.remove.map((record) => <li key={record.id}>{readString(record.data, "title")} · {displayDate(dateKey(new Date(readString(record.data, "start_at")), prefs.timeZone))}</li>)}</ul>
      </div>}
      {!preview.drafts.length && !preview.templateBlocks.length && !preview.remove.length && <p>در بازه انتخاب‌شده بلوکی برای ثبت آماده نیست.</p>}
      <div className="actions">
        <Button type="submit" disabled={busy || (!preview.drafts.length && !preview.templateBlocks.length && !preview.remove.length)}>تأیید و ثبت برنامه</Button>
        <Button type="button" variant="ghost" onClick={() => setPreview(undefined)}>رد پیشنهاد</Button>
      </div>
    </form>}
    {error && <p className="notice" role="alert">{error}</p>}
  </Panel>;
}
