"use client";
import Link from "next/link";
import { useEffect, useState, useMemo } from "react";
import {
  CalendarDays,
  ArrowUpLeft,
  ArrowLeft,
  Timer,
  ListChecks,
  FolderKanban,
  Play,
  Layers2,
  Clock3,
  Rows3,
  Plus,
  Target,
  Repeat2,
  History,
} from "lucide-react";
import { useData } from "@/lib/data/provider";
import { useTracking } from "@/lib/tracking/provider";
import { elapsedSeconds } from "@/lib/tracking/metrics";
import {
  todayKey,
  addDays,
  weekStart,
  weekday,
  formatClock,
  formatJalali,
  jalaliParts,
  WEEKDAYS,
} from "@/lib/dates";
import { activityReport, goalSnapshot } from "./insights/model";
import { plannedBlocks, formatDuration } from "./scheduling/model";
export function Dashboard() {
  const { records, loading } = useData();
  const { sessions, timer } = useTracking();
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const i = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(i);
  }, []);
  const prefs = records.find((r) => r.kind === "settings")?.data || {};
  const zone = String(prefs.timezone || "Asia/Tehran"),
    digits = prefs.digits === "en" ? "en" : "fa",
    num = (n: number) => n.toLocaleString(digits === "fa" ? "fa-IR" : "en-US"),
    day = todayKey(zone);
  const hidden = new Set(
    Array.isArray(prefs.dashboard_hidden) ? prefs.dashboard_hidden : [],
  );
  const report = useMemo(
    () => activityReport(records, sessions, day, addDays(day, 1), zone),
    [records, sessions, day, zone],
  );
  const projects = records.filter(
    (r) => r.kind === "project" && (r.data.status || "active") === "active",
  );
  const blocks = useMemo(
    () => plannedBlocks(records, day, zone),
    [records, day, zone],
  );
  const nextEvent = blocks.find(
      (b) => b.source.kind === "event" && b.start >= clock,
    ),
    nextClass = blocks.find(
      (b) => b.source.kind === "class" && b.start >= clock,
    );
  const habits = records.filter(
    (r) =>
      r.kind === "habit" &&
      r.data.status === "active" &&
      String(r.data.start_date) <= day &&
      Array.isArray(r.data.weekdays) &&
      r.data.weekdays.includes(weekday(day)),
  );
  const goals = useMemo(
    () =>
      records
        .filter(
          (r) =>
            r.kind === "goal" &&
            ["day", "week"].includes(String(r.data.period_type)),
        )
        .map((g) => ({ g, s: goalSnapshot(g, records, sessions, day, zone) }))
        .filter((x) => x.s?.active),
    [records, sessions, day, zone],
  );
  const duration = (v: number) => formatDuration(v, digits);
  return (
    <>
      <header className="page-head">
        <div>
          <h1>نمای کلی</h1>
          <p>زمان، کارها و برنامهٔ امروز شما</p>
        </div>
        <Link className="button btn-default" href="/tasks?new=1">
          <Plus size={17} /> افزودن کار
        </Link>
      </header>
      <section className="day-banner">
        <div className="banner-head">
          <div>
            <span className="day-label">
              <CalendarDays size={16} /> امروز
            </span>
            <h2 suppressHydrationWarning>
              {WEEKDAYS[weekday(day)]}، {formatJalali(day)}
            </h2>
          </div>
          <span className="banner-clock" dir="ltr" suppressHydrationWarning>
            {formatClock(clock, zone, digits)}
          </span>
        </div>
        <div className="week-strip">
          {Array.from({ length: 7 }, (_, i) => {
            const d = addDays(weekStart(day), i);
            return (
              <Link
                key={d}
                className={d === day ? "selected" : ""}
                href={"/today?date=" + d}
              >
                <small>{WEEKDAYS[weekday(d)]}</small>
                <b>{num(jalaliParts(d).day)}</b>
              </Link>
            );
          })}
        </div>
      </section>
      {loading ? (
        <p role="status">در حال خواندن اطلاعات…</p>
      ) : (
        <>
          <div className="stat-grid">
            {!hidden.has("time") && (
              <Link href="/reports">
                <span className="tile-icon">
                  <Clock3 />
                </span>
                <p>زمان ثبت‌شدهٔ امروز</p>
                <strong>{duration(report.recordedSeconds)}</strong>
              </Link>
            )}
            {!hidden.has("tasks") && (
              <Link href="/tasks">
                <span className="tile-icon amber">
                  <ListChecks />
                </span>
                <p>کارهای امروز</p>
                <strong>
                  {num(report.completedTasks + report.pendingTasks)}
                </strong>
                <small>
                  {num(report.completedTasks)} انجام‌شده ·{" "}
                  {num(report.pendingTasks)} باقی‌مانده
                </small>
              </Link>
            )}
            {!hidden.has("projects") && (
              <Link href="/projects">
                <span className="tile-icon blue">
                  <FolderKanban />
                </span>
                <p>پروژه‌های فعال</p>
                <strong>{num(projects.length)}</strong>
              </Link>
            )}
          </div>
          <div className="dash-grid">
            {!hidden.has("schedule") && (
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <Rows3 />
                    برنامهٔ امروز
                  </h2>
                  <Link href="/today">
                    جدول روز <ArrowLeft />
                  </Link>
                </div>
                {nextEvent && (
                  <p className="notice">
                    رویداد بعدی · {nextEvent.title}،{" "}
                    {formatClock(nextEvent.start, zone, digits)}
                  </p>
                )}
                {nextClass && (
                  <p className="notice">
                    کلاس بعدی · {nextClass.title}،{" "}
                    {formatClock(nextClass.start, zone, digits)}
                  </p>
                )}
                {blocks.length ? (
                  blocks.map((b) => (
                    <div className="line" key={b.id}>
                      <b>{b.title}</b>
                      <span>
                        {formatClock(b.start, zone, digits)} –{" "}
                        {formatClock(b.end, zone, digits)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="empty">
                    <CalendarDays />
                    <strong>برای امروز هنوز برنامه‌ای ثبت نشده است.</strong>
                    <Link className="text-link" href="/today">
                      برنامه‌ریزی روز <ArrowLeft size={14} />
                    </Link>
                  </div>
                )}
              </section>
            )}
            {!hidden.has("timer") && (
              <section className="panel timer-box">
                <div className="panel-head">
                  <h2>
                    <Timer /> تایمر پروژه
                  </h2>
                  <Link href="/timers" aria-label="رفتن به تایمر">
                    <ArrowUpLeft />
                  </Link>
                </div>
                <b dir="ltr">
                  {timer
                    ? duration(elapsedSeconds(timer, clock.getTime()))
                    : digits === "fa"
                      ? "۰۰:۰۰:۰۰"
                      : "00:00:00"}
                </b>
                <p>
                  {timer
                    ? (projects.find((p) => p.id === timer.project_id)?.data
                        .title as string) || "جلسهٔ جاری"
                    : "تایمری فعال نیست."}
                </p>
                <Link className="button btn-default" href="/timers">
                  <Play size={15} />
                  {timer ? "کنترل تایمر" : "شروع تایمر"}
                </Link>
              </section>
            )}
            {!hidden.has("goals") && (
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <Target />
                    اهداف روز و هفته
                  </h2>
                  <Link href="/goals">
                    <Plus />
                  </Link>
                </div>
                {goals.length ? (
                  goals.map(({ g, s }) => (
                    <p key={g.id}>
                      {String(g.data.title)} ·{" "}
                      {num(Math.round(s?.percentage || 0))}٪
                    </p>
                  ))
                ) : (
                  <p className="muted">
                    هنوز هدفی برای این بازه تعریف نکرده‌اید.
                  </p>
                )}
              </section>
            )}
            {!hidden.has("habits") && (
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <Repeat2 />
                    عادت‌های امروز
                  </h2>
                  <Link href="/habits">
                    <ArrowUpLeft />
                  </Link>
                </div>
                {habits.length ? (
                  habits.map((h) => <p key={h.id}>{String(h.data.title)}</p>)
                ) : (
                  <p className="muted">برای امروز عادتی ثبت نشده است.</p>
                )}
              </section>
            )}
            {!hidden.has("recent") && (
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <History />
                    آخرین فعالیت‌ها
                  </h2>
                  <Link href="/timers">
                    <ArrowUpLeft />
                  </Link>
                </div>
                {sessions.length ? (
                  sessions.slice(0, 5).map((s) => (
                    <p key={s.id}>
                      {s.title || "فعالیت"} · {duration(elapsedSeconds(s))}
                    </p>
                  ))
                ) : (
                  <p className="muted">هنوز فعالیتی ثبت نشده است.</p>
                )}
              </section>
            )}
            <section className="panel">
              <div className="panel-head">
                <h2>
                  <Layers2 />
                  دسترسی سریع
                </h2>
              </div>
              <div className="actions">
                <Link href="/projects?new=1">افزودن پروژه</Link>
                <Link href="/timers?manual=1">ثبت دستی زمان</Link>
                <Link href="/today">افزودن رویداد</Link>
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
