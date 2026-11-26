import { z } from "zod";
import { activityReport, periodRange } from "@/features/insights/model";
import { plannedBlocks } from "@/features/scheduling/model";
import { recordDataSchema, recordKindSchema } from "@/lib/data/validation";
import type { PlannerRecord, RecordKind, SaveRecord } from "@/lib/data/types";
import { addDays, dateKey, formatJalaliNumeric, todayKey } from "@/lib/dates";
import type { TimeSession } from "@/lib/tracking/types";

const title = z.string().trim().min(1).max(240);
const priority = z.enum(["low", "medium", "high"]);
const datetime = z.iso.datetime({ offset: true });
const eventType = z.enum(["flexible", "study", "exercise", "personal", "meeting", "break", "fixed", "holiday"]);
const scheduleType = z.enum(["fixed", "flexible"]);

const planSchema = z.strictObject({
  version: z.literal(1),
  projects: z.array(z.strictObject({ title })).max(500).default([]),
  tasks: z.array(z.strictObject({
    title, project: title.optional(), date: z.iso.date().optional(),
    estimated_minutes: z.number().int().min(0).max(525_600).optional(),
    priority: priority.optional(), deadline: datetime.optional(), schedule_type: scheduleType.optional(),
  })).max(500).default([]),
  events: z.array(z.strictObject({
    title, project: title.optional(), start_at: datetime, end_at: datetime,
    is_fixed: z.boolean().optional(), event_type: eventType.optional(),
  }).refine(value => {
    const duration = Date.parse(value.end_at) - Date.parse(value.start_at);
    return duration > 0 && duration <= 31 * 86_400_000;
  })).max(500).default([]),
});

const backupSchema = z.strictObject({
  schema: z.literal("myplanner-backup"),
  version: z.literal(1),
  owner_id: z.uuid(),
  exported_at: datetime,
  records: z.array(z.strictObject({
    id: z.uuid(), kind: recordKindSchema, data: z.record(z.string(), z.unknown()),
    created_at: datetime, updated_at: datetime,
  })),
  sessions: z.array(z.unknown()),
  reports: z.array(z.unknown()),
});

const relationKinds = {
  project_id: "project",
  parent_task_id: "task",
  task_id: "task",
  habit_id: "habit",
  subject_id: "subject",
  resource_id: "resource",
  chapter_id: "chapter",
  topic_id: "topic",
} as const satisfies Record<string, RecordKind>;

const labels: Record<RecordKind, string> = {
  project: "پروژه", task: "کار", event: "رویداد", class: "کلاس", goal: "هدف", habit: "عادت",
  habit_log: "ثبت عادت", review: "مرور", template: "قالب", subject: "درس", resource: "منبع",
  chapter: "فصل", topic: "مبحث", test: "آزمون تمرینی", study_review: "مرور مطالعه", exam: "تاریخ آزمون",
  settings: "تنظیمات", study_settings: "تنظیمات مطالعه",
};

type PreviewItem = { title: string; kind: string; note?: string };

export interface ImportPreview {
  mode: "plan" | "backup";
  entries: SaveRecord[];
  items: PreviewItem[];
  warnings: string[];
  overlaps: string[];
  skipped: number;
}

function displayTitle(record: PlannerRecord) {
  return typeof record.data.title === "string" && record.data.title ? record.data.title : labels[record.kind];
}

function normalized(value: unknown) {
  return typeof value === "string"
    ? value.normalize("NFKC").trim().replace(/[كي]/g, letter => letter === "ك" ? "ک" : "ی")
      .replace(/\s+/g, " ").toLocaleLowerCase("fa")
    : "";
}

function addEntry(preview: ImportPreview, kind: RecordKind, data: Record<string, unknown>, note?: string, id = crypto.randomUUID()) {
  const parsed = recordDataSchema(kind).safeParse(data);
  if (!parsed.success) throw new Error(`مقادیر «${labels[kind]}» با ساختار برنامه سازگار نیست.`);
  const entry = { id, kind, data: parsed.data, createOnly: true };
  preview.entries.push(entry);
  preview.items.push({ kind: labels[kind], title: typeof data.title === "string" ? data.title : labels[kind], note });
  return id;
}

