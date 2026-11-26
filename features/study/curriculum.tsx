import { Button } from "@/components/ui";
import { BookOpen, Pencil, Plus, Trash2 } from "lucide-react";
import type { EditorState } from "./editor";
import {
  percentage, priorities, resourceTypes, resourceUnits, subjectProgress, testSummary, topicStatuses,
  type Item, type StudyData, type Subject,
} from "./model";
import styles from "./study.module.css";

export type StudyFormat = {
  number: (value: number) => string;
  date: (key: string) => string;
  percent: (value: number | null) => string;
  hours: (minutes: number) => string;
};

export type StudyActions = {
  open: (editor: EditorState) => void;
  edit: (id: string) => void;
  remove: (id: string) => void;
  busy: boolean;
};

export function ItemActions({ id, label, actions }: { id: string; label: string; actions: StudyActions }) {
  return (
    <div className={styles.itemActions}>
      <Button type="button" variant="secondary" aria-label={`ویرایش ${label}`} title="ویرایش" onClick={() => actions.edit(id)} disabled={actions.busy}><Pencil size={16} /></Button>
      <Button type="button" variant="secondary" aria-label={`حذف ${label}`} title="حذف" onClick={() => actions.remove(id)} disabled={actions.busy}><Trash2 size={16} /></Button>
    </div>
  );
}

export function EmptyStudy({ title, description, action, onAction }: {
  title: string;
  description?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className={`panel ${styles.empty}`}>
      <BookOpen strokeWidth={1.4} size={28} aria-hidden />
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action && <Button type="button" onClick={onAction}>{action}</Button>}
    </div>
  );
}

function Progress({ label, value, format }: { label: string; value: number | null; format: StudyFormat }) {
  return (
    <div className={styles.progress}>
      <span className="row"><span>{label}</span><bdi>{format.percent(value)}</bdi></span>
      {value !== null && <progress value={Math.min(value, 100)} max={100} aria-label={label} />}
    </div>
  );
}

