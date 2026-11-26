"use client";

import { Button } from "@/components/ui";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import type { PlannerRecord } from "@/lib/data/types";
import {
  type StudyData, type StudyKind, parseStudyForm, priorities, resourceTypes, resourceUnits, studyLabels, topicStatuses,
} from "./model";
import styles from "./study.module.css";

export type EditorState = { kind: StudyKind; record?: PlannerRecord; defaults?: Record<string, unknown> };

function Input({ label, name, value, numeric, required = false }: {
  label: string;
  name: string;
  value?: unknown;
  numeric?: boolean;
  required?: boolean;
}) {
  return (
    <label>{label}
      <input
        name={name}
        defaultValue={typeof value === "string" || typeof value === "number" ? value : undefined}
        inputMode={numeric ? "numeric" : undefined}
        dir={numeric ? "ltr" : undefined}
        maxLength={numeric ? 12 : 240}
        required={required}
      />
    </label>
  );
}

function Notes({ name = "note", label = "یادداشت", value }: { name?: string; label?: string; value?: unknown }) {
  return <label>{label}<textarea name={name} rows={3} maxLength={8000} defaultValue={typeof value === "string" ? value : ""} /></label>;
}

function DateInput({ label, name, initial, digits, required = false }: { label: string; name: string; initial?: unknown; digits: "fa" | "en"; required?: boolean }) {
  const [value, setValue] = useState(typeof initial === "string" ? initial : "");
  return <JalaliDateInput label={label} name={name} value={value} onChange={setValue} digits={digits} required={required} />;
}

function Options({ options }: { options: Record<string, string> }) {
  return Object.entries(options).map(([key, label]) => <option key={key} value={key}>{label}</option>);
}

function LinkOptions({ items }: { items: Array<{ id: string; title: string }> }) {
  return items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>);
}

