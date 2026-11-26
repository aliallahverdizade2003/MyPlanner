"use client";

import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";
import { useData } from "@/lib/data/provider";
import { createBrowserClient } from "@/lib/supabase/browser";
import { readTimerCache, writeTimerCache } from "./cache";
import { pomodoroRemaining } from "./metrics";
import type { TimerCommand, TimerSnapshot } from "./types";

type TrackingContext = TimerSnapshot & {
  nowMs: number;
  busy: boolean;
  error: string | null;
  online: boolean;
  loading: boolean;
  pending: number;
  act: (command: TimerCommand) => Promise<boolean>;
  refresh: () => Promise<void>;
};

const Context = createContext<TrackingContext | null>(null);
const blank: TimerSnapshot = { sessions: [], timer: null, serverNow: "" };

export function TrackingProvider({ children, userId }: { children: ReactNode; userId: string }) {
  const { online, queueTimer, pendingTimer, timerRevision } = useData();
  const [snapshot, setSnapshot] = useState(blank);
  const [nowMs, setNowMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const clockOffset = useRef(0);
  const acting = useRef(false);
  const transition = useRef<{ key: string; at: number } | null>(null);

  const refresh = useCallback(async () => {
    if (!navigator.onLine) return;
    const version = ++requestVersion.current;
    const sessions: TimerSnapshot["sessions"] = [];
    let next: string | null = null;
    let timer: TimerSnapshot["timer"] = null;
    let serverNow = "";
    try {
      do {
        const started = Date.now();
        const url = next ? `/api/timer?after=${encodeURIComponent(next)}` : "/api/timer";
        const response = await fetch(url, { cache: "no-store", headers: { "x-planner-user": userId } });
        const page = await response.json() as TimerSnapshot & { next: string | null; error?: string };
        if (!response.ok) throw new Error(page.error ?? "خواندن تایمر ممکن نیست.");
        if (version !== requestVersion.current) return;
        if (!next) {
          timer = page.timer;
          serverNow = page.serverNow;
          clockOffset.current = Date.parse(serverNow) - (started + Date.now()) / 2;
          setNowMs(Date.now() + clockOffset.current);
        }
        sessions.push(...page.sessions);
        next = page.next;
      } while (next);
      const latest = { sessions, timer, serverNow };
      setSnapshot(latest);
      void writeTimerCache(userId, latest).catch(() => {});
    } catch (cause) {
      if (requestVersion.current === version) setError(cause instanceof Error ? cause.message : "خواندن تایمر ممکن نیست.");
    } finally {
      if (requestVersion.current === version) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    let visible = true;
    const version = requestVersion.current;
    void readTimerCache(userId).then((cached) => {
      if (visible && cached && requestVersion.current === version) {
        setSnapshot(cached);
        setLoading(false);
      }
    }).catch(() => {});
    return () => { visible = false; };
  }, [userId]);

  useEffect(() => {
    let mounted = true;
    void Promise.resolve().then(() => {
      if (!mounted) return;
      if (online) void refresh();
      else setLoading(false);
    });
    return () => { mounted = false; };
  }, [online, refresh, timerRevision]);

  useEffect(() => {
    if (!snapshot.timer) return;
    const tick = () => setNowMs(Date.now() + clockOffset.current);
    const id = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(id);
  }, [snapshot.timer]);

  useEffect(() => {
    if (!online) return;
    const requests = requestVersion;
    const client = createBrowserClient();
    const onUpdate = () => { void refresh(); };
    const channel = client.channel(`planner-time-${userId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "planner_time_sessions", filter: `user_id=eq.${userId}`,
      }, onUpdate)
      .subscribe((status) => { if (status === "SUBSCRIBED") onUpdate(); });
    const onVisible = () => { if (document.visibilityState === "visible") onUpdate(); };
    document.addEventListener("visibilitychange", onVisible);
    const poll = window.setInterval(onVisible, 30_000);
    return () => {
      ++requests.current;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(poll);
      void client.removeChannel(channel);
    };
  }, [online, refresh, userId]);

  const act = useCallback(async (command: TimerCommand) => {
    if (acting.current) return false;
    acting.current = true;
    setBusy(true);
    setError(null);
    try {
      const operationId = crypto.randomUUID();
      if (!online || !navigator.onLine) {
        if (command.action !== "manual") throw new Error("کنترل و ویرایش تایمر به اینترنت نیاز دارد.");
        const allowOverlap = !!command.startedAt;
        if (allowOverlap && !window.confirm("هم‌پوشانی در حالت آفلاین قابل بررسی نیست. آیا این بازه در صف ذخیره شود؟")) return false;
        await queueTimer({ ...command, operationId, allowOverlap });
        return true;
      }
      const send = (payload: TimerCommand & { operationId: string }) => fetch("/api/timer", {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json", "x-planner-user": userId },
        body: JSON.stringify(payload),
      });
      let result = await send({ ...command, operationId });
      let body = await result.json() as { error?: string; code?: string };
      if (
        body.code === "TIME_OVERLAP" && (command.action === "manual" || command.action === "edit") &&
        window.confirm(`${body.error} آیا جلسه را ذخیره کنیم؟`)
      ) {
        result = await send({ ...command, operationId, allowOverlap: true });
        body = await result.json() as typeof body;
      }
      await refresh();
      if (!result.ok) throw new Error(body.error ?? "عملیات تایمر انجام نشد.");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "عملیات تایمر انجام نشد.");
      return false;
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }, [online, queueTimer, refresh, userId]);

  const timer = snapshot.timer;
  useEffect(() => {
    if (!timer?.pomodoro || !online || busy || pomodoroRemaining(timer, nowMs) !== 0) return;
    const isBreak = !!timer.pomodoro.breakStartedAt;
    if (!isBreak && timer.status !== "running") return;
    const key = `${timer.id}:${timer.pomodoro.cycle}:${isBreak}`;
    if (transition.current?.key === key && nowMs - transition.current.at < 5000) return;
    transition.current = { key, at: nowMs };
    void Promise.resolve().then(() => act({
      action: isBreak ? "pomodoro-next" : "pomodoro-break", sessionId: timer.id,
    }));
  }, [act, busy, nowMs, online, timer]);

  return (
    <Context.Provider value={{ ...snapshot, nowMs, busy, error, online, loading, pending: pendingTimer, refresh, act }}>
      {children}
    </Context.Provider>
  );
}

export function useTracking() {
  const value = useContext(Context);
  if (!value) throw new Error("TrackingProvider is missing.");
  return value;
}
