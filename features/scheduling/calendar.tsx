"use client";

import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, EmptyState, PageHeader, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import {
  addDays, formatClock, formatJalali, jalaliParts, monthStart, nextMonthStart, shiftMonth, weekStart, WEEKDAYS,
} from "@/lib/dates";
import { DayPicker, EventEditor, jalaliMonthTitle } from "./editors";
import { plannedBlocks, schedulePreferences } from "./model";
import styles from "./scheduling.module.css";

function dateLabel(day: string, digits: "fa" | "en") {
  const date = formatJalali(day);
  return digits === "en" ? date.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16)) : date;
}

export function CalendarPage() {
  const { records, loading } = useData();
  const prefs = schedulePreferences(records);
  const [selected, setSelected] = useState<string>();
  const [view, setView] = useState<"month" | "week">("month");
  const [adding, setAdding] = useState(false);
  const day = selected ?? prefs.today;
  const month = monthStart(day);
  const first = view === "month" ? weekStart(month) : weekStart(day);
  const nextMonth = nextMonthStart(month);
  const count = view === "week" ? 7 : nextMonth <= addDays(first, 28) ? 28 : nextMonth <= addDays(first, 35) ? 35 : 42;
  const days = useMemo(() => Array.from({ length: count }, (_, index) => {
    const date = addDays(first, index);
    return { date, blocks: plannedBlocks(records, date, prefs.timeZone) };
  }), [count, first, records, prefs.timeZone]);
  const parts = jalaliParts(day);
  const selectedBlocks = days.find(({ date }) => date === day)?.blocks ?? [];
  const number = new Intl.NumberFormat(prefs.digits === "fa" ? "fa-IR" : "en-US", { useGrouping: false });

  function move(amount: number) {
    setSelected(view === "month" ? shiftMonth(day, amount) : addDays(day, amount * 7));
  }

  return <div className="stack">
    <PageHeader title="تقویم شمسی" description="رویدادها و کلاس‌ها را در ماه یا هفته بررسی کنید."
      actions={<Button onClick={() => setAdding(true)}><Plus size={17} /> افزودن رویداد</Button>} />
    {adding && <EventEditor key={day} initialDay={day} prefs={prefs} onClose={() => setAdding(false)} />}
    <Panel className="stack">
      <div className="actions">
        <Button size="icon" variant="secondary" aria-label={view === "month" ? "ماه قبل" : "هفته قبل"} onClick={() => move(-1)}><ChevronRight size={18} /></Button>
        <h2>{view === "month" ? jalaliMonthTitle(parts.year, parts.month, prefs.digits) : `${dateLabel(first, prefs.digits)} تا ${dateLabel(addDays(first, 6), prefs.digits)}`}</h2>
        <Button size="icon" variant="secondary" aria-label={view === "month" ? "ماه بعد" : "هفته بعد"} onClick={() => move(1)}><ChevronLeft size={18} /></Button>
        <Button size="sm" variant={view === "month" ? "default" : "secondary"} aria-pressed={view === "month"} onClick={() => setView("month")}>ماه</Button>
        <Button size="sm" variant={view === "week" ? "default" : "secondary"} aria-pressed={view === "week"} onClick={() => setView("week")}>هفته</Button>
      </div>
      <div className={styles.calendarGrid}>
        {[6, 0, 1, 2, 3, 4, 5].map((index) => <div className={styles.weekday} key={index}>{WEEKDAYS[index]}</div>)}
        {days.map(({ date, blocks }) => (
          <button type="button" key={date} aria-label={`${dateLabel(date, prefs.digits)}، ${number.format(blocks.length)} رویداد`}
            aria-pressed={date === day} aria-current={date === prefs.today ? "date" : undefined}
            data-outside={date < month || date >= nextMonth}
            onClick={() => setSelected(date)} className={styles.calendarDay}>
            <span>{number.format(jalaliParts(date).day)}</span>
            <span className={styles.calendarDots} aria-hidden="true">{blocks.slice(0, 3).map((block) => <i key={block.id} data-fixed={block.fixed} />)}</span>
            {view === "week" && blocks.slice(0, 3).map(({ title, id }) => <small key={id}>{title}</small>)}
          </button>
        ))}
      </div>
      <DayPicker value={day} onChange={setSelected} prefs={prefs} />
    </Panel>
    <Panel className="stack">
      <div className="actions"><h2>{dateLabel(day, prefs.digits)}</h2>
        <Link className="button btn-secondary" href={`/today?date=${day}`}>جدول برنامه روز</Link>
      </div>
      {loading ? <p role="status">در حال دریافت تقویم…</p> : selectedBlocks.length ? <ul className={styles.blockList}>
        {selectedBlocks.map((block) => <li key={block.id}>
          <strong>{block.title}</strong>
          <span>{`${formatClock(block.start, prefs.timeZone, prefs.digits)} تا ${formatClock(block.end, prefs.timeZone, prefs.digits)}`}</span>
        </li>)}
      </ul> : <EmptyState icon={CalendarDays} title="برای این روز رویدادی ثبت نشده است." />}
    </Panel>
  </div>;
}