export function StudyEditor({ editor, data, lockedLink, close, save, today, digits }: {
  editor: EditorState;
  data: StudyData;
  lockedLink: boolean;
  today: string;
  digits: "fa" | "en";
  close: () => void;
  save: (kind: StudyKind, values: Record<string, unknown>, id?: string) => Promise<unknown>;
}) {
  const { kind, record, defaults } = editor;
  const values = record?.data ?? defaults ?? {};
  const dialog = useRef<HTMLDialogElement>(null);
  const [testSubject, setTestSubject] = useState(String(values.subject_id ?? ""));
  const [status, setStatus] = useState(String(values.status ?? "todo"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = `${record ? "ویرایش" : "افزودن"} ${studyLabels[kind]}`;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const form = new FormData(event.currentTarget);
      const next = parseStudyForm(kind, form, data, record);
      await save(kind, next, record?.id);
      close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "ذخیره انجام نشد. دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  let content: ReactNode;
  switch (kind) {
    case "subject":
      content = <>
        <Input label="نام درس" name="title" value={values.title} required />
        <label>پروژهٔ مرتبط
          <select name="project_id" defaultValue={String(values.project_id ?? "")}>
            <option value="">بدون پروژه</option><LinkOptions items={data.projects} />
          </select>
        </label>
        <Input label="هدف زمانی (دقیقه)" name="target_minutes" value={values.target_minutes ?? 0} numeric required />
        <label>اولویت<select name="priority" defaultValue={String(values.priority ?? "medium")}><Options options={priorities} /></select></label>
        <Notes name="description" label="توضیح" value={values.description} />
      </>;
      break;
    case "resource":
      content = <>
        <Input label="عنوان منبع" name="title" value={values.title} required />
        <label>درس
          {lockedLink && <input type="hidden" name="subject_id" value={String(values.subject_id)} />}
          <select name="subject_id" defaultValue={String(values.subject_id ?? "")} disabled={lockedLink} required>
            <option value="">انتخاب کنید</option><LinkOptions items={data.subjects} />
          </select>
        </label>
        <label>نوع منبع<select name="resource_type" defaultValue={String(values.resource_type ?? "book")}><Options options={resourceTypes} /></select></label>
        <label>واحد پیشرفت<select name="unit" defaultValue={String(values.unit ?? "chapters")}><Options options={resourceUnits} /></select></label>
        <Input label="تعداد کل" name="total" value={values.total} numeric required />
        <Input label="تعداد تکمیل‌شده" name="completed" value={values.completed ?? 0} numeric required />
        <Notes value={values.note} />
      </>;
      break;
    case "chapter":
      content = <>
        <Input label="عنوان فصل" name="title" value={values.title} required />
        <label>منبع
          {lockedLink && <input type="hidden" name="resource_id" value={String(values.resource_id)} />}
          <select name="resource_id" defaultValue={String(values.resource_id ?? "")} disabled={lockedLink} required>
            <option value="">انتخاب کنید</option>
            <LinkOptions items={data.resources.map((resource) => ({
              ...resource,
              title: `${data.subjects.find((subject) => subject.id === resource.subject_id)?.title ?? "درس"} / ${resource.title}`,
            }))} />
          </select>
        </label>
        <Notes value={values.note} />
      </>;
      break;
    case "topic":
      content = <>
        <Input label="عنوان مبحث" name="title" value={values.title} required />
        <label>فصل
          {lockedLink && <input type="hidden" name="chapter_id" value={String(values.chapter_id)} />}
          <select name="chapter_id" defaultValue={String(values.chapter_id ?? "")} disabled={lockedLink} required>
            <option value="">انتخاب کنید</option>
            <LinkOptions items={data.chapters.map((chapter) => ({
              ...chapter,
              title: `${data.resources.find((resource) => resource.id === chapter.resource_id)?.title ?? "منبع"} / ${chapter.title}`,
            }))} />
          </select>
        </label>
        <label>وضعیت<select name="status" value={status} onChange={({ currentTarget }) => setStatus(currentTarget.value)}><Options options={topicStatuses} /></select></label>
        {status === "done" ? (
          <label>درصد پیشرفت<input name="progress" dir="ltr" value="100" readOnly /></label>
        ) : (
          <Input label="درصد پیشرفت" name="progress" value={values.progress ?? 0} numeric required />
        )}
        <Input label="زمان مطالعه (دقیقه)" name="study_minutes" value={values.study_minutes ?? 0} numeric required />
        <DateInput digits={digits} label="تاریخ آخرین فعالیت" name="last_activity_date" initial={values.last_activity_date} />
        <Notes value={values.note} />
        <label className={styles.checkbox}><input type="checkbox" name="needs_review" defaultChecked={values.needs_review === true} />نیاز به مرور دارد</label>
      </>;
      break;
    case "test":
      content = <>
        <label>درس
          <select name="subject_id" value={testSubject} onChange={({ currentTarget }) => setTestSubject(currentTarget.value)} required>
            <option value="">انتخاب کنید</option><LinkOptions items={data.subjects} />
          </select>
        </label>
        <label>مبحث
          <select name="topic_id" key={testSubject} defaultValue={testSubject === values.subject_id ? String(values.topic_id ?? "") : ""}>
            <option value="">بدون مبحث</option><LinkOptions items={data.topics.filter((topic) => topic.subject_id === testSubject)} />
          </select>
        </label>
        <DateInput digits={digits} label="تاریخ تست" name="date" initial={values.date ?? today} required />
        <Input label="تعداد کل تست" name="total" value={values.total} numeric required />
        <Input label="تعداد درست" name="correct" value={values.correct ?? 0} numeric required />
        <Input label="تعداد غلط" name="incorrect" value={values.incorrect ?? 0} numeric required />
        <Input label="تعداد نزده" name="unanswered" value={values.unanswered ?? 0} numeric required />
        <Input label="زمان صرف‌شده (دقیقه)" name="minutes" value={values.minutes ?? 0} numeric required />
        <Notes value={values.note} />
      </>;
      break;
    case "study_review":
      content = <>
        <label>مبحث
          <select name="topic_id" defaultValue={String(values.topic_id ?? "")} required>
            <option value="">انتخاب کنید</option>
            <LinkOptions items={data.topics.map((topic) => ({
              ...topic,
              title: `${data.subjects.find((subject) => subject.id === topic.subject_id)?.title ?? "درس"} / ${topic.title}`,
            }))} />
          </select>
        </label>
        <DateInput digits={digits} label="تاریخ شروع" name="start_date" initial={values.start_date ?? today} required />
        <label>فاصله‌ها از روز شروع
          <input name="intervals" defaultValue={Array.isArray(values.intervals) ? values.intervals.join("، ") : ""} placeholder="۱، ۳، ۷، ۱۴، ۳۰" maxLength={180} required />
          <small>تعداد روزها را با ویرگول جدا کنید.</small>
        </label>
      </>;
      break;
    case "exam":
      content = <>
        <Input label="عنوان آزمون" name="title" value={values.title} required />
        <DateInput digits={digits} label="تاریخ آزمون" name="date" initial={values.date} required />
        <label>درس مرتبط
          <select name="subject_id" defaultValue={String(values.subject_id ?? "")}>
            <option value="">همهٔ درس‌ها</option><LinkOptions items={data.subjects} />
          </select>
        </label>
        <Notes value={values.note} />
      </>;
      break;
  }

  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="study-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}
    >
      <form className="stack" onSubmit={submit}>
        <div className="row">
          <h2 id="study-dialog-title">{title}</h2>
          <Button type="button" variant="secondary" aria-label="بستن" onClick={close} disabled={busy}><X size={18} /></Button>
        </div>
        <div className="form-grid">{content}</div>
        {error && <p className="notice" role="alert">{error}</p>}
        <div className="row">
          <Button type="submit" disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={close}>انصراف</Button>
        </div>
      </form>
    </dialog>
  );
}
