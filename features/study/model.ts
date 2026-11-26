import { addDays, isDateKey, normalizeDigits, parseJalali, weekStart } from "@/lib/dates";
import type { PlannerRecord } from "@/lib/data/types";

export type StudyKind = "subject" | "resource" | "chapter" | "topic" | "test" | "study_review" | "exam";

export type Subject = {
  title: string;
  description: string;
  project_id?: string;
  target_minutes: number;
  priority: keyof typeof priorities;
};

export type Resource = {
  title: string;
  subject_id: string;
  resource_type: keyof typeof resourceTypes;
  unit: keyof typeof resourceUnits;
  total: number;
  completed: number;
  note: string;
};

export type Chapter = { title: string; resource_id: string; note: string };

export type Topic = {
  title: string;
  chapter_id: string;
  subject_id: string;
  status: keyof typeof topicStatuses;
  progress: number;
  study_minutes: number;
  needs_review: boolean;
  last_activity_date?: string;
  note: string;
};

export type TestSession = {
  subject_id: string;
  topic_id?: string;
  date: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  minutes: number;
  note: string;
};

export type StudyReview = {
  topic_id: string;
  start_date: string;
  intervals: number[];
  completed_dates: string[];
};

export type Exam = { title: string; subject_id?: string; date: string; note: string };

export type Item<T> = T & { id: string };

export type StudyData = {
  subjects: Item<Subject>[];
  resources: Item<Resource>[];
  chapters: Item<Chapter>[];
  topics: Item<Topic>[];
  tests: Item<TestSession>[];
  reviews: Item<StudyReview>[];
  exams: Item<Exam>[];
  projects: Array<{ id: string; title: string }>;
};

export const studyLabels: Record<StudyKind, string> = {
  subject: "درس",
  resource: "منبع",
  chapter: "فصل",
  topic: "مبحث",
  test: "جلسهٔ تست",
  study_review: "برنامهٔ مرور",
  exam: "آزمون",
};

export const priorities = { low: "کم", medium: "متوسط", high: "زیاد" };
export const resourceTypes = {
  book: "کتاب",
  video: "ویدئو",
  notes: "جزوه",
  course: "دورهٔ آموزشی",
  tests: "مجموعهٔ تست",
  other: "سفارشی",
};
export const resourceUnits = { chapters: "فصل", pages: "صفحه" };
export const topicStatuses = { todo: "انجام‌نشده", doing: "در حال مطالعه", done: "تمام‌شده" };

function collect<T>(records: PlannerRecord[], kind: StudyKind): Item<T>[] {
  return records.flatMap((record) => record.kind === kind ? [{ ...(record.data as T), id: record.id }] : []);
}

export function readStudy(records: PlannerRecord[]): StudyData {
  return {
    subjects: collect<Subject>(records, "subject"),
    resources: collect<Resource>(records, "resource"),
    chapters: collect<Chapter>(records, "chapter"),
    topics: collect<Topic>(records, "topic"),
    tests: collect<TestSession>(records, "test"),
    reviews: collect<StudyReview>(records, "study_review"),
    exams: collect<Exam>(records, "exam"),
    projects: records.flatMap((record) => record.kind === "project" && typeof record.data.title === "string"
      ? [{ id: record.id, title: record.data.title }]
      : []),
  };
}

function text(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

function requiredText(form: FormData, key: string, label: string) {
  const value = text(form, key);
  if (!value) throw new Error(`${label} را وارد کنید.`);
  return value;
}

function integer(form: FormData, key: string, label: string, minimum: number, maximum: number) {
  const value = normalizeDigits(text(form, key));
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < minimum || number > maximum) {
    throw new Error(`${label} باید یک عدد صحیح در بازهٔ ${minimum.toLocaleString("fa-IR")} تا ${maximum.toLocaleString("fa-IR")} باشد.`);
  }
  return number;
}

function date(form: FormData, key: string, label: string) {
  const value = text(form, key);
  const dateKey = isDateKey(value) ? value : parseJalali(value);
  if (!dateKey) throw new Error(`${label} را به صورت تاریخ شمسی معتبر وارد کنید.`);
  return dateKey;
}

function link<T extends { id: string }>(entries: T[], key: string, label: string) {
  const item = entries.find((entry) => entry.id === key);
  if (!item) throw new Error(`${label} را انتخاب کنید.`);
  return item;
}

function option(form: FormData, key: string, options: Record<string, string>) {
  const value = text(form, key);
  if (!Object.hasOwn(options, value)) throw new Error("یکی از گزینه‌های معتبر را انتخاب کنید.");
  return value;
}

