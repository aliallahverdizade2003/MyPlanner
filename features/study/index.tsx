"use client";

import { Button } from "@/components/ui";
import { BarChart3, BookMarked, BookOpen, CalendarDays } from "lucide-react";
import { useMemo, useState } from "react";
import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { formatJalali, normalizeDigits, todayKey } from "@/lib/dates";
import { includedSeconds } from "@/lib/tracking/metrics";
import { useTracking } from "@/lib/tracking/provider";
import { ReviewsExamsPanel, TestsPanel } from "./assessment";
import { EmptyStudy, ResourcesPanel, SubjectsPanel, type StudyActions, type StudyFormat } from "./curriculum";
import { StudyEditor, type EditorState } from "./editor";
import { readStudy, type Item, type StudyData, type StudyKind, type StudyReview, type Subject } from "./model";
import styles from "./study.module.css";

const tabs = [
  { id: "subjects", label: "درس‌ها", Icon: BookOpen },
  { id: "sources", label: "منابع و مباحث", Icon: BookMarked },
  { id: "tests", label: "تست و آمار", Icon: BarChart3 },
  { id: "reviews", label: "مرور و آزمون", Icon: CalendarDays },
] as const;

async function studySettingsId(userId: string) {
  const input = new TextEncoder().encode(`MyPlanner/study-settings/${userId}`);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", input)).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function editorLinksLocked(kind: StudyKind, id: string, data: StudyData) {
  if (kind === "resource") return data.chapters.some((item) => item.resource_id === id);
  if (kind === "chapter") return data.topics.some((item) => item.chapter_id === id);
  if (kind === "topic") return data.tests.some((item) => item.topic_id === id) || data.reviews.some((item) => item.topic_id === id);
  return false;
}

function dependentRecords(record: PlannerRecord, data: StudyData) {
  if (record.kind === "subject") {
    return data.resources.some((item) => item.subject_id === record.id) ||
      data.tests.some((item) => item.subject_id === record.id) ||
      data.exams.some((item) => item.subject_id === record.id);
  }
  return editorLinksLocked(record.kind as StudyKind, record.id, data);
}

function useStudyFormat(digits: "en" | "fa", timeZone: string): StudyFormat {
  return useMemo(() => {
    const number = new Intl.NumberFormat(digits === "en" ? "en-GB" : "fa-IR", { maximumFractionDigits: 1 });
    return {
      number: (value) => number.format(value),
      date: (key) => digits === "en" ? normalizeDigits(formatJalali(key, timeZone)) : formatJalali(key, timeZone),
      percent: (value) => value === null ? "—" : `${number.format(value)}${digits === "en" ? "%" : "٪"}`,
      hours: (minutes) => {
        const rounded = Math.round(minutes);
        const hour = Math.trunc(rounded / 60);
        const minute = rounded % 60;
        if (!hour) return `${number.format(minute)} دقیقه`;
        return `${number.format(hour)} ساعت${minute ? ` و ${number.format(minute)} دقیقه` : ""}`;
      },
    };
  }, [digits, timeZone]);
}

