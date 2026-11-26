"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { createBrowserClient } from "../supabase/browser";
import { accountSnapshot, emptySnapshot, type Snapshot } from "./indexed-db";
import { finishOperation, makeChanges, optimisticRecords, withServerRecords } from "./sync";
import { recordDataSchema } from "./validation";
import type {
  DataOperation, ManualTimerMutation, PlannerRecord, RecordKind, SaveRecord, StoredRecord, SyncConflict,
} from "./types";

interface PlannerData {
  userId: string;
  records: PlannerRecord[];
  loading: boolean;
  error: string | null;
  online: boolean;
  pending: number;
  pendingTimer: number;
  timerRevision: number;
  conflicts: SyncConflict[];
  save(kind: RecordKind, data: Record<string, unknown>, id?: string): Promise<string>;
  saveMany(entries: SaveRecord[], removedIds?: string[]): Promise<string[]>;
  remove(id: string): Promise<void>;
  queueTimer(payload: ManualTimerMutation): Promise<void>;
  retryConflict(operationId: string): Promise<void>;
  discardConflict(operationId: string): Promise<void>;
  refresh(): Promise<void>;
}

const Context = createContext<PlannerData | undefined>(undefined);
const offlineError = "دسترسی به سرور موقتاً برقرار نیست. تغییرات در صف این دستگاه باقی می‌مانند.";

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function DataProvider({ userId, children }: { userId: string; children: ReactNode }) {
  return <AccountData key={userId} userId={userId}>{children}</AccountData>;
}

