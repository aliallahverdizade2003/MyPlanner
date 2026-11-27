"use client";
import { useState } from "react";
import { useData } from "@/lib/data/provider";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { parseJalali, todayKey, wallDateTime } from "@/lib/dates";
import type { SaveRecord } from "@/lib/data/types";
import { parseTerm, ZONE } from "./term";
export function TermForm() {
  const d = useData(),
    p = d.records.find((r) => r.kind === "settings");
  const [first, F] = useState(parseJalali("۱۴۰۵/۰۹/۰۷")!),
    [last, L] = useState(parseJalali("۱۴۰۵/۱۰/۳۰")!),
    [file, setFile] = useState<File>(),
    [paste, P] = useState(""),
    [msg, M] = useState("");
  return (
    <section className="panel stack">
      <h2>برنامهٔ پایهٔ ترم</h2>
      <p>
        فایل متنی جدول هفتگی را انتخاب کنید. ساعت‌ها و اهداف فقط در فایل دادهٔ
        لپ‌تاپ ذخیره می‌شوند.
      </p>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            if (!file && !paste.trim())
              throw Error("فایل یا متن جدول‌ها را وارد کنید.");
            const imported = parseTerm(
              file ? await file.text() : paste,
              first,
              last,
            );
            if (
              d.records.some(
                (r) =>
                  r.kind === "event" &&
                  r.data.term &&
                  String((r.data.recurrence as { until?: string })?.until) >=
                    first &&
                  String(r.data.start_at).slice(0, 10) <= last,
              )
            )
              throw Error(
                "برای این بازه قبلاً برنامهٔ پایه ثبت شده است. از تقویم ویرایش کنید.",
              );
            await d.saveMany([
              ...imported.rows,
              {
                kind: "settings",
                id: d.userId,
                data: {
                  ...p?.data,
                  timezone: ZONE,
                  term_start: first,
                  term_end: last,
                  weekly_targets: imported.targets,
                  reminders_enabled: true,
                },
              },
            ]);
            M("برنامهٔ ترم در تقویم ثبت شد.");
          } catch (err) {
            M((err as Error).message);
          }
        }}
      >
        <JalaliDateInput label="شروع ترم" value={first} onChange={F} required />
        <JalaliDateInput label="پایان ترم" value={last} onChange={L} required />
        <label>
          فایل جدول‌های هفتگی
          <input
            type="file"
            accept=".txt,.md,text/plain"
            onChange={(e) => setFile(e.target.files?.[0])}
          />
        </label>
        <label>
          یا متن جدول‌ها را اینجا بچسبانید
          <textarea value={paste} onChange={(e) => P(e.target.value)} />
        </label>
        <button className="button btn-default" disabled={!!d.pending}>
          ثبت برنامهٔ پایه
        </button>
      </form>
      <p role="status">{msg}</p>
    </section>
  );
}
export function TaskForm({ finish }: { finish: () => void }) {
  const d = useData();
  const [due, D] = useState(todayKey(ZONE)),
    [msg, M] = useState("");
  return (
    <form
      className="panel stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        try {
          const deadline = wallDateTime(due, String(f.get("time")), ZONE);
          if (+deadline <= Date.now()) throw Error("موعد باید در آینده باشد.");
          const importance = f.get("importance");
          const assessment = String(f.get("assessment") || "");
          const batch: SaveRecord[] = [
            {
              kind: "task",
              data: {
                title: String(f.get("title")).trim(),
                description: String(f.get("description")),
                project_id: f.get("project") || undefined,
                agenda_category: String(f.get("category")),
                status: "todo",
                smart: true,
                priority: importance === "urgent" ? "high" : importance,
                urgent: importance === "urgent",
                due_at: deadline.toISOString(),
                estimated_seconds: Number(f.get("minutes")) * 60,
                min_minutes: Number(f.get("min")),
                splittable: f.has("split"),
                night: f.has("night"),
              },
            },
          ];
          if (assessment) {
            const title = assessment + " · " + String(f.get("title"));
            batch.push(
              {
                kind: "exam",
                data: { title, date: due, note: String(f.get("description")) },
              },
              {
                kind: "event",
                data: {
                  title,
                  agenda_category: "دانشگاه",
                  event_type: "university",
                  is_fixed: true,
                  is_locked: true,
                  milestone: true,
                  start_at: deadline.toISOString(),
                  end_at: new Date(+deadline + 1000).toISOString(),
                  time_zone: ZONE,
                },
              },
            );
          }
          await d.saveMany(batch);
          finish();
        } catch (err) {
          M((err as Error).message);
        }
      }}
    >
      <h2>افزودن کار با زمان‌بندی خودکار</h2>
      <div className="form-grid">
        <label>
          عنوان کار یا امتحان
          <input required name="title" maxLength={180} />
        </label>
        <label>
          دسته یا نام درس
          <input
            name="category"
            list="categories"
            defaultValue="تکالیف و پروژه‌های دانشگاه"
            required
          />
          <datalist id="categories">
            {[
              "تکالیف و پروژه‌های دانشگاه",
              "آمادگی میان‌ترم",
              "آمادگی پایان‌ترم",
              "تحویل پروژه",
              "Voice Command",
              "مطالعه کنکور",
              "شخصی",
              "اداری",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </datalist>
        </label>
        <JalaliDateInput
          label="تاریخ تحویل یا آزمون"
          required
          value={due}
          onChange={D}
        />
        <label>
          ساعت موعد
          <input name="time" type="time" defaultValue="23:59" required />
        </label>
        <label>
          زمان لازم (دقیقه)
          <input
            type="number"
            min="1"
            max="20000"
            defaultValue="60"
            required
            name="minutes"
          />
        </label>
        <label>
          حداقل هر جلسه (دقیقه)
          <input
            type="number"
            required
            min="1"
            max="1440"
            defaultValue="20"
            name="min"
          />
        </label>
        <label>
          اهمیت
          <select name="importance" defaultValue="medium">
            <option value="low">کم</option>
            <option value="medium">متوسط</option>
            <option value="high">زیاد</option>
            <option value="urgent">فوری</option>
          </select>
        </label>
        <label>
          ثبت موعد دانشگاهی
          <select name="assessment">
            <option value="">فقط کار</option>
            <option>میان‌ترم</option>
            <option>پایان‌ترم</option>
            <option>تحویل پروژه</option>
          </select>
        </label>
        <label>
          پروژهٔ مرتبط
          <select name="project">
            <option value="">بدون پروژه</option>
            {d.records
              .filter((r) => r.kind === "project")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {String(r.data.title)}
                </option>
              ))}
          </select>
        </label>
      </div>
      <label>
        توضیحات
        <textarea name="description" />
      </label>
      <label>
        <input type="checkbox" name="split" defaultChecked /> تقسیم به چند جلسه
      </label>
      <label>
        <input type="checkbox" name="night" /> اجازهٔ استفاده از وقت شب برای موعد
        نزدیک با حفظ حداقل شش ساعت خواب
      </label>
      <div className="actions">
        <button className="button btn-default" disabled={!!d.pending}>
          ثبت و زمان‌بندی
        </button>
        <button type="button" onClick={finish}>
          بستن
        </button>
      </div>
      <p role="alert">{msg}</p>
    </form>
  );
}