export function StudyPage() {
  const { records, loading, userId, save, remove } = useData();
  const { sessions } = useTracking();
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]["id"]>("subjects");
  const [filteredSubject, setFilteredSubject] = useState("");
  const [editor, setEditor] = useState<EditorState>();
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const data = useMemo(() => readStudy(records), [records]);
  const projectMinutes = useMemo(() => {
    const totals = new Map<string, number>();
    for (const session of sessions) {
      const minutes = includedSeconds(session) / 60;
      totals.set(session.project_id, (totals.get(session.project_id) ?? 0) + minutes);
    }
    return totals;
  }, [sessions]);
  function actualMinutes(subject: Item<Subject>) {
    if (subject.project_id) return projectMinutes.get(subject.project_id) ?? 0;
    return data.topics.reduce((sum, topic) => sum + (topic.subject_id === subject.id ? topic.study_minutes : 0), 0);
  }

  const userSettings = records.find((record) => record.kind === "settings");
  const digits = userSettings?.data.digits === "en" ? "en" : "fa";
  const timeZone = typeof userSettings?.data.timezone === "string" ? userSettings.data.timezone : "Asia/Tehran";
  const today = todayKey(timeZone);
  const format = useStudyFormat(digits, timeZone);
  const preferences = records.find((record) => record.kind === "study_settings");
  const enabled = preferences?.data.enabled === true;
  const subjectId = data.subjects.some((subject) => subject.id === filteredSubject) ? filteredSubject : "";
  const subjects = data.subjects.filter((subject) => !subjectId || subject.id === subjectId);

  function announce(text: string, error = false) {
    setMessage(text);
    setFailed(error);
  }

  async function mutate(action: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
      announce(success);
    } catch (reason) {
      announce(reason instanceof Error ? reason.message : "عملیات انجام نشد. دوباره تلاش کنید.", true);
    } finally {
      setBusy(false);
    }
  }

  function setModule(next: boolean) {
    void mutate(
      async () => save("study_settings", { enabled: next }, preferences?.id ?? await studySettingsId(userId)),
      next ? "ماژول مطالعه فعال شد." : "ماژول مطالعه غیرفعال شد.",
    );
  }

  function open(next: EditorState) {
    setMessage("");
    setEditor(next);
  }

  const actions: StudyActions = {
    open,
    edit: (id) => {
      const record = records.find((item) => item.id === id);
      if (record) open({ kind: record.kind as StudyKind, record });
    },
    remove: (id) => {
      const record = records.find((item) => item.id === id);
      if (!record) return;
      if (dependentRecords(record, data)) {
        announce("این رکورد داده‌های مرتبط دارد. ابتدا ارتباط را تغییر دهید یا موارد وابسته را حذف کنید.", true);
        return;
      }
      if (window.confirm("این رکورد حذف شود؟")) void mutate(() => remove(id), "رکورد حذف شد.");
    },
    busy,
  };

  function toggleReview(review: Item<StudyReview>, key: string) {
    const { id, completed_dates: completed, ...settings } = review;
    const done = completed.includes(key);
    const next = done ? completed.filter((date) => date !== key) : [...completed, key].sort();
    void mutate(() => save("study_review", { ...settings, completed_dates: next }, id), done ? "ثبت مرور لغو شد." : "انجام مرور ثبت شد.");
  }

  if (loading && !records.length) return <section className="panel" aria-live="polite">در حال دریافت اطلاعات مطالعه…</section>;

  return (
    <section className="stack">
      <div className="row">
        <h1>مطالعه و کنکور</h1>
        {enabled && <Button type="button" variant="secondary" onClick={() => setModule(false)} disabled={busy}>غیرفعال‌کردن ماژول</Button>}
      </div>
      {message && <p className="notice" role={failed ? "alert" : "status"}>{message}</p>}
      {!enabled ? (
        <EmptyStudy
          title="ماژول مطالعه غیرفعال است."
          description="برای مدیریت درس‌ها، منابع، تست‌ها و مرور، ماژول را فعال کنید. اطلاعات مطالعه پس از غیرفعال‌کردن حفظ می‌شوند."
          action={busy ? "در حال ذخیره…" : "فعال‌سازی ماژول مطالعه"}
          onAction={() => setModule(true)}
        />
      ) : (
        <>
          <div className={styles.toolbar}>
            <nav aria-label="بخش‌های مطالعه" className={styles.tabs}>
              {tabs.map(({ id, label, Icon }) => (
                <Button type="button" key={id} aria-pressed={id === activeTab} variant={id === activeTab ? "default" : "secondary"} onClick={() => setActiveTab(id)}>
                  <Icon size={17} aria-hidden />{label}
                </Button>
              ))}
            </nav>
            {data.subjects.length > 0 && (
              <label className={styles.filter}>فیلتر درس
                <select value={subjectId} onChange={({ currentTarget }) => setFilteredSubject(currentTarget.value)}>
                  <option value="">همهٔ درس‌ها</option>
                  {data.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.title}</option>)}
                </select>
              </label>
            )}
          </div>
          {activeTab === "subjects" && <SubjectsPanel data={data} subjects={subjects} format={format} actualMinutes={actualMinutes} actions={actions} />}
          {activeTab === "sources" && <ResourcesPanel data={data} subjectId={subjectId} format={format} actions={actions} />}
          {activeTab === "tests" && <TestsPanel data={data} today={today} subjectId={subjectId} format={format} actions={actions} />}
          {activeTab === "reviews" && <ReviewsExamsPanel data={data} today={today} subjectId={subjectId} format={format} actions={actions} actualMinutes={actualMinutes} toggleReview={toggleReview} />}
        </>
      )}
      {editor && enabled && (
        <StudyEditor
          key={editor.record?.id ?? editor.kind}
          editor={editor}
          data={data}
          today={today}
          digits={digits}
          lockedLink={Boolean(editor.record && editorLinksLocked(editor.kind, editor.record.id, data))}
          close={() => setEditor(undefined)}
          save={async (kind, values, id) => {
            const result = await save(kind, values, id);
            announce("اطلاعات مطالعه ذخیره شد.");
            return result;
          }}
        />
      )}
    </section>
  );
}
