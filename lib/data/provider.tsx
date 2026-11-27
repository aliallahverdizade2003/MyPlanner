"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  SaveRecord,
  StoredRecord,
  RecordKind,
  SyncConflict,
} from "./types";

import { materialize, reflow } from "@/features/agenda/engine";

function useLocalData(userId: string) {
  const [rows, setRows] = useState<StoredRecord[]>([]);
  const latest = useRef<StoredRecord[]>([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const refreshId = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++refreshId.current;
    try {
      let after: string | null = null;
      const records: StoredRecord[] = [];
      do {
        const res: Response = await fetch(
          "/api/records" + (after ? "?after=" + after : ""),
          { cache: "no-store" },
        );
        if (!res.ok) throw Error("خواندن فایل محلی ممکن نشد.");
        const page: { records: StoredRecord[]; next: string | null } =
          await res.json();
        records.push(...page.records);
        after = page.next;
      } while (after);
      if (id === refreshId.current) {
        latest.current = records;
        setRows(records);
        setError(null);
      }
    } catch (e) {
      if (id === refreshId.current) setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);
  async function saveMany(entries: SaveRecord[], removedIds: string[] = []) {
    let prepared = entries.map((e) => ({
      ...e,
      id: e.id || crypto.randomUUID(),
    }));
    const current = latest.current.filter((r) => !r.deleted_at);
    if (
      (!entries.length && !removedIds.length) ||
      prepared.some((e) => ["task", "event", "class"].includes(e.kind)) ||
      removedIds.length
    ) {
      const next = reflow(materialize(current, prepared, removedIds));
      const deleted = new Set([...removedIds, ...next.removed]);
      removedIds = [...deleted].filter((id) =>
        current.some((r) => r.id === id),
      );
      prepared = [
        ...prepared.filter((e) => !deleted.has(e.id)),
        ...next.entries.map((e) => ({ ...e, id: e.id! })),
      ];
    }
    const version = (id: string) =>
      latest.current.find((r) => r.id === id)?.version ?? 0;
    const changes = [
      ...prepared.map((e) => ({
        ...e,
        action: "save",
        expectedVersion: version(e.id),
      })),
      ...removedIds.map((id) => ({
        id,
        action: "delete",
        expectedVersion: version(id),
      })),
    ];
    if (!changes.length) return [];
    setPending((n) => n + 1);
    try {
      const res: Response = await fetch("/api/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operationId: crypto.randomUUID(), changes }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (res.status === 409) await refresh();
        throw Error(
          body.error || "رکورد تغییر کرده است. نسخه تازه را بررسی کنید.",
        );
      }
      await refresh();
      return prepared.map((e) => e.id);
    } finally {
      setPending((n) => n - 1);
    }
  }
  return {
    userId,
    records: rows.filter((r) => !r.deleted_at),
    loading,
    error,
    online: true,
    pending,
    pendingTimer: 0,
    timerRevision: 0,
    conflicts: [] as SyncConflict[],
    refresh,
    saveMany,
    save: async (
      kind: RecordKind,
      data: Record<string, unknown>,
      id?: string,
    ) => (await saveMany([{ kind, data, id }]))[0],
    remove: async (id: string) => {
      await saveMany([], [id]);
    },
  };
}
const Context = createContext<ReturnType<typeof useLocalData> | null>(null);
export function DataProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const value = useLocalData(userId);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useData() {
  const ctx = useContext(Context);
  if (!ctx) throw Error("Missing data provider");
  return ctx;
}
