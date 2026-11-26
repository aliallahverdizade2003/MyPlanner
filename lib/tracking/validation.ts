import { z } from "zod";
import { isDateKey } from "@/lib/dates";

const id = z.string().uuid();
const details = {
  title: z.string().trim().max(200).optional(),
  note: z.string().max(5000).optional(),
  tags: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
};
const pomodoro = z.object({
  focusSeconds: z.number().int().min(60).max(10800),
  shortBreakSeconds: z.number().int().min(60).max(3600),
  longBreakSeconds: z.number().int().min(60).max(10800),
  cycles: z.number().int().min(1).max(24),
}).strict();
const manual = {
  projectId: id,
  taskId: id.optional(),
  localDate: z.string().refine(isDateKey),
  startedAt: z.string().datetime({ offset: true }).optional(),
  endedAt: z.string().datetime({ offset: true }).optional(),
  durationSeconds: z.number().int().positive().max(86400).optional(),
  allowOverlap: z.boolean().optional(),
  ...details,
};
const simple = {
  operationId: id,
  sessionId: id,
};

export const timerCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    operationId: id,
    projectId: id,
    taskId: id.optional(),
    pomodoro: pomodoro.optional(),
    ...details,
  }).strict(),
  ...(["pause", "resume", "stop", "pomodoro-break", "pomodoro-next", "delete"] as const).map((action) => {
    return z.object({ action: z.literal(action), ...simple }).strict();
  }),
  z.object({ action: z.literal("details"), ...simple, ...details }).strict(),
  z.object({ action: z.literal("manual"), operationId: id, ...manual }).strict(),
  z.object({ action: z.literal("edit"), ...simple, ...manual }).strict(),
]).refine((command) => {
  if (command.action !== "manual" && command.action !== "edit") return true;
  if (command.startedAt && command.endedAt && command.durationSeconds === undefined) {
    return Date.parse(command.endedAt) > Date.parse(command.startedAt);
  }
  return !command.startedAt && !command.endedAt && command.durationSeconds !== undefined;
});