export function SubjectsPanel({ data, subjects, format, actualMinutes, actions }: {
  data: StudyData;
  subjects: Item<Subject>[];
  format: StudyFormat;
  actualMinutes: (subject: Item<Subject>) => number;
  actions: StudyActions;
}) {
  if (!subjects.length) return <EmptyStudy title="هنوز درسی ایجاد نکرده‌اید." action="افزودن درس" onAction={() => actions.open({ kind: "subject" })} />;

  return (
    <section className="stack">
      <div className="row">
        <h2>درس‌ها</h2>
        <Button type="button" onClick={() => actions.open({ kind: "subject" })} disabled={actions.busy}><Plus size={16} />افزودن درس</Button>
      </div>
      <div className={styles.cards}>
        {subjects.map((subject) => {
          const { resources, topics, average } = subjectProgress(data, subject.id);
          const tests = testSummary(data.tests.filter((test) => test.subject_id === subject.id));
          const tracked = actualMinutes(subject);
          const project = data.projects.find((item) => item.id === subject.project_id);
          return (
            <article className="panel stack" key={subject.id}>
              <div className="row">
                <h3>{subject.title}</h3>
                <ItemActions id={subject.id} label={subject.title} actions={actions} />
              </div>
              {subject.description && <p className={styles.note}>{subject.description}</p>}
              <p className={styles.meta}>اولویت {priorities[subject.priority]}{project && ` · ${project.title}`}</p>
              <dl className={styles.metrics}>
                <div><dt>مطالعهٔ ثبت‌شده</dt><dd>{format.hours(tracked)}</dd></div>
                <div><dt>هدف زمانی</dt><dd>{subject.target_minutes ? format.hours(subject.target_minutes) : "تعیین نشده"}</dd></div>
                <div><dt>تعداد منابع</dt><dd>{format.number(resources.length)}</dd></div>
                <div><dt>تعداد مباحث</dt><dd>{format.number(topics.length)}</dd></div>
                <div><dt>تعداد تست</dt><dd>{format.number(tests.total)}</dd></div>
                <div><dt>درصد صحیح</dt><dd>{format.percent(tests.accuracy)}</dd></div>
              </dl>
              <Progress label="میانگین پیشرفت منابع" value={average} format={format} />
              <Progress label="پیشرفت هدف زمانی" value={percentage(tracked, subject.target_minutes)} format={format} />
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function ResourcesPanel({ data, subjectId, format, actions }: {
  data: StudyData;
  subjectId: string;
  format: StudyFormat;
  actions: StudyActions;
}) {
  const resources = data.resources.filter((resource) => !subjectId || resource.subject_id === subjectId);

  if (!data.subjects.length) return <EmptyStudy title="برای افزودن منبع، یک درس بسازید." action="افزودن درس" onAction={() => actions.open({ kind: "subject" })} />;
  if (!resources.length) return <EmptyStudy title="هنوز منبعی برای این درس‌ها ثبت نشده است." action="افزودن منبع" onAction={() => actions.open({ kind: "resource", defaults: { subject_id: subjectId } })} />;

  return (
    <section className="stack">
      <div className="row">
        <h2>منابع و مباحث</h2>
        <Button type="button" onClick={() => actions.open({ kind: "resource", defaults: { subject_id: subjectId } })} disabled={actions.busy}><Plus size={16} />افزودن منبع</Button>
      </div>
      {resources.map((resource) => {
        const chapters = data.chapters.filter((chapter) => chapter.resource_id === resource.id);
        return (
          <article className="panel stack" key={resource.id}>
            <div className="row">
              <div>
                <h3>{resource.title}</h3>
                <p className={styles.meta}>
                  {data.subjects.find((subject) => subject.id === resource.subject_id)?.title} · {resourceTypes[resource.resource_type]} · {format.number(resource.completed)} از {format.number(resource.total)} {resourceUnits[resource.unit]}
                </p>
              </div>
              <ItemActions id={resource.id} label={resource.title} actions={actions} />
            </div>
            {resource.note && <p className={styles.note}>{resource.note}</p>}
            <Progress label="پیشرفت منبع" value={percentage(resource.completed, resource.total)} format={format} />
            {chapters.length === 0 && <p className={styles.meta}>هنوز فصلی ثبت نشده است.</p>}
            {chapters.map((chapter) => {
              const topics = data.topics.filter((topic) => topic.chapter_id === chapter.id);
              return (
                <div className={`stack ${styles.chapter}`} key={chapter.id}>
                  <div className="row">
                    <h4>{chapter.title}</h4>
                    <ItemActions id={chapter.id} label={chapter.title} actions={actions} />
                  </div>
                  {chapter.note && <p className={styles.note}>{chapter.note}</p>}
                  {topics.length === 0 && <p className={styles.meta}>هنوز مبحثی ثبت نشده است.</p>}
                  {topics.map((topic) => {
                    const tests = testSummary(data.tests.filter((test) => test.topic_id === topic.id));
                    return (
                      <div className={styles.topic} key={topic.id}>
                        <div className="row">
                          <strong>{topic.title}</strong>
                          <ItemActions id={topic.id} label={topic.title} actions={actions} />
                        </div>
                        <p className={styles.meta}>
                          {topicStatuses[topic.status]} · {format.percent(topic.progress)} · {format.hours(topic.study_minutes)} · {format.number(tests.total)} تست
                        </p>
                        {topic.last_activity_date && <p className={styles.meta}>آخرین فعالیت در {format.date(topic.last_activity_date)}</p>}
                        {topic.needs_review && <p className={styles.due}>نیاز به مرور دارد</p>}
                        {topic.note && <p className={styles.note}>{topic.note}</p>}
                      </div>
                    );
                  })}
                  <div className="row">
                    <Button variant="secondary" type="button" onClick={() => actions.open({ kind: "topic", defaults: { chapter_id: chapter.id } })} disabled={actions.busy}><Plus size={16} />افزودن مبحث</Button>
                  </div>
                </div>
              );
            })}
            <div className="row">
              <Button variant="secondary" type="button" onClick={() => actions.open({ kind: "chapter", defaults: { resource_id: resource.id } })} disabled={actions.busy}><Plus size={16} />افزودن فصل</Button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