function emptyPreview(mode: ImportPreview["mode"]): ImportPreview {
  return { mode, entries: [], items: [], warnings: [], overlaps: [], skipped: 0 };
}

function checkSize(preview: ImportPreview) {
  if (preview.entries.length > 500) throw new Error("در هر بار می‌توانید حداکثر ۵۰۰ رکورد جدید ذخیره کنید.");
  if (new TextEncoder().encode(JSON.stringify(preview.entries)).byteLength > 1_800_000) {
    throw new Error("حجم رکوردهای جدید برای یک ذخیره زیاد است.");
  }
  return preview;
}

function planPreview(input: unknown, records: PlannerRecord[], timeZone: string, digits: "fa" | "en") {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path.join(".") || "version";
    throw new Error(`ساختار برنامه معتبر نیست. فیلد ${path} را بررسی کنید.`);
  }
  const preview = emptyPreview("plan");
  const projectIds = new Map<string, string[]>();
  for (const record of records) {
    if (record.kind !== "project" || record.data.status === "archived") continue;
    const key = normalized(record.data.title);
    projectIds.set(key, [...projectIds.get(key) ?? [], record.id]);
  }
  function projectId(name?: string) {
    if (!name) return undefined;

    const match = projectIds.get(normalized(name));
    if (!match?.length) throw new Error(`پروژهٔ «${name}» پیدا نشد. آن را به projects اضافه کنید یا نام پروژهٔ موجود را وارد کنید.`);
    if (match.length > 1) throw new Error(`چند پروژه با نام «${name}» وجود دارد. نام پروژه‌ها را متمایز کنید.`);
    return match[0];
  }
  for (const project of parsed.data.projects) {
    const key = normalized(project.title);
    if (projectIds.has(key)) {
      projectId(project.title);
      preview.skipped += 1;
      continue;
    }
    projectIds.set(key, [addEntry(preview, "project", { title: project.title, status: "active" })]);
  }

  const taskKey = (data: Record<string, unknown>) => JSON.stringify([
    normalized(data.title), data.project_id || "", data.scheduled_date || "",
  ]);
  const tasks = new Set(records.filter(({ kind }) => kind === "task").map(({ data }) => taskKey(data)));
  for (const task of parsed.data.tasks) {
    const data = {
      title: task.title, project_id: projectId(task.project),
      status: task.project || task.date ? "todo" : "inbox",
      scheduled_date: task.date, estimated_seconds: (task.estimated_minutes ?? 0) * 60,
      priority: task.priority ?? "medium", schedule_type: task.schedule_type ?? "flexible", due_at: task.deadline,
    };
    const key = taskKey(data);
    if (tasks.has(key)) {
      preview.skipped += 1;
      continue;
    }
    tasks.add(key);
    addEntry(preview, "task", data, task.date ? formatJalaliNumeric(task.date, digits) : undefined);
  }

  const eventKey = (data: Record<string, unknown>) => JSON.stringify([
    normalized(data.title), data.project_id || "", Date.parse(String(data.start_at)), Date.parse(String(data.end_at)),
  ]);
  const occupied = new Set(records.filter(({ kind }) => kind === "event").map(({ data }) => eventKey(data)));
  const previous: { id: string; title: string; start: number; end: number; fixed: boolean }[] = [];
  const blocksByDay = new Map<string, ReturnType<typeof plannedBlocks>>();
  for (const event of parsed.data.events) {
    const starts = new Date(event.start_at);
    const ends = new Date(event.end_at);
    const eventKind = event.event_type ?? (event.is_fixed ? "fixed" : "flexible");
    const fixed = event.is_fixed === true || eventKind === "fixed" || eventKind === "holiday";
    const data = {
      title: event.title, project_id: projectId(event.project), source: "import", time_zone: timeZone,
      event_type: eventKind, is_fixed: fixed, is_locked: eventKind === "holiday",
      start_at: starts.toISOString(), end_at: ends.toISOString(),
    };
    const key = eventKey(data);
    if (occupied.has(key)) {
      preview.skipped += 1;
      continue;
    }

    const first = dateKey(starts, timeZone);
    const last = dateKey(new Date(ends.getTime() - 1), timeZone);
    const matches = new Map<string, { title: string; fixed: boolean }>();
    for (let day = first; day <= last; day = addDays(day, 1)) {
      let blocks = blocksByDay.get(day);
      if (!blocks) {
        blocks = plannedBlocks(records, day, timeZone);
        blocksByDay.set(day, blocks);
      }
      for (const block of blocks) {
        if (block.start < ends && block.end > starts) matches.set(block.id, block);
      }
    }
    for (const prior of previous) {
      if (prior.start < ends.getTime() && prior.end > starts.getTime()) matches.set(prior.id, prior);
    }
    for (const match of matches.values()) {
      preview.overlaps.push(`«${event.title}» با «${match.title}»${match.fixed ? " (ثابت)" : ""} هم‌پوشانی دارد.`);
    }

    const id = addEntry(preview, "event", data, formatJalaliNumeric(first, digits));
    previous.push({ id, title: event.title, start: starts.getTime(), end: ends.getTime(), fixed });
    occupied.add(key);
  }
  return checkSize(preview);
}

