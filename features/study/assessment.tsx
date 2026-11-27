"use client";

import { ArchiveTabs } from "@/features/tracking/archive";
import { Button } from "@/components/ui";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { addDays, weekStart } from "@/lib/dates";
import { EmptyStudy, ItemActions, type StudyActions, type StudyFormat } from "./curriculum";
import {
  daysUntil, percentage, reviewDates, testSummary, testTrend, type Item, type StudyData, type StudyReview, type Subject,
} from "./model";
import styles from "./study.module.css";

export function TestsPanel({ data, today, subjectId, format, actions }: {
  data: StudyData;
  today: string;
  subjectId: string;
  format: StudyFormat;
  actions: StudyActions;
}) {
  const [weekOffset, setWeekOffset] = useState(0);
  const firstDay = addDays(weekStart(today), weekOffset * 7);
  const tests = data.tests.filter((test) => !subjectId || test.subject_id === subjectId);
  const trend = testTrend(tests, firstDay);
  const peak = Math.max(1, ...trend.map((day) => day.total));
  const weeksTests = tests.filter((test) => test.date >= firstDay && test.date <= addDays(firstDay, 6));
  const weekly = testSummary(weeksTests);
  const daily = testSummary(tests.filter((test) => test.date === today));
  const topics = data.topics.filter((topic) => !subjectId || topic.subject_id === subjectId);
  const create = () => actions.open({ kind: "test", defaults: { subject_id: subjectId } });

  if (!data.subjects.length) return <EmptyStudy title="برای ثبت تست، ابتدا یک درس بسازید." action="افزودن درس" onAction={() => actions.open({ kind: "subject" })} />;
  if (!tests.length) return <EmptyStudy title="هنوز جلسهٔ تستی ثبت نشده است." action="ثبت جلسهٔ تست" onAction={create} />;

  return (
    <section className="stack">
      <div className="row">
        <h2>تست و آمار</h2>
        <Button type="button" onClick={create} disabled={actions.busy}><Plus size={16} />ثبت جلسهٔ تست</Button>
      </div>
      <article className="panel stack">
        <div className="row">
          <h3>تعداد تست به تفکیک روز</h3>
          <div className="row">
            <Button type="button" variant="secondary" aria-label="هفتهٔ قبل" onClick={() => setWeekOffset(weekOffset - 1)}><ChevronRight size={18} /></Button>
            <Button type="button" variant="secondary" aria-label="بازگشت به این هفته" onClick={() => setWeekOffset(0)}>این هفته</Button>
            <Button type="button" variant="secondary" aria-label="هفتهٔ بعد" onClick={() => setWeekOffset(weekOffset + 1)}><ChevronLeft size={18} /></Button>
          </div>
        </div>
        <p className={styles.meta}>از {format.date(firstDay)} تا {format.date(addDays(firstDay, 6))}</p>
        <dl className={styles.metrics}>
          <div><dt>تست امروز</dt><dd>{format.number(daily.total)}</dd></div>
          <div><dt>تست هفتهٔ انتخاب‌شده</dt><dd>{format.number(weekly.total)}</dd></div>
          <div><dt>درست از جواب‌داده‌شده</dt><dd>{format.percent(weekly.accuracy)}</dd></div>
          <div><dt>نرخ پاسخ‌دهی</dt><dd>{format.percent(weekly.answerRate)}</dd></div>
          <div><dt>زمان تست هفته</dt><dd>{format.hours(weekly.minutes)}</dd></div>
        </dl>
        <ul className={styles.trend} aria-label="تعداد تست و نرخ پاسخ صحیح روزانه">
          {trend.map((day) => (
            <li key={day.key} className={styles.trendDay}>
              <span>{format.date(day.key)}</span>
              <progress max={peak} value={day.total} aria-label={`تست‌های ${format.date(day.key)}`} />
              <bdi>{format.number(day.total)} تست</bdi>
              <bdi>صحیح {format.percent(day.accuracy)}</bdi>
            </li>
          ))}
        </ul>
      </article>
      {topics.length > 0 && (
        <article className="panel stack">
          <h3>عملکرد مباحث در هفتهٔ انتخاب‌شده</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>مبحث</th><th>پیشرفت</th><th>تست</th><th>درست از جواب‌داده‌شده</th><th>نرخ پاسخ‌دهی</th></tr></thead>
              <tbody>
                {topics.map((topic) => {
                  const summary = testSummary(weeksTests.filter((test) => test.topic_id === topic.id));
                  return <tr key={topic.id}><th scope="row">{topic.title}</th><td>{format.percent(topic.progress)}</td><td>{format.number(summary.total)}</td><td>{format.percent(summary.accuracy)}</td><td>{format.percent(summary.answerRate)}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </article>
      )}
      <article className="panel stack">
        <h3>جلسه‌های ثبت‌شده</h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>تاریخ</th><th>درس و مبحث</th><th>کل</th><th>درست</th><th>غلط</th><th>نزده</th><th>زمان</th><th>یادداشت</th><th>عملیات</th></tr></thead>
            <tbody>
              {tests.toSorted((a, b) => b.date.localeCompare(a.date)).map((test) => {
                const subject = data.subjects.find((item) => item.id === test.subject_id)?.title ?? "درس";
                const topic = data.topics.find((item) => item.id === test.topic_id)?.title;
                return (
                  <tr key={test.id}>
                    <td>{format.date(test.date)}</td>
                    <th scope="row">{topic ? `${subject} / ${topic}` : subject}</th>
                    <td>{format.number(test.total)}</td>
                    <td>{format.number(test.correct)}</td>
                    <td>{format.number(test.incorrect)}</td>
                    <td>{format.number(test.unanswered)}</td>
                    <td>{format.hours(test.minutes)}</td>
                    <td className={styles.note}>{test.note || "—"}</td>
                    <td><ItemActions id={test.id} label={`جلسهٔ تست ${subject} در ${format.date(test.date)}`} actions={actions} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}

export function ReviewsExamsPanel({ data, today, subjectId, format, actions, actualMinutes, toggleReview }: {
  data: StudyData;
  today: string;
  subjectId: string;
  format: StudyFormat;
  actions: StudyActions;
  actualMinutes: (subject: Item<Subject>) => number;
  toggleReview: (review: Item<StudyReview>, date: string) => void;
}) {
  const topics = data.topics.filter((topic) => !subjectId || topic.subject_id === subjectId);
  const topicIds = new Set(topics.map((topic) => topic.id));
  const [reviewHistory, setReviewHistory] = useState(false);
  const [examHistory, setExamHistory] = useState(false);
  const complete = (r: StudyReview) => reviewDates(r).every((date) => r.completed_dates.includes(date));
  const reviews = data.reviews.filter((review) => topicIds.has(review.topic_id));
  const exams = data.exams.filter((exam) => !subjectId || !exam.subject_id || exam.subject_id === subjectId);
  const flagged = topics.filter((topic) => topic.needs_review && !reviews.some((review) => review.topic_id === topic.id && reviewDates(review).some((key) => !review.completed_dates.includes(key))));
  const newReview = () => actions.open({ kind: "study_review", defaults: { topic_id: topics.length === 1 ? topics[0].id : undefined } });
  const newExam = () => actions.open({ kind: "exam", defaults: { subject_id: subjectId } });

  return (
    <section className="stack">
      <article className="panel stack">
        <div className="row">
          <h2>مرور فاصله‌دار</h2>
          {topics.length > 0 && (
            <Button type="button" onClick={newReview} disabled={actions.busy}><Plus size={16} />ساخت برنامهٔ مرور</Button>
          )}
        </div>
        <ArchiveTabs history={reviewHistory} onChange={setReviewHistory} label="مرورهای انجام‌شده" count={reviews.filter(complete).length} />
        {!topics.length && <p className={styles.meta}>پس از افزودن مبحث می‌توانید برای آن برنامهٔ مرور بسازید.</p>}
        {topics.length > 0 && !reviews.length && <p className={styles.meta}>هنوز برنامهٔ مروری ثبت نشده است.</p>}
        {!reviewHistory && flagged.map((topic) => (
          <div className={`row ${styles.reviewCard}`} key={topic.id}>
            <div><strong>{topic.title}</strong><p className={styles.due}>نیاز به مرور دارد</p></div>
            <Button type="button" variant="secondary" onClick={() => actions.open({ kind: "study_review", defaults: { topic_id: topic.id } })} disabled={actions.busy}>ساخت برنامهٔ مرور</Button>
          </div>
        ))}
        {reviews.filter((r) => complete(r) === reviewHistory).map((review) => {
          const topic = topics.find((item) => item.id === review.topic_id);
          const dates = reviewDates(review);
          const next = dates.find((key) => !review.completed_dates.includes(key));
          return (
            <div className={`stack ${styles.reviewCard}`} key={review.id}>
              <div className="row">
                <div>
                  <h3>{topic?.title}</h3>
                  <p className={next && next <= today ? styles.due : styles.meta}>{next ? `مرور بعدی ${format.date(next)}` : "همهٔ مرورها انجام شده‌اند."}</p>
                </div>
                <ItemActions id={review.id} label={`مرور ${topic?.title ?? "مبحث"}`} actions={actions} />
              </div>
              <ul className={styles.reviewDates}>
                {dates.map((key) => {
                  const done = review.completed_dates.includes(key);
                  const label = done ? "انجام‌شده" : key < today ? "عقب‌افتاده" : key === today ? "امروز" : "پیش رو";
                  return (
                    <li className="row" key={key}>
                      <span>{format.date(key)} <small className={!done && key <= today ? styles.due : styles.meta}>{label}</small></span>
                      <Button type="button" variant="secondary" onClick={() => toggleReview(review, key)} disabled={actions.busy} aria-pressed={done} aria-label={`${done ? "لغو ثبت" : "ثبت انجام"} مرور ${format.date(key)}`}>{done ? "لغو ثبت" : "ثبت انجام"}</Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </article>
      <article className="panel stack">
        <div className="row">
          <h2>آزمون‌ها</h2>
          <Button type="button" onClick={newExam} disabled={actions.busy}><Plus size={16} />افزودن آزمون</Button>
        </div>
        <ArchiveTabs history={examHistory} onChange={setExamHistory} label="آزمون‌های گذشته" count={exams.filter((e) => e.date < today).length} />
        {!exams.length && <p className={styles.meta}>هنوز تاریخ آزمونی ثبت نشده است.</p>}
        {exams.filter((e) => (e.date < today) === examHistory).toSorted((a, b) => a.date.localeCompare(b.date)).map((exam) => {
          const subjects = data.subjects.filter((subject) => !exam.subject_id || subject.id === exam.subject_id);
          const subjectIds = new Set(subjects.map((subject) => subject.id));
          const resources = data.resources.filter((item) => subjectIds.has(item.subject_id));
          const completed = resources.filter((resource) => resource.completed === resource.total).length;
          const targets = subjects.filter((subject) => subject.target_minutes > 0);
          const goal = percentage(
            targets.reduce((sum, subject) => sum + actualMinutes(subject), 0),
            targets.reduce((sum, subject) => sum + subject.target_minutes, 0),
          );
          const countdown = daysUntil(exam.date, today);
          const timing = countdown === 0 ? "امروز" : countdown > 0 ? `${format.number(countdown)} روز باقی مانده` : `${format.number(-countdown)} روز گذشته`;
          return (
            <div className={`stack ${styles.reviewCard}`} key={exam.id}>
              <div className="row">
                <div>
                  <h3>{exam.title}</h3>
                  <p className={styles.meta}>{format.date(exam.date)} · {timing}</p>
                </div>
                <ItemActions id={exam.id} label={exam.title} actions={actions} />
              </div>
              {exam.subject_id && <p className={styles.meta}>درس {subjects[0]?.title ?? "مرتبط"}</p>}
              <dl className={styles.metrics}>
                <div><dt>منابع کامل‌شده</dt><dd>{format.number(completed)} از {format.number(resources.length)}</dd></div>
                <div><dt>پیشرفت هدف زمانی</dt><dd>{format.percent(goal)}</dd></div>
              </dl>
              {exam.note && <p className={styles.note}>{exam.note}</p>}
            </div>
          );
        })}
      </article>
    </section>
  );
}
