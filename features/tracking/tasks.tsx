"use client";

import { ClipboardList, Inbox, Plus } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Badge, Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { addDays, dateKey, formatClock, formatJalali, wallDateTime } from "@/lib/dates";
import { elapsedSeconds, formatDuration } from "@/lib/tracking/metrics";
import { useTracking } from "@/lib/tracking/provider";
import {
  formError, formNumber, formTags, formText, getTitle, priorities, readNumber, readText, RecordOptions,
  taskStatuses, TextOptions, useTrackingPreferences,
} from "./shared";

import { ArchiveTabs, taskInHistory, useArchiveClock } from "./archive";

const repeatOptions = { none: "بدون تکرار", daily: "هر روز", weekly: "هر هفته" };
const scheduleOptions = { flexible: "منعطف", fixed: "ثابت" };

function isDescendant(task: PlannerRecord, parentId: string, tasks: PlannerRecord[]) {
  let parent = readText(task, "parent_task_id");
  const visited = new Set<string>();
  while (parent && !visited.has(parent)) {
    if (parent === parentId) return true;
    visited.add(parent);
    parent = readText(tasks.find(({ id }) => id === parent), "parent_task_id");
  }
  return false;
}

function TaskForm({ task, parent, initialProject, inbox, onClose }: {
  task?: PlannerRecord; parent?: PlannerRecord; initialProject?: string; inbox: boolean; onClose: () => void;
}) {
  const { records, save } = useData();
  const { digits, timeZone } = useTrackingPreferences();
  const [projectId, setProjectId] = useState(readText(task ?? parent, "project_id", initialProject));
  const [scheduled, setScheduled] = useState(readText(task, "scheduled_date"));
  const priorDue = readText(task, "due_at");
  const [due, setDue] = useState(priorDue ? dateKey(new Date(priorDue), timeZone) : "");
  const [end, setEnd] = useState(readText(task, "repeat_until"));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const projects = records.filter((record) => record.kind === "project" && (record.id === projectId || record.data.status !== "archived"));
  const tasks = records.filter((record) => record.kind === "task");
  const parents = tasks.filter((record) =>
    record.id !== task?.id && (!task || !isDescendant(record, task.id, tasks))
    && (!projectId || !record.data.project_id || record.data.project_id === projectId),
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const status = formText(form, "status") || (inbox ? "inbox" : "todo");
    const repeat = formText(form, "repeat");
    const parentId = formText(form, "parent_task_id");
    const parentProject = readText(parents.find(({ id }) => id === parentId), "project_id");
    const minutes = formNumber(form, "minutes");
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 525600) return setError("تخمین زمان معتبر نیست.");
    if (repeat !== "none" && !scheduled) return setError("برای کار تکرارشونده، تاریخ برنامه‌ریزی را مشخص کنید.");
    if (scheduled && end && end < scheduled) return setError("پایان تکرار باید پس از تاریخ برنامه‌ریزی باشد.");
    setError("");
    setSaving(true);
    try {
      await save("task", {
        ...task?.data,
        title: formText(form, "title"),
        description: formText(form, "description"),
        project_id: projectId || parentProject || undefined,
        parent_task_id: parentId || undefined,
        priority: formText(form, "priority"),
        status,
        smart: form.has("automatic") && !!due && minutes > 0 && status !== "inbox" && formText(form, "schedule_type") !== "fixed" && repeat === "none",
        estimated_seconds: Math.round(minutes * 60),
        scheduled_date: scheduled || undefined,
        due_at: due ? wallDateTime(due, formText(form, "due_time") || "23:59", timeZone).toISOString() : undefined,
        completed_at: status === "done" ? readText(task, "completed_at", new Date().toISOString()) : undefined,
        tags: formTags(form),
        note: formText(form, "note"),
        schedule_type: formText(form, "schedule_type"),
        repeat,
        repeat_until: end || undefined,
      }, task?.id);
      onClose();
    } catch (cause) {
      setError(formError(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel className="stack">
      <h2>{task ? "ویرایش کار" : parent ? "افزودن زیرکار" : "افزودن کار"}</h2>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="عنوان کار"><input required name="title" autoFocus maxLength={240} defaultValue={readText(task, "title")} /></Field>
          <Field label="پروژه">
            <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">بدون پروژه</option><RecordOptions options={projects} />
            </select>
          </Field>
          <Field label="کار والد"><select name="parent_task_id" defaultValue={parent?.id ?? readText(task, "parent_task_id")}>
            <option value="">ندارد</option><RecordOptions options={parents} />
          </select></Field>
          <Field label="وضعیت"><select name="status" defaultValue={readText(task, "status", inbox ? "inbox" : "todo")}>
            <TextOptions options={taskStatuses} />
          </select></Field>
          <Field label="اولویت"><select name="priority" defaultValue={readText(task, "priority", "medium")}><TextOptions options={priorities} /></select></Field>
          <Field label="تخمین زمان به دقیقه"><input name="minutes" inputMode="decimal" dir="ltr" defaultValue={readNumber(task, "estimated_seconds") / 60 || ""} /></Field>
          <Field label="تاریخ برنامه‌ریزی"><JalaliDateInput value={scheduled} onChange={setScheduled} digits={digits} /></Field>
          <Field label="تاریخ موعد"><JalaliDateInput value={due} onChange={setDue} digits={digits} /></Field>
          <Field label="ساعت موعد"><input type="time" dir="ltr" name="due_time" defaultValue={priorDue ? formatClock(new Date(priorDue), timeZone, "en") : ""} /></Field>
          <Field label="نوع زمان‌بندی"><select name="schedule_type" defaultValue={readText(task, "schedule_type", "flexible")}>
            <TextOptions options={scheduleOptions} />
          </select></Field>
          <label className="row"><input type="checkbox" name="automatic" defaultChecked={task?.data.smart !== false} /> زمان‌بندی خودکار کار منعطف با موعد و تخمین زمان</label>
          <Field label="تکرار"><select name="repeat" defaultValue={readText(task, "repeat", "none")}><TextOptions options={repeatOptions} /></select></Field>
          <Field label="پایان تکرار"><JalaliDateInput value={end} onChange={setEnd} digits={digits} /></Field>
          <Field label="برچسب‌ها" hint="با ویرگول جدا کنید."><input name="tags" defaultValue={Array.isArray(task?.data.tags) ? task.data.tags.join("، ") : ""} /></Field>
          <Field label="توضیحات"><textarea name="description" maxLength={8000} defaultValue={readText(task, "description")} /></Field>
          <Field label="یادداشت"><textarea name="note" maxLength={8000} defaultValue={readText(task, "note")} /></Field>
        </div>
        {error && <p role="alert" className="danger-text">{error}</p>}
        <div className="actions"><Button disabled={saving}>ذخیرهٔ کار</Button><Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
      </form>
    </Panel>
  );
}

export function TasksPage({ inbox = false, initialOpen = false, initialProject = "" }: {
  inbox?: boolean; initialOpen?: boolean; initialProject?: string;
}) {
  const { records, save, saveMany, remove, loading } = useData();
  const { sessions } = useTracking();
  const { timeZone, formatNumber } = useTrackingPreferences();
  const [editor, setEditor] = useState<{ task?: PlannerRecord; parent?: PlannerRecord } | null>(initialOpen ? {} : null);
  const [search, setSearch] = useState("");
  const [project, setProject] = useState(initialProject);
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [sort, setSort] = useState("newest");
  const [error, setError] = useState("");
  const [changing, setChanging] = useState<string | null>(null);
  const projects = records.filter((record) => record.kind === "project");
  const tasks = records.filter((record) => record.kind === "task");
  const [history, setHistory] = useState(false);
  const now = useArchiveClock(records);
  const relevant = tasks.filter((task) => inbox === (task.data.status === "inbox"));
  const shown = relevant.filter((task) => {
    const matchesSearch = [getTitle(task), readText(task, "description"), readText(task, "note"),
      Array.isArray(task.data.tags) ? task.data.tags.join(" ") : ""].some((text) => text.toLocaleLowerCase("fa").includes(search.trim().toLocaleLowerCase("fa")));
    return taskInHistory(task, now) === history && matchesSearch && (!project || task.data.project_id === project) && (!status || task.data.status === status)
      && (!priority || readText(task, "priority", "medium") === priority);
  }).sort((first, second) => {
    if (sort === "title") return getTitle(first).localeCompare(getTitle(second), "fa");
    if (sort === "due") return readText(first, "due_at", "~").localeCompare(readText(second, "due_at", "~"));
    if (sort === "priority") {
      const order = ["high", "medium", "low"];
      return order.indexOf(readText(first, "priority", "medium")) - order.indexOf(readText(second, "priority", "medium"));
    }
    return second.created_at.localeCompare(first.created_at);
  });
  const actual = useMemo(() => {
    const result = new Map<string, number>();
    for (const session of sessions) if (session.task_id) {
      result.set(session.task_id, (result.get(session.task_id) ?? 0) + elapsedSeconds(session));
    }
    return result;
  }, [sessions]);

  async function quickAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const title = formText(new FormData(element), "title");
    if (!title) return;
    setError("");
    setChanging("quick");
    try {
      await save("task", { title, status: "inbox", priority: "medium" });
      element.reset();
    } catch (cause) {
      setError(formError(cause));
    } finally {
      setChanging(null);
    }
  }

  async function changeStatus(task: PlannerRecord, next: string) {
    if (changing) return;
    setError("");
    setChanging(task.id);
    try {
      const record = {
        ...task.data, status: next, completed_at: next === "done" ? new Date().toISOString() : undefined,
      };
      const repeat = readText(task, "repeat");
      const original = readText(task, "scheduled_date");
      const end = readText(task, "repeat_until");
      const scheduled = original && next === "done" && (repeat === "daily" || repeat === "weekly")
        ? addDays(original, repeat === "daily" ? 1 : 7) : "";
      if (scheduled && (!end || scheduled <= end)) {
        const dueAt = readText(task, "due_at");
        const offset = (Date.parse(scheduled) - Date.parse(original)) / 86_400_000;
        const newDue = dueAt ? wallDateTime(
          addDays(dateKey(new Date(dueAt), timeZone), offset), formatClock(new Date(dueAt), timeZone, "en"), timeZone,
        ).toISOString() : undefined;
        await saveMany([
          { kind: "task", id: task.id, data: record },
          { kind: "task", data: { ...task.data, status: "todo", scheduled_date: scheduled, due_at: newDue, completed_at: undefined } },
        ]);
      } else {
        await save("task", record, task.id);
      }
    } catch (cause) {
      setError(formError(cause));
    } finally {
      setChanging(null);
    }
  }

  async function deleteTask(task: PlannerRecord) {
    if (!window.confirm(`کار «${getTitle(task)}» حذف شود؟ سوابق زمانی و زیرکارها حفظ خواهند شد.`)) return;
    setError("");
    try {
      await remove(task.id);
    } catch (cause) {
      setError(formError(cause));
    }
  }

  return (
    <div className="stack">
      <PageHeader title={inbox ? "صندوق ورودی" : "کارها"} description={inbox ? "ایده یا کار را سریع ثبت کنید و بعداً جزئیاتش را تعیین کنید." : "کارها را سازمان‌دهی کنید و تخمین زمان را با عملکرد واقعی مقایسه کنید."}
        actions={<Button onClick={() => setEditor({})}><Plus size={18} /> افزودن کار</Button>} />
      {inbox && <Panel><form className="tracking-quick-add" onSubmit={quickAdd}>
        <Field label="ثبت سریع"><input name="title" placeholder="چه کاری باید انجام شود؟" required maxLength={240} /></Field>
        <Button disabled={changing !== null}>افزودن به صندوق</Button>
      </form></Panel>}
      {editor && <TaskForm key={editor.task?.id ?? editor.parent?.id ?? "new"} task={editor.task} parent={editor.parent}
        initialProject={project} inbox={inbox} onClose={() => setEditor(null)} />}
      {error && <p role="alert" className="notice">{error}</p>}
      <ArchiveTabs history={history} onChange={(value) => { setHistory(value); setStatus(""); }} label="کارهای انجام‌شده و گذشته" count={relevant.filter((r) => taskInHistory(r, now)).length} />
      {relevant.length > 0 && (
        <Panel className="form-grid">
          <Field label="جست‌وجو"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="عنوان یا برچسب" /></Field>
          <Field label="پروژه"><select value={project} onChange={(event) => setProject(event.target.value)}><option value="">همهٔ پروژه‌ها</option><RecordOptions options={projects} /></select></Field>
          {!inbox && <Field label="وضعیت"><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">همهٔ وضعیت‌ها</option><TextOptions options={Object.fromEntries(Object.entries(taskStatuses).filter(([key]) => key !== "inbox"))} /></select></Field>}
          <Field label="اولویت"><select value={priority} onChange={(event) => setPriority(event.target.value)}><option value="">همهٔ اولویت‌ها</option><TextOptions options={priorities} /></select></Field>
          <Field label="مرتب‌سازی"><select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="newest">تازه‌ترین</option><option value="title">عنوان</option><option value="due">موعد</option><option value="priority">اولویت</option>
          </select></Field>
        </Panel>
      )}
      {shown.length === 0 && !editor && (
        <Panel><EmptyState icon={inbox ? Inbox : ClipboardList} title={loading ? "در حال بارگیری…" : relevant.length
          ? "کاری با این فیلتر پیدا نشد." : inbox ? "صندوق ورودی خالی است." : "هنوز کاری ثبت نکرده‌اید."}
          action={!loading && !inbox && relevant.length === 0 && <Button onClick={() => setEditor({})}>افزودن اولین کار</Button>} /></Panel>
      )}
      {shown.map((task) => {
        const taskStatus = readText(task, "status", "todo") as keyof typeof taskStatuses;
        const projectName = task.data.project_id ? getTitle(projects.find(({ id }) => id === task.data.project_id), "پروژهٔ حذف‌شده") : "";
        const parent = tasks.find(({ id }) => id === task.data.parent_task_id);
        const due = readText(task, "due_at");
        const scheduled = readText(task, "scheduled_date");
        const isLate = due && Date.parse(due) <= now && !["done", "cancelled"].includes(taskStatus);
        const slots = records.filter((r) => r.kind === "event" && r.data.task_id === task.id && r.data.start_at && r.data.end_at)
          .sort((a,b) => Date.parse(String(a.data.start_at)) - Date.parse(String(b.data.start_at)));
        const estimated = readNumber(task, "estimated_seconds");
        const logged = actual.get(task.id) ?? 0;
        return (
          <Panel className="tracking-task" key={task.id}>
            <input type="checkbox" className="tracking-checkbox" aria-label={`تکمیل ${getTitle(task)}`}
              checked={taskStatus === "done"} disabled={changing !== null || taskStatus === "cancelled"}
              onChange={() => void changeStatus(task, taskStatus === "done" ? "todo" : "done")} />
            <div className="stack">
              <div className="tracking-summary">
                <h2>{getTitle(task)}</h2>
                <Badge tone={taskStatus === "done" ? "green" : "neutral"}>{taskStatuses[taskStatus]}</Badge>
                <Badge tone={task.data.priority === "high" ? "amber" : "neutral"}>{priorities[readText(task, "priority", "medium") as keyof typeof priorities]}</Badge>
                {isLate && <Badge tone="red">گذشته از موعد</Badge>}
              </div>
              {slots.map((slot) => {
                const start = new Date(String(slot.data.start_at)), end = new Date(String(slot.data.end_at));
                const endDate = dateKey(end, timeZone) === dateKey(start, timeZone) ? "" : formatJalali(end, timeZone) + "، ";
                return <small key={slot.id}>زمان انجام · {formatNumber(formatJalali(start, timeZone))}، {formatNumber(formatClock(start, timeZone))} تا {formatNumber(endDate + formatClock(end, timeZone))}</small>;
              })}
              {!slots.length && task.data.smart === true && !history && <small>هنوز زمانی اختصاص نیافته است.</small>}
              {(projectName || parent) && <small className="muted">{[projectName, parent && `زیرکار ${getTitle(parent)}`].filter(Boolean).join(" · ")}</small>}
              {readText(task, "description") && <p>{readText(task, "description")}</p>}
              <div className="tracking-summary muted">
                {scheduled && <small>برنامهٔ {formatNumber(formatJalali(scheduled, timeZone))}</small>}
                {due && <small>موعد {formatNumber(formatJalali(due, timeZone))}، {formatNumber(formatClock(new Date(due), timeZone))}</small>}
                {(estimated > 0 || logged > 0) && <small>تخمین {formatNumber(formatDuration(estimated))} · واقعی {formatNumber(formatDuration(logged))}</small>}
                {estimated > 0 && logged > 0 && estimated !== logged && <small>اختلاف {formatNumber(formatDuration(Math.abs(logged - estimated)))} {logged > estimated ? "بیشتر" : "کمتر"}</small>}
              </div>
              {Array.isArray(task.data.tags) && task.data.tags.length > 0 &&
                <div className="tracking-summary">{task.data.tags.map((tag, index) => <Badge key={index}>{String(tag)}</Badge>)}</div>}
            </div>
            <div className="actions">
              {!inbox && !history && !slots.length && !task.data.smart && due && estimated > 0 && task.data.schedule_type !== "fixed" && (!task.data.repeat || task.data.repeat === "none") &&
                <Button variant="secondary" size="sm" disabled={changing !== null} onClick={async () => {
                  setChanging(task.id);
                  try { await save("task", { ...task.data, smart: true }, task.id); }
                  catch (cause) { setError(formError(cause)); }
                  finally { setChanging(null); }
                }}>پیدا کردن زمان انجام</Button>}
              {inbox && <Button variant="secondary" size="sm" disabled={changing !== null} onClick={() => void changeStatus(task, "todo")}>انتقال به کارها</Button>}
              <Button variant="outline" size="sm" onClick={() => setEditor({ task })}>ویرایش</Button>
              <Button variant="ghost" size="sm" onClick={() => setEditor({ parent: task })}>زیرکار</Button>
              {inbox && <Button variant="ghost" size="sm" disabled={changing !== null} onClick={() => void changeStatus(task, "cancelled")}>بایگانی</Button>}
              <Button variant="ghost" size="sm" onClick={() => void deleteTask(task)}>حذف</Button>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}
