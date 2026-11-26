"use client";
import { useEffect, useRef, useState } from "react";
import { useData } from "@/lib/data/provider";
import { todayKey, weekday, wallDateTime } from "@/lib/dates";
import { readStudy, reviewDates } from "@/features/study/model";
import { plannedBlocks } from "@/features/scheduling/model";
export function Reminders() {
  const { records } = useData();
  const seen = useRef(new Set<string>());
  const [message, set] = useState("");
  useEffect(() => {
    const p = records.find((r) => r.kind === "settings")?.data;
    if (!p?.reminders_enabled) return;
    const tz = String(p.timezone || "Asia/Tehran");
    function check() {
      const now = Date.now(),
        day = todayKey(tz),
        lead = Number(p?.reminder_lead_minutes ?? 10) * 60000;
      const candidates = plannedBlocks(records, day, tz).map((b) => ({
        key: b.id,
        time: b.start.getTime(),
        title: b.title,
      }));
      for (const r of records) {
        if (
          r.kind === "task" &&
          r.data.due_at &&
          !["done", "cancelled"].includes(String(r.data.status))
        )
          candidates.push({
            key: r.id,
            time: Date.parse(String(r.data.due_at)),
            title: "موعد کار · " + r.data.title,
          });
        if (
          r.kind === "habit" &&
          r.data.status === "active" &&
          r.data.reminder_time &&
          Array.isArray(r.data.weekdays) &&
          r.data.weekdays.includes(weekday(day))
        )
          candidates.push({
            key: r.id,
            time: wallDateTime(day, String(r.data.reminder_time), tz).getTime(),
            title: "عادت · " + r.data.title,
          });
      }
      const dailyAlerts: { key: string; title: string }[] = [];
      const overdue = records.filter(
        (r) =>
          r.kind === "task" &&
          r.data.due_at &&
          Date.parse(String(r.data.due_at)) < now - 60000 &&
          !["done", "cancelled"].includes(String(r.data.status)),
      );
      if (overdue.length)
        dailyAlerts.push({
          key: "overdue-" + day,
          title: "کار عقب‌افتاده · " + overdue.length.toLocaleString("fa-IR"),
        });
      if (records.some((r) => r.kind === "study_settings" && r.data.enabled)) {
        const study = readStudy(records);
        for (const review of study.reviews) {
          if (
            reviewDates(review).some(
              (d) => d <= day && !review.completed_dates.includes(d),
            )
          ) {
            dailyAlerts.push({
              key: "review-" + review.id + day,
              title:
                "مرور درس · " +
                (study.topics.find((t) => t.id === review.topic_id)?.title ||
                  "مبحث"),
            });
          }
        }
      }
      const due = candidates.filter(
        (c) =>
          c.time >= now - 60000 &&
          c.time <= now + lead &&
          !seen.current.has(c.key + c.time),
      );
      const fresh = dailyAlerts.filter((a) => !seen.current.has(a.key));
      if (due.length || fresh.length) {
        due.forEach((c) => seen.current.add(c.key + c.time));
        fresh.forEach((a) => seen.current.add(a.key));
        const msg = [...due, ...fresh].map((c) => c.title).join("، ");
        set(msg);
        if (
          p?.browser_reminders &&
          "Notification" in window &&
          Notification.permission === "granted"
        )
          navigator.serviceWorker
            ?.getRegistration()
            .then((reg) =>
              reg?.showNotification("یادآوری MyPlanner", { body: msg }),
            )
            .catch(() => {});
      }
    }
    check();
    const i = setInterval(check, 30000);
    return () => clearInterval(i);
  }, [records]);
  return message ? (
    <div className="notice" role="status">
      {message} <button onClick={() => set("")}>بستن</button>
    </div>
  ) : null;
}