function backupPreview(input: unknown, records: PlannerRecord[], userId: string) {
  const parsed = backupSchema.safeParse(input);
  if (!parsed.success) throw new Error("فایل پشتیبان یا نسخهٔ ساختار آن معتبر نیست.");
  const backup = parsed.data;
  if (backup.owner_id !== userId) throw new Error("بازیابی فقط برای همان حسابی در دسترس است که فایل را صادر کرده است.");
  if (new Set(backup.records.map(row => row.id)).size !== backup.records.length) {
    throw new Error("شناسهٔ تکراری در فایل پشتیبان وجود دارد.");
  }

  const preview = emptyPreview("backup");
  const existingById = new Map(records.map(record => [record.id, record.kind]));
  const byId = new Map(existingById);
  const missing = new Map<string, (typeof backup.records)[number]>();
  for (const record of backup.records) {
    const existing = existingById.get(record.id);
    if (existing) {
      if (existing !== record.kind) throw new Error("نوع یکی از شناسه‌ها با دادهٔ فعلی حساب هم‌خوان نیست.");
      preview.skipped += 1;
      continue;
    }
    const data = recordDataSchema(record.kind).safeParse(record.data);
    if (!data.success) throw new Error(`دادهٔ «${displayTitle(record)}» در فایل پشتیبان معتبر نیست.`);
    if (record.kind === "settings" && record.id !== userId) throw new Error("شناسهٔ تنظیمات با حساب فعلی هم‌خوان نیست.");
    byId.set(record.id, record.kind);
    missing.set(record.id, { ...record, data: data.data });
  }

  // A backup can include historical references to records that were already deleted.
  // Propagate missing references through dependents before sending the atomic restore.
  let updates = true;
  while (updates) {
    updates = false;
    for (const [id, record] of missing) {
      const invalid = Object.entries(relationKinds).some(([field, kind]) =>
        typeof record.data[field] === "string" && byId.get(record.data[field]) !== kind);
      if (!invalid) continue;
      missing.delete(id);
      byId.delete(id);
      preview.warnings.push(`«${displayTitle(record)}» بازیابی نمی‌شود چون یکی از رکوردهای مرتبط در دسترس نیست.`);
      preview.skipped += 1;
      updates = true;
    }
  }
  for (const record of missing.values()) {
    const data = { ...record.data };
    if (Array.isArray(data.carry_task_ids)) {
      data.carry_task_ids = data.carry_task_ids.filter(id => byId.get(String(id)) === "task");
    }
    addEntry(preview, record.kind, data, undefined, record.id);
  }
  if (backup.sessions.length || backup.reports.length) {
    preview.warnings.push("جلسه‌های زمانی و گزارش‌های همراه فایل برای مشاهده‌اند و در بازیابی ذخیره نمی‌شوند.");
  }
  return checkSize(preview);
}

