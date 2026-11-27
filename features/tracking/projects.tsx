"use client";

import Link from "next/link";
import { Archive, FolderKanban, Play, Plus } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Badge, Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { ArchiveTabs, useArchiveClock } from "./archive";
import { dateKey, formatJalali } from "@/lib/dates";
import { elapsedSeconds, formatDuration } from "@/lib/tracking/metrics";
import { useTracking } from "@/lib/tracking/provider";
import {
  formError, formText, getTitle, priorities, projectStatuses, readNumber, readText,
  TextOptions, useTrackingPreferences,
} from "./shared";

function ProjectForm({ project, onClose }: { project?: PlannerRecord; onClose: () => void }) {
  const { save } = useData();
  const { digits } = useTrackingPreferences();
  const [start, setStart] = useState(readText(project, "start_date"));
  const [end, setEnd] = useState(readText(project, "end_date"));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const status = formText(form, "status");
    setError("");
    setSaving(true);
    try {
      await save("project", {
        title: formText(form, "title"),
        description: formText(form, "description"),
        color: formText(form, "color"),
        icon: formText(form, "icon"),
        category: formText(form, "category"),
        priority: formText(form, "priority"),
        status,
        start_date: start || undefined,
        end_date: end || undefined,
        note: formText(form, "note"),
        completed_at: status === "archived" ? project?.data.completed_at : undefined,
        archived_at: status === "archived" ? readText(project, "archived_at", new Date().toISOString()) : undefined,
      }, project?.id);
      onClose();
    } catch (cause) {
      setError(formError(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel className="stack">
      <h2>{project ? "ویرایش پروژه" : "ایجاد پروژه"}</h2>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <Field label="نام پروژه"><input autoFocus required name="title" maxLength={240} defaultValue={readText(project, "title")} /></Field>
          <Field label="دسته‌بندی"><input name="category" maxLength={240} defaultValue={readText(project, "category")} /></Field>
          <Field label="رنگ"><input name="color" type="color" defaultValue={readText(project, "color", "#467b63")} /></Field>
          <Field label="نماد"><input name="icon" maxLength={16} placeholder="اختیاری" defaultValue={readText(project, "icon")} /></Field>
          <Field label="اولویت"><select name="priority" defaultValue={readText(project, "priority", "medium")}><TextOptions options={priorities} /></select></Field>
          <Field label="وضعیت"><select name="status" defaultValue={readText(project, "status", "active")}><TextOptions options={projectStatuses} /></select></Field>
          <Field label="تاریخ شروع"><JalaliDateInput value={start} onChange={setStart} digits={digits} /></Field>
          <Field label="تاریخ پایان"><JalaliDateInput value={end} onChange={setEnd} digits={digits} /></Field>
          <Field label="توضیحات"><textarea name="description" maxLength={8000} defaultValue={readText(project, "description")} /></Field>
          <Field label="یادداشت"><textarea name="note" maxLength={8000} defaultValue={readText(project, "note")} /></Field>
        </div>
        {error && <p role="alert" className="danger-text">{error}</p>}
        <div className="actions">
          <Button disabled={saving}>ذخیرهٔ پروژه</Button>
          <Button type="button" variant="ghost" onClick={onClose}>انصراف</Button>
        </div>
      </form>
    </Panel>
  );
}

export function ProjectsPage({ initialOpen = false }: { initialOpen?: boolean }) {
  const { records, loading, save, remove } = useData();
  const { sessions, timer, act, busy, online, error: timerError } = useTracking();
  const { formatNumber, timeZone } = useTrackingPreferences();
  const today = dateKey(new Date(useArchiveClock(records)), timeZone);
  const [history, setHistory] = useState(false);
  const past = (r: PlannerRecord) => r.data.status === "archived" || String(r.data.end_date || "9999") < today;
  const [editor, setEditor] = useState<string | null>(initialOpen ? "new" : null);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("newest");
  const [error, setError] = useState("");
  const projects = records.filter((record) => record.kind === "project");
  const totals = useMemo(() => {
    const values = new Map<string, number>();
    for (const session of sessions) values.set(session.project_id, (values.get(session.project_id) ?? 0) + elapsedSeconds(session));
    return values;
  }, [sessions]);
  const visible = projects.filter((project) => {
    return past(project) === history && (!filter || readText(project, "status", "active") === filter)
      && [getTitle(project), readText(project, "description"), readText(project, "category")]
        .some((value) => value.toLocaleLowerCase("fa").includes(search.trim().toLocaleLowerCase("fa")));
  }).sort((first, second) => {
    if (sort === "time") return (totals.get(second.id) ?? 0) - (totals.get(first.id) ?? 0);
    if (sort === "title") return getTitle(first).localeCompare(getTitle(second), "fa");
    return second.created_at.localeCompare(first.created_at);
  });

  async function setArchived(project: PlannerRecord, completed = false) {
    const archived = readText(project, "status") === "archived";
    setError("");
    try {
      await save("project", {
        ...project.data, status: archived ? "active" : "archived",
        completed_at: completed ? new Date().toISOString() : undefined,
        archived_at: archived ? undefined : new Date().toISOString(),
      }, project.id);
    } catch (cause) {
      setError(formError(cause));
    }
  }

  async function deleteProject(project: PlannerRecord) {
    if (!window.confirm(`پروژهٔ «${getTitle(project)}» حذف شود؟ زمان‌های ثبت‌شده در تاریخچه باقی می‌مانند.`)) return;
    setError("");
    try {
      await remove(project.id);
      if (selected === project.id) setSelected(null);
    } catch (cause) {
      setError(formError(cause));
    }
  }

  const detail = projects.find(({ id }) => id === selected);
  const editProject = projects.find(({ id }) => id === editor);
  const detailTasks = detail ? records.filter((row) => row.kind === "task" && row.data.project_id === detail.id) : [];
  const detailGoals = detail ? records.filter((row) => row.kind === "goal" && row.data.project_id === detail.id) : [];
  const detailSessions = detail ? sessions.filter((row) => row.project_id === detail.id).sort((a, b) => b.created_at.localeCompare(a.created_at)) : [];

  return (
    <div className="stack">
      <PageHeader title="پروژه‌ها" description="زمان، کارها و اهداف هر پروژه را یک‌جا ببینید."
        actions={<Button onClick={() => setEditor("new")}><Plus size={18} /> افزودن پروژه</Button>} />
      <ArchiveTabs history={history} onChange={(v) => {setHistory(v); setFilter(""); setSelected(null);}} label="پروژه‌های پایان‌یافته و بایگانی" count={projects.filter(past).length} />
      {editor && <ProjectForm key={editor} project={editProject} onClose={() => setEditor(null)} />}
      {error && <p role="alert" className="notice">{error}</p>}
      {timerError && <p role="alert" className="notice">{timerError}</p>}
      {projects.length === 0 && !editor && (
        <Panel><EmptyState icon={FolderKanban} title={loading ? "در حال خواندن پروژه‌ها…" : "هنوز پروژه‌ای ایجاد نکرده‌اید."}
          action={!loading && <Button onClick={() => setEditor("new")}>ایجاد اولین پروژه</Button>} /></Panel>
      )}
      {projects.length > 0 && (
        <>
          <Panel className="form-grid">
            <Field label="جست‌وجو"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="نام، توضیح یا دسته‌بندی" /></Field>
            <Field label="وضعیت"><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">همه</option><TextOptions options={projectStatuses} /></select></Field>
            <Field label="مرتب‌سازی"><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">تازه‌ترین</option><option value="title">نام</option><option value="time">زمان ثبت‌شده</option></select></Field>
          </Panel>
          <div className="tracking-card-grid">
            {visible.map((project) => {
              const status = readText(project, "status", "active") as keyof typeof projectStatuses;
              const active = timer?.project_id === project.id;
              return (
                <Panel className="stack" key={project.id}>
                  <div className="tracking-card-heading">
                    <span className="tracking-project-icon" style={{ "--project-color": readText(project, "color", "#467b63") } as React.CSSProperties}>
                      {readText(project, "icon") || <FolderKanban size={19} />}
                    </span>
                    <div>
                      <h2>{getTitle(project)}</h2>
                      {readText(project, "category") && <small className="muted">{readText(project, "category")}</small>}
                    </div>
                    <Badge tone={status === "active" ? "green" : "neutral"}>{project.data.completed_at ? "انجام‌شده" : status !== "archived" && past(project) ? "پایان‌یافته" : projectStatuses[status]}</Badge>
                  </div>
                  {readText(project, "description") && <p>{readText(project, "description")}</p>}
                  <p className="muted">{formatNumber(formatDuration(totals.get(project.id) ?? 0))} ثبت‌شده</p>
                  <div className="actions">
                    {status !== "archived" && (active
                      ? <Link href="/timers" className="button btn-secondary btn-sm">تایمر جاری</Link>
                      : <Button type="button" size="sm" disabled={busy || !online} onClick={() => void act({ action: "start", projectId: project.id })}><Play size={15} /> {timer ? "تعویض تایمر" : "شروع تایمر"}</Button>)}
                    <Button variant="outline" size="sm" onClick={() => setSelected(selected === project.id ? null : project.id)}>جزئیات</Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditor(project.id)}>ویرایش</Button>
                    {status !== "archived" && <Button size="sm" variant="outline" onClick={() => void setArchived(project, true)}>تکمیل پروژه</Button>}
                    <Button variant="ghost" title={status === "archived" ? "بازگردانی پروژه" : "بایگانی پروژه"}
                      size="sm" onClick={() => void setArchived(project)}><Archive size={15} /> {status === "archived" ? "بازگردانی" : "بایگانی"}</Button>
                    <Button variant="ghost" size="sm" onClick={() => void deleteProject(project)}>حذف</Button>
                  </div>
                </Panel>
              );
            })}
          </div>
          {visible.length === 0 && <Panel><EmptyState title="پروژه‌ای با این فیلتر پیدا نشد." /></Panel>}
        </>
      )}
      {detail && (
        <Panel className="stack">
          <h2>جزئیات {getTitle(detail)}</h2>
          <div className="tracking-summary">
            {readText(detail, "start_date") && <span>شروع {formatNumber(formatJalali(readText(detail, "start_date")))}</span>}
            {readText(detail, "end_date") && <span>پایان {formatNumber(formatJalali(readText(detail, "end_date")))}</span>}
            <span>{formatNumber(detailTasks.length)} کار</span>
            <span>{formatNumber(detailSessions.length)} جلسه</span>
          </div>
          {readText(detail, "note") && <p>{readText(detail, "note")}</p>}
          <div className="form-grid">
            <div className="stack"><h3>کارها</h3>
              {detailTasks.length ? detailTasks.map((task) => <span key={task.id}>{getTitle(task)}</span>) : <small className="muted">کاری ثبت نشده است.</small>}
              <Link href={`/tasks?project=${detail.id}`} className="text-link">مدیریت کارها</Link>
            </div>
            <div className="stack"><h3>اهداف</h3>
              {detailGoals.length ? detailGoals.map((goal) => <span key={goal.id}>{getTitle(goal)} {goal.data.goal_type === "time" && formatNumber(formatDuration(readNumber(goal, "target_value")))}</span>) : <small className="muted">هدفی ثبت نشده است.</small>}
              <Link href="/goals" className="text-link">مدیریت اهداف</Link>
            </div>
            <div className="stack"><h3>آخرین جلسه‌ها</h3>
              {detailSessions.length ? detailSessions.slice(0, 5).map((session) => (
                <span key={session.id}>{session.title || formatNumber(formatJalali(session.local_date ?? session.started_at ?? session.created_at))} · {formatNumber(formatDuration(elapsedSeconds(session)))}</span>
              )) : <small className="muted">جلسه‌ای ثبت نشده است.</small>}
              <Link href={`/timers?project=${detail.id}`} className="text-link">تاریخچهٔ پروژه</Link>
              <Link href="/reports" className="text-link">گزارش‌ها</Link>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