function AccountData({ userId, children }: { userId: string; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(emptySnapshot);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const queueRunning = useRef(false);
  const refreshRunning = useRef<Promise<void> | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const applySnapshot = useCallback((next: Snapshot) => {
    setSnapshot(current => current.generation <= next.generation ? next : current);
  }, []);

  const persist = useCallback(async (update: (old: Snapshot) => Snapshot) => {
    const next = await accountSnapshot(userId, update);
    applySnapshot(next);
    channel.current?.postMessage(next.generation);
    return next;
  }, [applySnapshot, userId]);

  const refresh = useCallback((): Promise<void> => {
    if (!navigator.onLine) return Promise.resolve();
    if (refreshRunning.current) return refreshRunning.current;
    const request = async () => {
      try {
        let after: string | null = null;
        do {
          const url: string = after ? `/api/records?after=${encodeURIComponent(after)}` : "/api/records";
          const response = await fetch(url, {
            headers: { "x-planner-user": userId },
            cache: "no-store",
            signal: AbortSignal.timeout(15_000),
          });
          const result = await response.json() as { records?: StoredRecord[]; next?: string | null; error?: string };
          if (!response.ok || !result.records) throw new Error(result.error || offlineError);
          const records = result.records;
          try {
            await persist(old => withServerRecords(old, records));
          } catch {
            setSnapshot(current => withServerRecords(current, records));
          }
          after = result.next ?? null;
        } while (after);
        setReadError(null);
      } catch (failure) {
        setReadError(errorText(failure, offlineError));
      } finally {
        setLoading(false);
        refreshRunning.current = null;
      }
    };
    refreshRunning.current = request();
    return refreshRunning.current;
  }, [persist, userId]);

  const drain = useCallback(async () => {
    if (queueRunning.current || !navigator.onLine) return;
    queueRunning.current = true;
    try {
      for (;;) {
        const latest = await accountSnapshot(userId);
        const operation = latest.queue[0];
        if (!operation || !navigator.onLine) return;

        const isTimer = operation.type === "timer";
        const body = isTimer ? operation.payload : { operationId: operation.operationId, changes: operation.changes };
        const response = await fetch(isTimer ? "/api/timer" : "/api/records", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-planner-user": userId },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15_000),
        });
        if (response.status >= 500 || [401, 408, 429].includes(response.status)) {
          setWriteError(response.status === 401 ? "برای همگام‌سازی دوباره وارد همین حساب شوید." : offlineError);
          return;
        }
        const result = await response.json() as { records?: StoredRecord[]; error?: unknown };
        const reason = response.ok ? undefined
          : typeof result.error === "string" ? result.error
            : response.status === 409 ? "نسخهٔ این رکورد در دستگاه دیگری تغییر کرده است."
              : "این تغییر را نتوانستیم ذخیره کنیم.";
        await persist(old => finishOperation(old, operation, result.records ?? [], reason));
        setWriteError(null);
      }
    } catch {
      setWriteError(offlineError);
    } finally {
      queueRunning.current = false;
    }
  }, [persist, userId]);

  useEffect(() => {
    let mounted = true;
    setOnline(navigator.onLine);
    void accountSnapshot(userId).then(cached => {
      if (!mounted) return;
      applySnapshot(cached);
      if (!navigator.onLine || Object.keys(cached.records).length > 0 || cached.queue.length > 0) setLoading(false);
    }).catch(() => {
      if (mounted && !navigator.onLine) {
        setReadError("حافظهٔ آفلاین این مرورگر در دسترس نیست.");
        setLoading(false);
      }
    });

    if (typeof BroadcastChannel !== "undefined") {
      const updates = new BroadcastChannel(`myplanner-sync:${userId}`);
      channel.current = updates;
      updates.onmessage = () => {
        void accountSnapshot(userId).then(applySnapshot).catch(() => {});
      };
    }

    const synchronize = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) {
        void drain();
        void refresh();
      }
    };
    const whenVisible = () => {
      if (document.visibilityState === "visible") synchronize();
    };
    const reconnectTimer = window.setInterval(whenVisible, 25_000);
    window.addEventListener("online", synchronize);
    window.addEventListener("offline", synchronize);
    document.addEventListener("visibilitychange", whenVisible);

    const supabase = createBrowserClient();
    let realtimeTimer: number | undefined;
    const subscription = supabase.channel(`planner-records:${userId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "planner_records", filter: `user_id=eq.${userId}`,
      }, () => {
        window.clearTimeout(realtimeTimer);
        realtimeTimer = window.setTimeout(() => void refresh(), 120);
      })
      .subscribe();

    synchronize();
    return () => {
      mounted = false;
      window.clearInterval(reconnectTimer);
      window.clearTimeout(realtimeTimer);
      window.removeEventListener("online", synchronize);
      window.removeEventListener("offline", synchronize);
      document.removeEventListener("visibilitychange", whenVisible);
      void supabase.removeChannel(subscription);
      channel.current?.close();
      channel.current = null;
    };
  }, [applySnapshot, drain, refresh, userId]);

  const saveMany = useCallback(async (entries: SaveRecord[], removedIds: string[] = []) => {
    if (entries.length + removedIds.length > 500) throw new Error("هر ذخیره می‌تواند حداکثر ۵۰۰ رکورد داشته باشد.");
    const encode = new TextEncoder();
    const validated = entries.map(entry => {
      const result = recordDataSchema(entry.kind).safeParse(entry.data);
      if (!result.success) {
        const field = result.error.issues[0]?.path.join(".");
        throw new Error(field ? `مقدار فیلد «${field}» معتبر نیست.` : "یکی از فیلدهای رکورد معتبر نیست.");
      }
      if (encode.encode(JSON.stringify(result.data)).byteLength > 31_000) {
        throw new Error("حجم یکی از رکوردها بیش از حد مجاز است.");
      }
      return { ...entry, id: entry.id ?? crypto.randomUUID(), data: result.data };
    });
    const ids = [...validated.map(entry => entry.id), ...removedIds];
    if (new Set(ids).size !== ids.length) throw new Error("هر رکورد باید یک بار در درخواست ذخیره باشد.");

    const operationId = crypto.randomUUID();
    const queuedAt = new Date().toISOString();
    await persist(old => {
      const changes = makeChanges(old, validated, removedIds);
      if (changes.length === 0) return old;
      if (encode.encode(JSON.stringify(changes)).byteLength > 1_800_000) {
        throw new Error("حجم درخواست ذخیره بیش از حد مجاز است.");
      }
      return { ...old, queue: [...old.queue, { type: "records", operationId, queuedAt, changes }] };
    });
    void drain();
    return validated.map(entry => entry.id);
  }, [drain, persist]);

  const save = useCallback(async (kind: RecordKind, data: Record<string, unknown>, id?: string) => {
    const [saved] = await saveMany([{ kind, data, id }]);
    return saved;
  }, [saveMany]);

  const remove = useCallback(async (id: string) => {
    await saveMany([], [id]);
  }, [saveMany]);

  const queueTimer = useCallback(async (payload: ManualTimerMutation) => {
    if (payload.action !== "manual") throw new Error("فقط ثبت دستی زمان در صف آفلاین قرار می‌گیرد.");
    await persist(old => {
      if (old.queue.some(operation => operation.operationId === payload.operationId)) return old;
      const operation: DataOperation = {
        type: "timer", operationId: payload.operationId, payload, queuedAt: new Date().toISOString(),
      };
      return { ...old, queue: [...old.queue, operation] };
    });
    void drain();
  }, [drain, persist]);

  const discardConflict = useCallback(async (operationId: string) => {
    await persist(old => ({ ...old, conflicts: old.conflicts.filter(conflict => conflict.operationId !== operationId) }));
  }, [persist]);

  const retryConflict = useCallback(async (operationId: string) => {
    await refresh();
    await persist(old => {
      const conflict = old.conflicts.find(item => item.operationId === operationId);
      if (!conflict) return old;

      const { operation } = conflict;
      const nextId = crypto.randomUUID();
      const queuedAt = new Date().toISOString();
      const conflicts = old.conflicts.filter(item => item.operationId !== operationId);
      if (operation.type === "timer") {
        const retry: DataOperation = {
          type: "timer", operationId: nextId, queuedAt, payload: { ...operation.payload, operationId: nextId },
        };
        return { ...old, conflicts, queue: [...old.queue, retry] };
      }

      const entries = operation.changes.filter(change => change.action === "save");
      const removedIds = operation.changes.filter(change => change.action === "delete").map(change => change.id);
      const changes = makeChanges(old, entries, removedIds);
      if (changes.length === 0) return { ...old, conflicts };
      return { ...old, conflicts, queue: [...old.queue, { type: "records", operationId: nextId, queuedAt, changes }] };
    });
    void drain();
  }, [drain, persist, refresh]);

  const records = useMemo(() => Object.values(optimisticRecords(snapshot))
    .filter(record => !record.deleted_at), [snapshot]);
  const pendingTimer = snapshot.queue.filter(operation => operation.type === "timer").length;

  const value = {
    userId, records, loading, error: writeError ?? readError, online, pending: snapshot.queue.length, pendingTimer,
    timerRevision: snapshot.timerRevision, conflicts: snapshot.conflicts,
    save, saveMany, remove, queueTimer, retryConflict, discardConflict, refresh,
  };

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useData() {
  const value = useContext(Context);
  if (!value) throw new Error("DataProvider must wrap the planner.");
  return value;
}