export function previewImport(
  input: string, records: PlannerRecord[], userId: string, timeZone: string, digits: "fa" | "en",
): ImportPreview {
  let json: unknown;
  try {
    json = JSON.parse(input);
  } catch {
    throw new Error("متن JSON معتبر نیست.");
  }
  if (json && typeof json === "object" && "schema" in json) return backupPreview(json, records, userId);
  return planPreview(json, records, timeZone, digits);
}

export function makeBackup(records: PlannerRecord[], sessions: TimeSession[], userId: string, timeZone: string) {
  const today = todayKey(timeZone);
  const reports = (["day", "week", "month"] as const).map(period => {
    const { start, end } = periodRange(period, today);
    const summary = activityReport(records, sessions, start, end, timeZone);
    return {
      period, start, end, timeZone,
      recordedSeconds: summary.recordedSeconds, timerSeconds: summary.timerSeconds, restSeconds: summary.restSeconds,
      uniqueSeconds: summary.uniqueSeconds, unknownSeconds: summary.unknownSeconds, plannedSeconds: summary.plannedSeconds,
      completedTasks: summary.completedTasks, pendingTasks: summary.pendingTasks, overdueTasks: summary.overdueTasks,
      projects: summary.projects, days: summary.days,
    };
  });
  return {
    schema: "myplanner-backup" as const, version: 1 as const, owner_id: userId, exported_at: new Date().toISOString(),
    records: records.map(({ id, kind, data, created_at, updated_at }) => ({ id, kind, data, created_at, updated_at })),
    sessions, reports,
  };
}

type Backup = ReturnType<typeof makeBackup>;
type Cell = string | number;
type Row = Record<string, Cell>;

export function exportTables(backup: Backup): { name: string; rows: Row[] }[] {
  const records = backup.records.map((record) => ({
    نوع: labels[record.kind], شناسه: record.id, عنوان: displayTitle(record), به‌روزرسانی: record.updated_at,
    جزئیات: JSON.stringify(record.data),
  }));
  const sessions = backup.sessions.map((session) => ({
    عنوان: session.title, شناسه: session.id, پروژه: session.project_id, وضعیت: session.status,
    تاریخ: session.local_date ?? "", شروع: session.started_at ?? "", پایان: session.finished_at ?? "",
    "مدت دستی (ثانیه)": session.manual_duration_seconds ?? "", جزئیات: JSON.stringify(session),
  }));
  const reports = backup.reports.map(({ period, start, end, ...summary }) => ({
    بازه: ({ day: "روز", week: "هفته", month: "ماه" })[period], شروع: start, "پایان غیرشامل": end,
    "ثبت‌شده (ثانیه)": summary.recordedSeconds, "برنامه (ثانیه)": summary.plannedSeconds,
    "کار تکمیل‌شده": summary.completedTasks, جزئیات: JSON.stringify(summary),
  }));
  return [
    { name: "رکوردها", rows: records },
    { name: "جلسه‌های زمانی", rows: sessions },
    { name: "گزارش‌ها", rows: reports },
  ];
}

export function csvFrom(backup: Backup) {
  const csvCell = (value: Cell) => {
    const cell = String(value);
    const safe = typeof value === "string" && /^\s*[=+@-]/u.test(cell) ? `'${cell}` : cell;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = exportTables(backup).flatMap(table => table.rows.map(row => [
    table.name, String(row.شناسه ?? ""), String(row.عنوان ?? row.بازه ?? ""), JSON.stringify(row),
  ]));
  return "\uFEFF" + [["بخش", "شناسه", "عنوان یا بازه", "جزئیات کامل"], ...rows]
    .map(row => row.map(csvCell).join(",")).join("\r\n");
}
