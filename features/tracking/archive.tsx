"use client";
import { useEffect, useState } from "react";
import type { PlannerRecord } from "@/lib/data/types";

export function taskInHistory(task: PlannerRecord, now: number) {
  return task.data.status === "done" || task.data.status === "cancelled" ||
    Date.parse(String(task.data.due_at)) <= now;
}

export function useArchiveClock(records: readonly PlannerRecord[]) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    let next = Date.now() + 60000;
    for (const record of records) {
      const deadline = Date.parse(String(record.data.due_at));
      if (deadline > now && deadline < next) next = deadline;
    }
    const timer = window.setTimeout(tick, Math.max(1, next - Date.now()));
    window.addEventListener("focus", tick);
    return () => { clearTimeout(timer); window.removeEventListener("focus", tick); };
  }, [records, now]);
  return now;
}

export function ArchiveTabs({ history, onChange, label, count }: {
  history: boolean; onChange: (value: boolean) => void; label: string; count: number;
}) {
  return <nav className="agenda-tabs" aria-label="فهرست جاری و بایگانی">
    <button aria-pressed={!history} onClick={() => onChange(false)}>جاری</button>
    <button aria-pressed={history} onClick={() => onChange(true)}>{label} ({count.toLocaleString("fa-IR")})</button>
  </nav>;
}
