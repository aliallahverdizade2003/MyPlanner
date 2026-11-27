"use client";
import { useEffect, useRef, useState } from "react";
import { useData } from "@/lib/data/provider";
import { todayKey, weekday, wallDateTime } from "@/lib/dates";
import { readStudy, reviewDates } from "@/features/study/model";
import { plannedBlocks } from "@/features/scheduling/model";
import { useTracking } from "@/lib/tracking/provider";
export function Reminders() {
  const { records } = useData();
  const { timer, act, busy } = useTracking();
  const [promptTimer, chooseTimer] = useState("");
  const seen = useRef(new Set<string>());
  const [message, set] = useState("");
  useEffect(() => {
    const p = records.find((r) => r.kind === "settings")?.data;
    if (p?.reminders_enabled === false) return;
    const tz = String(p?.timezone || "Asia/Tehran");
    function check() {
      const now = Date.now(),
        day = todayKey(tz),
        lead = Number(p?.reminder_lead_minutes ?? 10) * 60000;
      const blocks = plannedBlocks(records, day, tz);
      const candidates = blocks
        .filter((b) => +b.start > now)
        .map((b) => ({
          key: "before-" + b.id,
          time: +b.start,
          title: "به‌زودی · " + b.title,
        }));
      const active = blocks
        .filter(
          (b) =>
            +b.start <= now &&
            (b.source.data.milestone ? now - +b.start < 30000 : +b.end > now),
        )
        .at(-1);
      if (active) {
        const other =
          timer?.status === "running" &&
          Date.parse(String(timer.started_at)) < +active.start &&
          (!active.taskId || active.taskId !== timer.task_id);
        const key =
          "start-" +
          active.id +
          "-" +
          active.start.getTime() +
          (other ? timer.id : "");
        if (!seen.current.has(key + "0")) {
          candidates.push({
            key,
            time: 0,
            title:
              "اکنون وقت " +
              active.title +
              " است." +
              (other ? " تایمر قبلی هنوز روشن است." : ""),
          });
          if (other) chooseTimer(timer.id);
        }
      }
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
          (c.time === 0 || (c.time >= now - 60000 && c.time <= now + lead)) &&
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
              reg?.showNotification("یادآوری MyPlanner", {
                body: msg,
                tag: "myplanner-agenda",
              }),
            )
            .catch(() => {});
      }
    }
    check();
    const i = setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(i);
      document.removeEventListener("visibilitychange", check);
    };
  }, [records, timer]);
  return message ? (
    <div className="notice" role="status">
      {message}{" "}
      {promptTimer &&
        timer?.id === promptTimer &&
        timer.status === "running" && (
          <button
            disabled={busy}
            onClick={() => void act({ action: "stop", sessionId: promptTimer })}
          >
            پایان تایمر قبلی
          </button>
        )}{" "}
      <button onClick={() => set("")}>بستن</button>
    </div>
  ) : null;
}
