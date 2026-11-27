import { z } from "zod";
import { recordKinds, type RecordKind } from "./types";

export const recordKindSchema = z.enum(recordKinds);

const uuid = z.uuid();
const reference = z.union([uuid, z.literal(""), z.null()]).optional().transform(value => value || undefined);
const title = z.string().trim().min(1).max(240);
const text = z.string().max(8000).optional();
const label = z.string().max(240).optional();
const date = z.iso.date();
const optionalDate = z.union([date, z.literal(""), z.null()]).optional().transform(value => value || undefined);
const timestamp = z.iso.datetime({ offset: true });
const optionalTimestamp = z.union([timestamp, z.literal(""), z.null()]).optional().transform(value => value || undefined);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const optionalTime = z.union([time, z.literal(""), z.null()]).optional().transform(value => value || undefined);
const bool = z.boolean().optional();
const integer = z.number().int().nonnegative().max(31_536_000);
const count = z.number().int().nonnegative().max(1_000_000);
const weekdays = z.array(z.number().int().min(0).max(6)).max(7);
const color = z.string().regex(/^#[\da-fA-F]{6}$/);
const tags = z.array(z.string().max(100)).max(40).optional();
const priority = z.enum(["low", "medium", "high"]);
const timezone = z.string().max(96).refine(value => {
  try {
    new Intl.DateTimeFormat("fa-IR", { timeZone: value });
    return true;
  } catch {
    return false;
  }
});
const exceptions = z.record(date, z.strictObject({ start_time: time, end_time: time })
  .refine(entry => entry.start_time < entry.end_time).nullable()).refine(value => Object.keys(value).length <= 500);
const types = z.enum(["flexible", "study", "exercise", "personal", "meeting", "break", "fixed", "university", "holiday"]);
const recurrence = z.strictObject({
  frequency: z.enum(["daily", "weekly"]),
  weekdays: weekdays.optional(),
  until: optionalDate,
  exceptions: exceptions.optional(),
});

const results=z.record(z.string().max(80),z.strictObject({state:z.enum(["done","missed","partial"]),minutes:z.number().nonnegative().max(1440),reason:z.string().max(500).optional(),recovery:reference})).optional();
const smartFields={agenda_category:label, smart:bool, urgent:bool, splittable:bool, min_minutes:count.optional(), night:bool};
const schemas = {
  project: z.strictObject({
    title, description: text, color: color.optional(), icon: label, category: label, priority: priority.optional(),
    status: z.enum(["active", "paused", "archived"]).optional(), start_date: optionalDate, end_date: optionalDate,
    archived_at: optionalTimestamp, completed_at: optionalTimestamp, note: text,
  }).refine(row => !row.start_date || !row.end_date || row.start_date <= row.end_date),
  task: z.strictObject({ ...smartFields,
    title, description: text, project_id: reference, parent_task_id: reference,
    status: z.enum(["inbox", "todo", "doing", "done", "cancelled"]).optional(), priority: priority.optional(),
    estimated_seconds: integer.optional(), scheduled_date: optionalDate, due_at: optionalTimestamp,
    completed_at: optionalTimestamp, tags, note: text, schedule_type: z.enum(["flexible", "fixed"]).optional(),
    repeat: z.enum(["none", "daily", "weekly"]).optional(), repeat_until: optionalDate,
  }),
  event: z.strictObject({ results, agenda_category:label, reserve:bool, milestone:bool, generated:bool, pinned:bool, term:bool,
    title, description: text, project_id: reference, task_id: reference, event_type: types,
    start_at: timestamp, end_at: timestamp, is_fixed: bool, is_locked: bool, recurrence: recurrence.optional(),
    time_zone: timezone.optional(), source: z.enum(["planner", "template", "import", "manual"]).optional(),
  }).refine(row => Date.parse(row.start_at) < Date.parse(row.end_at)),
  class: z.strictObject({ results,
    title, professor: label, location: label, weekday: z.number().int().min(0).max(6),
    start_time: time, end_time: time, start_date: date, end_date: date, color: color.optional(),
    description: text, repeat: bool, exceptions: exceptions.optional(), time_zone: timezone.optional(),
  }).refine(row => row.start_time < row.end_time && row.start_date <= row.end_date),
  template: z.strictObject({
    title, start_time: time, end_time: time, rest_minutes: count,
    blocks: z.array(z.strictObject({
      title, start_time: time, end_time: time, event_type: types, is_fixed: bool,
    }).refine(row => row.start_time < row.end_time)).max(100).optional(),
  }).refine(row => row.start_time < row.end_time),
  goal: z.strictObject({
    title, project_id: reference, goal_type: z.enum(["time", "tasks", "tests", "sessions", "resource"]),
    measurement_unit: z.enum(["seconds", "count", "percent"]), target_value: z.number().positive().max(31_536_000),
    period_type: z.enum(["day", "week", "month", "year", "custom"]), start_date: date, end_date: optionalDate,
  }).refine(row => !row.end_date || row.start_date <= row.end_date),
  habit: z.strictObject({
    title, description: text, color: color.optional(), icon: label, project_id: reference, weekdays,
    target_count: count.refine(value => value > 0), duration_minutes: count, reminder_time: optionalTime,
    start_date: date, status: z.enum(["active", "archived"]),
  }),
  habit_log: z.strictObject({
    habit_id: uuid, date, status: z.enum(["done", "missed", "rest", "excused"]), count,
  }),
  review: z.strictObject({
    period_type: z.enum(["day", "week"]), start_date: date, achievements: text, obstacles: text,
    notes: text, next_plan: text, carry_task_ids: z.array(uuid).max(200).optional(),
  }),
  subject: z.strictObject({
    title, description: text, project_id: reference, target_minutes: count, priority,
  }),
  resource: z.strictObject({
    title, subject_id: uuid, resource_type: z.enum(["book", "video", "notes", "course", "tests", "other"]),
    unit: z.enum(["chapters", "pages"]), total: count, completed: count, note: text,
  }).refine(row => row.completed <= row.total),
  chapter: z.strictObject({ title, resource_id: uuid, note: text }),
  topic: z.strictObject({
    title, chapter_id: uuid, subject_id: uuid, status: z.enum(["todo", "doing", "done"]),
    progress: z.number().min(0).max(100), study_minutes: count, needs_review: z.boolean(),
    last_activity_date: optionalDate, note: text,
  }),
  test: z.strictObject({
    subject_id: uuid, topic_id: reference, date, total: count, correct: count, incorrect: count,
    unanswered: count, minutes: count, note: text,
  }).refine(row => row.total > 0 && row.correct + row.incorrect + row.unanswered === row.total),
  study_review: z.strictObject({
    topic_id: uuid, start_date: date, intervals: z.array(z.number().int().min(1).max(3650)).min(1).max(100),
    completed_dates: z.array(date).max(100),
  }),
  exam: z.strictObject({ title, subject_id: reference, date, note: text }),
  settings: z.strictObject({ qada:z.record(z.string().max(30),count).optional(), term_start:optionalDate, term_end:optionalDate, weekly_targets:z.record(z.string().max(120),z.number().nonnegative()).optional(),
    theme: z.enum(["light", "dark", "system"]).optional(), digits: z.enum(["fa", "en"]).optional(),
    timezone: timezone.optional(), display_name: label, dashboard_hidden: z.array(z.string().max(80)).max(30).optional(),
    desktop_reminders:bool, reminders_enabled: bool, reminder_lead_minutes: z.number().int().min(0).max(1440).optional(), browser_reminders: bool,
    working_start: time.optional(), working_end: time.optional(), rest_minutes: z.number().int().min(0).max(1440).optional(),
  }).refine(row => !row.working_start || !row.working_end || row.working_start < row.working_end),
  study_settings: z.strictObject({ qada:z.record(z.string().max(30),count).optional(), term_start:optionalDate, term_end:optionalDate, weekly_targets:z.record(z.string().max(120),z.number().nonnegative()).optional(), enabled: z.boolean() }),
} satisfies Record<RecordKind, z.ZodType<Record<string, unknown>>>;

export function recordDataSchema(kind: RecordKind): z.ZodType<Record<string, unknown>> {
  return schemas[kind];
}

const changeBase = {
  id: uuid,
  expectedVersion: z.number().int().min(0).max(2_147_483_646),
  dependsOn: uuid.optional(),
};

const changeSchema = z.discriminatedUnion("action", [
  z.strictObject({ ...changeBase, action: z.literal("save"), kind: recordKindSchema, data: z.record(z.string(), z.unknown()), createOnly: z.boolean().optional() }),
  z.strictObject({ ...changeBase, action: z.literal("delete") }),
]);

export const recordsMutationSchema = z.strictObject({
  operationId: uuid,
  changes: z.array(changeSchema).min(1).max(500),
}).refine(operation => new Set(operation.changes.map(change => change.id)).size === operation.changes.length);