export function parseStudyForm(kind: StudyKind, form: FormData, data: StudyData, previous?: PlannerRecord) {
  const note = text(form, "note");
  switch (kind) {
    case "subject": {
      const project = text(form, "project_id");
      return {
        title: requiredText(form, "title", "نام درس"),
        description: text(form, "description"),
        ...(project && { project_id: link(data.projects, project, "پروژه").id }),
        target_minutes: integer(form, "target_minutes", "هدف زمانی", 0, 1_000_000),
        priority: option(form, "priority", priorities),
      };
    }
    case "resource": {
      const total = integer(form, "total", "تعداد کل", 1, 1_000_000);
      return {
        title: requiredText(form, "title", "عنوان منبع"),
        subject_id: link(data.subjects, text(form, "subject_id"), "درس").id,
        resource_type: option(form, "resource_type", resourceTypes),
        unit: option(form, "unit", resourceUnits),
        total,
        completed: integer(form, "completed", "تعداد تکمیل‌شده", 0, total),
        note,
      };
    }
    case "chapter":
      return {
        title: requiredText(form, "title", "عنوان فصل"),
        resource_id: link(data.resources, text(form, "resource_id"), "منبع").id,
        note,
      };
    case "topic": {
      const chapter = link(data.chapters, text(form, "chapter_id"), "فصل");
      const resource = link(data.resources, chapter.resource_id, "منبع");
      const status = option(form, "status", topicStatuses);
      const progress = integer(form, "progress", "درصد پیشرفت", 0, 100);
      if (status === "done" && progress !== 100) throw new Error("درصد پیشرفت مبحث تمام‌شده باید ۱۰۰ باشد.");
      return {
        title: requiredText(form, "title", "عنوان مبحث"),
        chapter_id: chapter.id,
        subject_id: resource.subject_id,
        status,
        progress,
        study_minutes: integer(form, "study_minutes", "زمان مطالعه", 0, 1_000_000),
        needs_review: form.has("needs_review"),
        ...(text(form, "last_activity_date") && { last_activity_date: date(form, "last_activity_date", "تاریخ آخرین فعالیت") }),
        note,
      };
    }
    case "test": {
      const subject = link(data.subjects, text(form, "subject_id"), "درس");
      const topicId = text(form, "topic_id");
      const topic = topicId ? link(data.topics.filter((item) => item.subject_id === subject.id), topicId, "مبحث") : undefined;
      const total = integer(form, "total", "تعداد کل تست", 1, 1_000_000);
      const correct = integer(form, "correct", "تعداد درست", 0, total);
      const incorrect = integer(form, "incorrect", "تعداد غلط", 0, total);
      const unanswered = integer(form, "unanswered", "تعداد نزده", 0, total);
      if (correct + incorrect + unanswered !== total) {
        throw new Error("جمع تعداد درست، غلط و نزده باید با تعداد کل تست برابر باشد.");
      }
      return {
        subject_id: subject.id,
        ...(topic && { topic_id: topic.id }),
        date: date(form, "date", "تاریخ تست"),
        total,
        correct,
        incorrect,
        unanswered,
        minutes: integer(form, "minutes", "زمان صرف‌شده", 0, 1_000_000),
        note,
      };
    }
    case "study_review": {
      const start = date(form, "start_date", "تاریخ شروع");
      const intervals = parseIntervals(text(form, "intervals"));
      const validDates = new Set(intervals.map((interval) => addDays(start, interval)));
      const completed = (previous?.data.completed_dates ?? []) as string[];
      return {
        topic_id: link(data.topics, text(form, "topic_id"), "مبحث").id,
        start_date: start,
        intervals,
        completed_dates: completed.filter((key) => validDates.has(key)),
      };
    }
    case "exam": {
      const subjectId = text(form, "subject_id");
      return {
        title: requiredText(form, "title", "عنوان آزمون"),
        ...(subjectId && { subject_id: link(data.subjects, subjectId, "درس").id }),
        date: date(form, "date", "تاریخ آزمون"),
        note,
      };
    }
  }
}

export function parseIntervals(value: string) {
  const sections = normalizeDigits(value).split(/[\s،,]+/).filter(Boolean);
  const intervals = sections.map(Number);
  if (!sections.length || sections.length > 30 || sections.some((part) => !/^\d+$/.test(part)) ||
      intervals.some((days) => days < 1 || days > 3650)) {
    throw new Error("۱ تا ۳۰ فاصلهٔ صحیح بین ۱ تا ۳۶۵۰ روز وارد کنید و آن‌ها را با ویرگول جدا کنید.");
  }
  return [...new Set(intervals)].sort((a, b) => a - b);
}

export function percentage(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round(numerator * 1000 / denominator) / 10 : null;
}

export function testSummary(tests: TestSession[]) {
  const sums = tests.reduce((acc, test) => ({
    total: acc.total + test.total,
    correct: acc.correct + test.correct,
    incorrect: acc.incorrect + test.incorrect,
    unanswered: acc.unanswered + test.unanswered,
    minutes: acc.minutes + test.minutes,
  }), { total: 0, correct: 0, incorrect: 0, unanswered: 0, minutes: 0 });
  return {
    ...sums,
    accuracy: percentage(sums.correct, sums.correct + sums.incorrect),
    answerRate: percentage(sums.correct + sums.incorrect, sums.total),
  };
}

export function testTrend(tests: TestSession[], day: string) {
  const firstDay = weekStart(day);
  return Array.from({ length: 7 }, (_, offset) => {
    const key = addDays(firstDay, offset);
    return { key, ...testSummary(tests.filter((test) => test.date === key)) };
  });
}

export function subjectProgress(data: StudyData, subject: string) {
  const resources = data.resources.filter((item) => item.subject_id === subject);
  const topics = data.topics.filter((item) => item.subject_id === subject);
  const progressRatios = resources.map((item) => percentage(item.completed, item.total) ?? 0);
  return {
    resources,
    topics,
    average: percentage(progressRatios.reduce((sum, value) => sum + value, 0), progressRatios.length * 100),
    minutes: topics.reduce((sum, item) => sum + item.study_minutes, 0),
  };
}

export function reviewDates(review: StudyReview) {
  return review.intervals.map((interval) => addDays(review.start_date, interval));
}

export function daysUntil(date: string, today: string) {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}
