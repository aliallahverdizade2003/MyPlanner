"use client";
import { ArchiveTabs } from "@/features/tracking/archive";

import Link from "next/link";
import { GraduationCap, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { formatJalali, normalizeDigits, toPersianDigits, weekday, WEEKDAYS } from "@/lib/dates";
import { JalaliDateInput } from "./date-input";
import { ClassEditor, EventEditor } from "./editors";
import { getExceptions, readNumber, readString, schedulePreferences, type SchedulePreferences } from "./model";
import styles from "./scheduling.module.css";

function localDate(date: string, prefs: SchedulePreferences) {
  const label = formatJalali(date);
  return prefs.digits === "fa" ? label : normalizeDigits(label);
}

function localClock(time: string, prefs: SchedulePreferences) {
  return prefs.digits === "fa" ? toPersianDigits(time) : time;
}

function ExceptionsForm({
  record, prefs, onClose,
}: {
  record: PlannerRecord;
  prefs: SchedulePreferences;
  onClose: () => void;
}) {
  const { save } = useData();
  const { data, id } = record;
  const exceptions = getExceptions(data.exceptions);
  const start = readString(data, "start_date");
  const end = readString(data, "end_date");
  const [day, setDay] = useState(data.repeat === true ? "" : start);
  const [mode, setMode] = useState("cancel");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!day || day < start || day > end || (data.repeat === true && weekday(day) !== data.weekday)) {
      return setError("این تاریخ با روز برگزاری کلاس و بازهٔ ترم هم‌خوانی ندارد.");
    }
    const values = new FormData(event.currentTarget);
    const from = String(values.get("start_time"));
    const to = String(values.get("end_time"));
    if (mode === "change" && to <= from) return setError("ساعت پایان باید بعد از شروع باشد.");
    const next = { ...exceptions };
    if (mode === "restore") delete next[day];
    else if (mode === "cancel") next[day] = null;
    else next[day] = { start_time: from, end_time: to };
    setBusy(true);
    setError("");
    try {
      await save("class", { ...data, exceptions: next }, id);
      onClose();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "ذخیره استثنا انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    <h3>استثناهای کلاس</h3>
    {Object.keys(exceptions).length > 0 && <ul className={styles.blockList}>
      {Object.entries(exceptions).sort(([a], [b]) => a.localeCompare(b)).map(([date, entry]) =>
        <li key={date}>
          <span>{localDate(date, prefs)} · {entry ? `${localClock(entry.start_time, prefs)} تا ${localClock(entry.end_time, prefs)}` : "لغو شده"}</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => { setDay(date); setMode("restore"); }}>بازگردانی جلسه</Button>
        </li>)}
    </ul>}
    <div className="form-grid">
      <Field label="تاریخ جلسه"><JalaliDateInput required value={day} onChange={setDay} digits={prefs.digits} /></Field>
      <Field label="تغییر"><select value={mode} onChange={(event) => setMode(event.target.value)}>
        <option value="cancel">لغو جلسه</option><option value="change">تغییر ساعت</option><option value="restore">بازگردانی جلسه</option>
      </select></Field>
      {mode === "change" && <>
        <Field label="ساعت جدید شروع"><input type="time" dir="ltr" name="start_time" required defaultValue={exceptions[day]?.start_time ?? readString(data, "start_time")} /></Field>
        <Field label="ساعت جدید پایان"><input type="time" dir="ltr" name="end_time" required defaultValue={exceptions[day]?.end_time ?? readString(data, "end_time")} /></Field>
      </>}
    </div>
    <label className="row"><input type="checkbox" required /> تغییر این جلسهٔ ثابت را تأیید می‌کنم</label>
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="actions"><Button type="submit" disabled={busy}>ذخیره استثنا</Button><Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
  </form>;
}

