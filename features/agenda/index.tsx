"use client";
import { useEffect, useState, useMemo, useRef } from "react";
import {
  Sunrise,
  Plus,
  CalendarDays,
  ArrowLeft,
  ArrowRight,
  Flag,
  Layers3,
  Activity,
} from "lucide-react";
import { useData } from "@/lib/data/provider";
import {
  addDays,
  weekStart,
  weekday,
  WEEKDAYS,
  formatJalali,
  formatClock,
  todayKey,
  dateKey,
  wallDateTime,
  clockMinutes,
  minutesClock,
} from "@/lib/dates";
import {
  plannedBlocks,
  freeIntervals,
  type PlannedBlock,
} from "@/features/scheduling/model";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { TaskForm, TermForm } from "./forms";
import { TimelineCard, keyFor, amount, names } from "./timeline";
import { Devotion } from "./devotion";
import { Summary } from "./summary";
import { actual, outcomes } from "./engine";
import { ZONE } from "./term";
import { taskInHistory } from "@/features/tracking/archive";
const tabs = {
  day: "برنامهٔ روز",
  week: "نمای هفته",
  backlog: "پیگیری کارها",
  report: "کارنامه",
  term: "تنظیم ترم",
};
export function Agenda() {
  const d = useData(),
    [now, N] = useState(() => new Date()),
    today = todayKey(ZONE),
    [picked, D] = useState(""),
    day = picked || today,
    [tab, T] = useState<keyof typeof tabs>("day"),
    [form, F] = useState(false),
    [notice, M] = useState(""),
    [weekly, W] = useState(true);
  useEffect(() => {
    const i = setInterval(() => N(new Date()), 20000);
    return () => clearInterval(i);
  }, []);
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i)),
    [day],
  );
  const week = useMemo(
    () => days.map((date) => plannedBlocks(d.records, date, ZONE)),
    [d.records, days],
  );
  const blocks = week[days.indexOf(day)] || [],
    completed = blocks.filter(
      (b) => outcomes(b.source)[keyFor(b)]?.state === "done",
    ).length;
  const deadlines = d.records.filter((r) => r.kind === "task" && r.data.smart && r.data.due_at);
  const awaiting = week.flat().filter((b) => +b.end <= +now && !outcomes(b.source)[keyFor(b)]);
  const jobs = deadlines
    .filter(
      (r) =>
        !taskInHistory(r, +now),
    )
    .sort(
      (a, b) =>
        Number(b.data.urgent || false) - Number(a.data.urgent || false) ||
        Date.parse(String(a.data.due_at)) - Date.parse(String(b.data.due_at)),
    );
  const metrics = jobs.map((t) => {
    const related = d.records.filter(
        (r) => r.kind === "event" && r.data.task_id === t.id,
      ),
      remaining = Math.max(
        0,
        Number(t.data.estimated_seconds) / 60 - actual(d.records, t.id),
      ),
      future = related.filter(
        (r) =>
          !Object.keys(outcomes(r)).length &&
          Date.parse(String(r.data.end_at)) > +now,
      );
    const allocated = future.reduce(
      (s, r) =>
        s +
        (Date.parse(String(r.data.end_at)) -
          Date.parse(String(r.data.start_at))) /
          60000,
      0,
    );
    const behind =
      related.some(
        (r) =>
          Date.parse(String(r.data.end_at)) <= +now &&
          Object.values(outcomes(r))[0]?.state !== "done",
      ) || Date.parse(String(t.data.due_at)) < +now;
    return {
      t,
      remaining,
      future,
      behind,
      missing: Math.max(0, remaining - allocated),
    };
  });
  const expired = metrics
    .flatMap((j) =>
      d.records
        .filter(
          (r) =>
            r.kind === "event" &&
            r.data.task_id === j.t.id &&
            !Object.keys(outcomes(r)).length &&
            Date.parse(String(r.data.end_at)) <= +now,
        )
        .map((r) => r.id),
    )
    .sort()
    .join("|");
  const last = useRef("");
  useEffect(() => {
    if (!d.loading && !d.pending && expired && last.current !== expired) {
      last.current = expired;
      void d.saveMany([]).catch((e) => M(e.message));
    }
  }, [d, expired]);
  const nearest = [...jobs].sort((a, b) =>
      String(a.data.due_at).localeCompare(String(b.data.due_at)),
    )[0],
    next = blocks.find((b) => +b.end > +now),
    pct = blocks.length ? Math.round((completed * 100) / blocks.length) : 0;
  const prefs = d.records.find((r) => r.kind === "settings")?.data;
  async function enable() {
    try {
      const local = await fetch("/api/agenda/alerts").then((r) => r.json());
      const browser =
        !local.available &&
        "Notification" in window &&
        (await Notification.requestPermission()) === "granted";
      await d.save(
        "settings",
        {
          ...prefs,
          reminders_enabled: true,
          desktop_reminders: !!local.available,
          browser_reminders: browser,
        },
        d.userId,
      );
      M(
        local.available
          ? "اعلان اجرای لپ‌تاپ فعال شد. پنجرهٔ اجرای برنامه را باز نگه دارید."
          : browser
            ? "اعلان دستگاه فعال شد."
            : "یادآوری داخل برنامه فعال شد. مجوز اعلان دستگاه را از تنظیمات مرورگر بررسی کنید.",
      );
    } catch (e) {
      M((e as Error).message);
    }
  }
  return (
    <div className="agenda-page">
      <section className="agenda-cover">
        <div className="cover-grid" />
        <div className="cover-copy">
          <div className="cover-date">
            <Sunrise size={18} />
            {WEEKDAYS[weekday(day)]} · {formatJalali(day)}
          </div>
          <h1>{day === today ? "امروز، به ترتیب زمان" : "دفتر برنامهٔ روز"}</h1>
          <p>
            {day === today && next
              ? "در برنامه · " + next.title
              : blocks.length
                ? amount(blocks.length) + " فعالیت در برنامه"
                : "برای این روز برنامه‌ای ثبت نشده است."}
          </p>
          <button className="agenda-add" onClick={() => F(!form)}>
            <Plus size={17} /> افزودن کار جدید
          </button>
        </div>
        <div
          className="cover-dial"
          style={{ "--pct": pct + "%" } as React.CSSProperties}
        >
          <div>
            <b>{amount(pct)}٪</b>
            <small>پیشرفت روز</small>
          </div>
        </div>
      </section>
      <div className="agenda-stats">
        <div>
          <Activity />
          <small>انجام‌شده / باقی‌مانده</small>
          <b>
            {amount(completed)} / {amount(blocks.length - completed)}
          </b>
        </div>
        <button onClick={() => T("backlog")}>
          <Layers3 />
          <small>کارهای عقب‌افتاده</small>
          <b>{amount(metrics.filter((j) => j.behind).length)}</b>
        </button>
        <div>
          <Flag />
          <small>نزدیک‌ترین موعد</small>
          <b>{nearest ? String(nearest.data.title) : "—"}</b>
          {nearest && (
            <small>{formatJalali(String(nearest.data.due_at))}</small>
          )}
        </div>
        <div>
          <CalendarDays />
          <small>ساعت تهران</small>
          <b dir="ltr">{formatClock(now, ZONE)}</b>
        </div>
      </div>
      {form && (
        <TaskForm
          finish={() => {
            F(false);
            T("backlog");
          }}
        />
      )}
      <nav className="agenda-tabs" aria-label="نمای برنامه">
        {Object.entries(tabs).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            onClick={() => T(id as keyof typeof tabs)}
          >
            {label}
          </button>
        ))}
      </nav>
      {notice && (
        <p role="status" className="notice">
          {notice} <button onClick={() => M("")}>بستن</button>
        </p>
      )}
      {tab !== "term" && (
        <div className="agenda-dates">
          <button aria-label="روز قبل" onClick={() => D(addDays(day, -1))}>
            <ArrowRight />
          </button>
          <JalaliDateInput label="تاریخ برنامه" value={day} onChange={D} />
          <button aria-label="روز بعد" onClick={() => D(addDays(day, 1))}>
            <ArrowLeft />
          </button>
          <button onClick={() => D("")}>امروز</button>
        </div>
      )}
      {tab === "term" && <TermForm />}
      {tab === "day" && (
        <div className="agenda-layout">
          <section className="panel">
            <h2>خط زمانی روز</h2>
            {!blocks.length && (
              <div className="empty">
                <CalendarDays />
                <p>
                  جدول هفتگی خود را از فایل پیوست وارد کنید یا یک کار زمان‌دار
                  بسازید.
                </p>
                <button onClick={() => T("term")}>ورود برنامهٔ ترم</button>
              </div>
            )}
            {blocks.map((b) => (
              <TimelineCard key={b.id} block={b} />
            ))}
          </section>
          <aside className="stack">
            <Devotion day={day} />
            <section className="panel stack">
              <h2>یادآور فعالیت بعدی</h2>
              <p>هنگام شروع فعالیت، تایمرِ بازِ کار قبلی نیز بررسی می‌شود.</p>
              <button onClick={enable}>
                {prefs?.desktop_reminders || prefs?.browser_reminders
                  ? "بررسی اعلان فعال"
                  : "فعال‌کردن اعلان لپ‌تاپ"}
              </button>
            </section>
            {weekday(day) === 3 && <LateReturn blocks={blocks} day={day} />}
          </aside>
        </div>
      )}
      {tab === "week" && (
        <div className="agenda-week">
          {week.map((all, i) => {
            const date = days[i];
            const free = freeIntervals(
              {
                start: +wallDateTime(date, "08:00", ZONE),
                end: +wallDateTime(date, "23:00", ZONE),
              },
              all
                .filter(
                  (b) => !b.source.data.reserve && !b.source.data.milestone,
                )
                .map((b) => ({ start: +b.start, end: +b.end })),
            );
            return (
              <section className="panel" key={date}>
                <h2>
                  {WEEKDAYS[weekday(date)]} · {formatJalali(date)}
                </h2>
                {deadlines
                  .filter(
                    (t) =>
                      dateKey(new Date(String(t.data.due_at)), ZONE) === date,
                  )
                  .map((t) => (
                    <p className="notice" key={t.id}>
                      موعد · {String(t.data.title)}
                    </p>
                  ))}
                {all.map((b) => (
                  <details key={b.id}>
                    <summary>
                      {formatClock(b.start, ZONE)} · {b.title}{" "}
                      {outcomes(b.source)[keyFor(b)]
                        ? " · " + names[outcomes(b.source)[keyFor(b)].state]
                        : +b.end <= +now ? " · منتظر ثبت نتیجه" : ""}
                    </summary>
                    <TimelineCard block={b} />
                  </details>
                ))}
                <small>
                  ظرفیت آزاد روز ·{" "}
                  {free
                    .map(
                      (s) =>
                        formatClock(new Date(s.start), ZONE) +
                        "–" +
                        formatClock(new Date(s.end), ZONE),
                    )
                    .join("، ") || "ندارد"}
                </small>
              </section>
            );
          })}
        </div>
      )}
      {tab === "backlog" && (
        <section className="panel stack">
          <h2>پیگیری کارها و ظرفیت تا موعد</h2>
          {awaiting.length > 0 && (
            <details>
              <summary>منتظر ثبت نتیجه در هفتهٔ انتخابی · {amount(awaiting.length)}</summary>
              {awaiting.map((b) => (
                <div key={b.id}>
                  <small>{formatJalali(b.occurrenceDate)}</small>
                  <TimelineCard block={b} />
                </div>
              ))}
            </details>
          )}
          {!metrics.length && <p>کار زمان‌دار بازی ندارید.</p>}
          {metrics.map(({ t, remaining, missing, behind, future }) => (
            <div key={t.id} className="agenda-job">
              <h3>{String(t.data.title)}</h3>
              <p>
                {behind ? "عقب‌افتاده · " : ""}
                {formatJalali(String(t.data.due_at))} · {amount(remaining)}{" "}
                دقیقه باقی‌مانده
              </p>
              {future.map((r) => (
                <small key={r.id}>
                  {formatJalali(String(r.data.start_at))}،{" "}
                  {formatClock(new Date(String(r.data.start_at)), ZONE)} ·{" "}
                </small>
              ))}
              {missing > 0 && (
                <p className="notice">
                  {amount(missing)} دقیقه ظرفیت کافی ندارد. موعد را از «کارها»
                  تمدید کنید یا یک بازهٔ رزرو آزاد کنید.
                </p>
              )}
            </div>
          ))}
        </section>
      )}
      {tab === "report" && (
        <>
          <div className="agenda-tabs">
            <button aria-pressed={!weekly} onClick={() => W(false)}>
              روزانه
            </button>
            <button aria-pressed={weekly} onClick={() => W(true)}>
              هفتگی
            </button>
          </div>
          <Summary day={day} weekly={weekly} records={d.records} />
        </>
      )}
    </div>
  );
}
function LateReturn({ blocks, day }: { blocks: PlannedBlock[]; day: string }) {
  const d = useData(),
    [arrival, A] = useState(""),
    [msg, M] = useState("");
  const work = blocks.findLast((b) => b.source.data.term && b.title === "کار"),
    commute = blocks.find(
      (b) => b.source.data.term && b.title.includes("برگشت"),
    ),
    dinner = blocks.find((b) => b.source.data.term && b.title.includes("شام"));
  if (!work || !commute || !dinner) return null;
  return (
    <form
      className="panel stack"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const trip = 60,
            finish = clockMinutes(arrival),
            leave = finish - trip;
          if (
            leave <= clockMinutes(formatClock(work.start, ZONE, "en")) ||
            finish >= 1380
          )
            throw Error("زمان رسیدن باید پس از کار و پیش از خواب باشد.");
          const changes = [
            [work, formatClock(work.start, ZONE, "en"), minutesClock(leave)],
            [commute, minutesClock(leave), arrival],
            [dinner, arrival, "23:00"],
          ] as const;
          await d.saveMany(
            changes.map(([b, start_time, end_time]) => {
              const recur = b.source.data.recurrence as {
                exceptions?: Record<string, unknown>;
              };
              return {
                kind: b.source.kind,
                id: b.source.id,
                data: {
                  ...b.source.data,
                  recurrence: {
                    ...recur,
                    exceptions: {
                      ...recur.exceptions,
                      [day]: { start_time, end_time },
                    },
                  },
                },
              };
            }),
          );
          M("فقط برنامهٔ همین چهارشنبه به‌روز شد.");
        } catch (e) {
          M((e as Error).message);
        }
      }}
    >
      <h2>بازگشت چهارشنبه</h2>
      <label>
        ساعت واقعی رسیدن به خانه
        <input
          type="time"
          required
          value={arrival}
          onChange={(e) => A(e.target.value)}
        />
      </label>
      <button>تنظیم کار، مسیر و شام</button>
      <p role="status">{msg}</p>
    </form>
  );
}
