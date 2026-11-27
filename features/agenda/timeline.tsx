"use client";
import { useState } from "react";
import { Check, ChevronDown, Clock3 } from "lucide-react";
import { useData } from "@/lib/data/provider";
import type { SaveRecord } from "@/lib/data/types";
import {
  formatClock,
  formatJalali,
  addDays,
  wallDateTime,
  dateKey,
} from "@/lib/dates";
import { type PlannedBlock, plannedBlocks } from "@/features/scheduling/model";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { actual, outcomes, type Outcome } from "./engine";
import { category, ZONE } from "./term";
export const keyFor = (b: PlannedBlock) =>
  b.occurrenceDate +
  (b.source.data.reserve ? "_" + formatClock(b.start, ZONE, "en") : "");
export const length = (b: PlannedBlock) =>
  b.source.data.milestone ? 0 : Math.round((+b.end - +b.start) / 60000);
export const groupFor = (b: PlannedBlock) =>
  String(b.source.data.agenda_category || category(b.title));
export const amount = (n: number) =>
  n.toLocaleString("fa-IR", { maximumFractionDigits: 1 });
export const names = {
  done: "انجام شد",
  partial: "بخشی انجام شد",
  missed: "انجام نشد",
};
function paint(group: string) {
  if (group.includes("کنکور")) return "#26856e";
  if (/استخر|پیاده/.test(group)) return "#cf813f";
  if (/دانشگاه|کلاس/.test(group)) return "#4977be";
  if (/پروژه|Voice/.test(group)) return "#9468ac";
  if (group === "کار حضوری") return "#596785";
  return "#869481";
}
export function TimelineCard({ block: b }: { block: PlannedBlock }) {
  const d = useData(),
    key = keyFor(b),
    prior = outcomes(b.source)[key],
    task = d.records.find((r) => r.id === b.taskId),
    duration = length(b);
  const [mode, M] = useState(""),
    [field, F] = useState(""),
    [unit, U] = useState("minutes"),
    [reason, R] = useState(prior?.reason || ""),
    [msg, E] = useState(""),
    [date, D] = useState(b.occurrenceDate),
    [clock, C] = useState(formatClock(b.start, ZONE, "en"));
  const g = groupFor(b);
  async function record(state: Outcome["state"]) {
    try {
      const minutes =
        state === "done"
          ? duration
          : state === "missed"
            ? 0
            : Math.round(
                Number(field) * (unit === "percent" ? duration / 100 : 1),
              );
      if (
        state === "partial" &&
        (!Number.isInteger(minutes) || minutes <= 0 || minutes >= duration)
      )
        throw Error("مقدار باید بین صفر و مدت کامل فعالیت باشد.");
      const batch: SaveRecord[] = [];
      let recovery = prior?.recovery;
      if (task?.data.smart) {
        const total =
          actual(d.records, task.id) - (prior?.minutes || 0) + minutes;
        const done = total * 60 >= Number(task.data.estimated_seconds);
        batch.push({
          id: task.id,
          kind: "task",
          data: {
            ...task.data,
            status: done ? "done" : "doing",
            completed_at: done ? new Date().toISOString() : null,
          },
        });
      } else if (duration && (state !== "done" || recovery)) {
        const prefs = d.records.find((r) => r.kind === "settings")?.data;
        const due = [
          String(prefs?.term_end || "9999-12-31"),
          addDays(b.occurrenceDate, 7),
        ].sort()[0];
        recovery = recovery || crypto.randomUUID();
        const prev = d.records.find((r) => r.id === recovery);
        const remain = duration - minutes;
        batch.push({
          id: recovery,
          kind: "task",
          data: {
            ...prev?.data,
            title: "جبران · " + b.title,
            agenda_category: g,
            smart: true,
            splittable: true,
            min_minutes: 15,
            status: remain > 0 ? "todo" : "cancelled",
            priority: "medium",
            estimated_seconds: remain * 60,
            due_at: wallDateTime(due, "23:00", ZONE).toISOString(),
            description: "جبران فعالیت " + formatJalali(b.occurrenceDate),
          },
        });
      }
      batch.push({
        id: b.source.id,
        kind: b.source.kind,
        data: {
          ...b.source.data,
          results: {
            ...outcomes(b.source),
            [key]: { state, minutes, reason, recovery },
          },
        },
      });
      await d.saveMany(batch);
      M("");
      E("");
    } catch (e) {
      E((e as Error).message);
    }
  }
  async function move() {
    try {
      const start = wallDateTime(date, clock, ZONE),
        end = new Date(+start + duration * 60000);
      if (
        +start < Date.now() ||
        (task?.data.due_at && +end > Date.parse(String(task.data.due_at)))
      )
        throw Error("زمان باید در آینده و پیش از موعد باشد.");
      for (let day = date; day <= dateKey(end, ZONE); day = addDays(day, 1))
        if (
          plannedBlocks(
            d.records.filter((r) => r.id !== b.source.id),
            day,
            ZONE,
          ).some(
            (x) => !x.source.data.reserve && +x.start < +end && +x.end > +start,
          )
        )
          throw Error("این زمان با برنامهٔ موجود تداخل دارد.");
      await d.save(
        "event",
        {
          ...b.source.data,
          start_at: start.toISOString(),
          end_at: end.toISOString(),
          pinned: true,
        },
        b.source.id,
      );
      M("");
    } catch (e) {
      E((e as Error).message);
    }
  }
  return (
    <article
      className={"agenda-block " + (prior?.state === "done" ? "is-done" : "")}
      style={
        {
          "--block-color": task?.data.urgent ? "#c55254" : paint(g),
        } as React.CSSProperties
      }
    >
      <div className="agenda-hour">
        <b>{formatClock(b.start, ZONE)}</b>
        {duration > 0 && <small>{formatClock(b.end, ZONE)}</small>}
      </div>
      <div className="agenda-body">
        <small>
          {g} ·{" "}
          {b.source.data.reserve ? "ظرفیت رزرو" : b.fixed ? "ثابت" : "شناور"}
          {task?.data.urgent ? " · فوری" : ""}
        </small>
        <h3>{b.title}</h3>
        {prior && (
          <span className="outcome">
            {names[prior.state]} · {amount(prior.minutes)} دقیقه
          </span>
        )}
        <details>
          <summary>
            جزئیات <ChevronDown size={13} />
          </summary>
          <p>
            {String(task?.data.description || b.note || "توضیحی ثبت نشده است.")}
          </p>
          {!!task?.data.due_at && (
            <p>
              موعد · {formatJalali(String(task.data.due_at))}،{" "}
              {formatClock(new Date(String(task.data.due_at)), ZONE)}
            </p>
          )}
          {prior?.reason && <p>{prior.reason}</p>}
        </details>
        <div className="agenda-buttons">
          <button disabled={!!d.pending} onClick={() => record("done")}>
            <Check size={14} /> انجام شد
          </button>
          <button onClick={() => M(mode === "missed" ? "" : "missed")}>
            انجام نشد
          </button>
          {duration > 1 && (
            <button onClick={() => M(mode === "partial" ? "" : "partial")}>
              بخشی انجام شد
            </button>
          )}
          {!b.fixed && !b.repeats && !prior && (
            <button onClick={() => M("move")}>
              <Clock3 size={14} /> جابه‌جایی
            </button>
          )}
        </div>
        {mode === "move" ? (
          <div className="stack">
            <JalaliDateInput label="روز جدید" value={date} onChange={D} />
            <input
              aria-label="ساعت جدید"
              type="time"
              value={clock}
              onChange={(e) => C(e.target.value)}
            />
            <button onClick={move}>ذخیرهٔ زمان دستی</button>
          </div>
        ) : (
          mode && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void record(mode === "partial" ? "partial" : "missed");
              }}
            >
              {mode === "partial" && (
                <div className="row">
                  <label>
                    مقدار انجام‌شده
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      value={field}
                      onChange={(e) => F(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="واحد"
                    value={unit}
                    onChange={(e) => U(e.target.value)}
                  >
                    <option value="minutes">دقیقه</option>
                    <option value="percent">درصد</option>
                  </select>
                </div>
              )}
              <label>
                توضیح اختیاری
                <input
                  maxLength={500}
                  value={reason}
                  onChange={(e) => R(e.target.value)}
                />
              </label>
              <button disabled={!!d.pending}>
                ثبت وضعیت و بررسی فرصت بعدی
              </button>
            </form>
          )
        )}
        {msg && <p role="alert">{msg}</p>}
      </div>
    </article>
  );
}
