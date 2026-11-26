export type TimeSource = "timer" | "manual" | "pomodoro";

export type TimeSegment = {
  id: string;
  started_at: string;
  ended_at: string | null;
};

export type PomodoroSettings = {
  focusSeconds: number;
  shortBreakSeconds: number;
  longBreakSeconds: number;
  cycles: number;
};

export type PomodoroState = PomodoroSettings & {
  cycle: number;
  cycleStartedAt: string;
  breakStartedAt?: string | null;
};

export type TimeSession = {
  id: string;
  project_id: string;
  task_id: string | null;
  source: TimeSource;
  status: "running" | "paused" | "completed";
  title: string;
  note: string;
  tags: string[];
  local_date: string | null;
  manual_duration_seconds: number | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
  pomodoro: PomodoroState | null;
  segments: TimeSegment[];
};

export type ActiveTimer = TimeSession & { status: "running" | "paused" };

export type SessionDetails = {
  title?: string;
  note?: string;
  tags?: string[];
};

export type ManualTime = SessionDetails & {
  projectId: string;
  taskId?: string;
  localDate: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  allowOverlap?: boolean;
};

export type TimerCommand =
  | (SessionDetails & { action: "start"; projectId: string; taskId?: string; pomodoro?: PomodoroSettings })
  | { action: "pause" | "resume" | "stop" | "pomodoro-break" | "pomodoro-next" | "delete"; sessionId: string }
  | (SessionDetails & { action: "details"; sessionId: string })
  | (ManualTime & { action: "manual" })
  | (ManualTime & { action: "edit"; sessionId: string });

export type TimerSnapshot = {
  sessions: TimeSession[];
  timer: ActiveTimer | null;
  serverNow: string;
};