export function UniversityPage() {
  const { records, loading, remove } = useData();
  const prefs = schedulePreferences(records);
  const [history, setHistory] = useState(false);
  const past = (r: PlannerRecord) => String(r.data.end_date) < prefs.today;
  const all = records.filter(({ kind }) => kind === "class");
  const classes = all.filter((r) => past(r) === history).sort((a, b) =>
    readString(b.data, "start_date").localeCompare(readString(a.data, "start_date")),
  );
  const [editing, setEditing] = useState<PlannerRecord | "new">();
  const [holiday, setHoliday] = useState(false);
  const [exception, setException] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function erase(id: string) {
    setBusy(true);
    setError("");
    try {
      await remove(id);
      setDeleting(undefined);
      if (exception === id) setException(undefined);
      if (editing !== "new" && editing?.id === id) setEditing(undefined);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "کلاس حذف نشد.");
    } finally {
      setBusy(false);
    }
  }

  const create = <Button onClick={() => { setEditing("new"); setHoliday(false); }}><Plus size={16} /> افزودن کلاس</Button>;
  return <div className="stack">
    <PageHeader title="برنامه دانشگاه" description="کلاس‌های ثابت، ترم‌ها و تغییر جلسه‌ها را ثبت کنید."
      actions={<div className="actions">{create}<Button variant="secondary" onClick={() => {
        setHoliday(true); setEditing(undefined);
      }}>ثبت تعطیلی</Button></div>} />
    <ArchiveTabs history={history} onChange={setHistory} label="کلاس‌های پایان‌یافته" count={all.filter(past).length} />
    {editing && <ClassEditor key={editing === "new" ? "new" : editing.id} record={editing === "new" ? undefined : editing}
      prefs={prefs} onClose={() => setEditing(undefined)} />}
    {holiday && <EventEditor key="holiday" initialDay={prefs.today} initialType="holiday" prefs={prefs} onClose={() => setHoliday(false)} />}
    <Panel className="stack">
      <div className="actions"><h2>کلاس‌ها</h2><Link href="/calendar" className="text-link">مشاهده تقویم</Link></div>
      {loading && <p role="status">در حال دریافت کلاس‌ها…</p>}
      {!classes.length && !loading && <EmptyState icon={GraduationCap} title={history ? "بایگانی خالی است." : "هنوز کلاسی ایجاد نکرده‌اید."} action={create} />}
      {classes.length > 0 && <ul className={styles.formList}>{classes.map((record) => {
        const { id, data } = record;
        const from = readString(data, "start_date");
        const to = readString(data, "end_date");
        return <li key={id} className="stack">
          <div className="actions">
            <i className={styles.swatch} aria-hidden="true" style={{ backgroundColor: readString(data, "color", "#6557d8") }} />
            <h3>{readString(data, "title")}</h3><Badge>ثابت و قفل‌شده</Badge>
            {data.repeat === true && <Badge tone="green">هفتگی</Badge>}
            {to < prefs.today && <Badge>پایان‌یافته</Badge>}
          </div>
          <div className={styles.summary}>
            <span><small>زمان</small>{WEEKDAYS[readNumber(data, "weekday")]} · <bdi>{localClock(readString(data, "start_time"), prefs)} تا {localClock(readString(data, "end_time"), prefs)}</bdi></span>
            <span><small>{data.repeat === true ? "بازه ترم" : "تاریخ"}</small>{localDate(from, prefs)}{from !== to && ` تا ${localDate(to, prefs)}`}</span>
            {Boolean(data.professor) && <span><small>استاد</small>{readString(data, "professor")}</span>}
            {Boolean(data.location) && <span><small>محل</small>{readString(data, "location")}</span>}
          </div>
          {Boolean(data.description) && <p>{readString(data, "description")}</p>}
          <div className="actions">
            <Button size="sm" variant="secondary" onClick={() => { setEditing(record); setHoliday(false); window.scrollTo({ top: 0, behavior: "smooth" }); }}>ویرایش سری</Button>
            <Button size="sm" variant="secondary" onClick={() => setException(exception === id ? undefined : id)} aria-expanded={exception === id}>تغییر جلسه</Button>
            <Button size="sm" variant="danger" onClick={() => { setDeleting(id); setError(""); }}>حذف کلاس</Button>
          </div>
          {exception === id && <ExceptionsForm record={record} prefs={prefs} onClose={() => setException(undefined)} />}
          {deleting === id && <div className="notice" role="alert"><p>حذف کلاس و تمام جلسه‌های آن را تأیید می‌کنید؟</p>
            <div className="actions"><Button variant="danger" disabled={busy} onClick={() => { void erase(id); }}>تأیید حذف</Button>
              <Button variant="ghost" onClick={() => setDeleting(undefined)}>انصراف</Button></div>
            {error && <p>{error}</p>}
          </div>}
        </li>;
      })}</ul>}
    </Panel>
  </div>;
}
