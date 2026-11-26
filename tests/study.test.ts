import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { parseIntervals, parseStudyForm, readStudy, testSummary, testTrend } from "@/features/study/model";

const subject = {
  id: "24d7bbf8-a61f-4965-9136-3bf645560169",
  kind: "subject" as const,
  data: { title: "درس آزمون", description: "", priority: "medium", target_minutes: 0 },
  created_at: "2025-03-23T00:00:00.000Z",
  updated_at: "2025-03-23T00:00:00.000Z",
};

function testForm() {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    subject_id: subject.id,
    date: "۱۴۰۴/۰۱/۰۳",
    total: "۴۰",
    correct: "۲۱",
    incorrect: "۹",
    unanswered: "۱۰",
    minutes: "۶۰",
  })) form.set(key, value);
  return form;
}

describe("study test sessions", () => {
  it("checks the response sum for Persian numeric input", () => {
    const form = testForm();
    const data = readStudy([subject]);
    expect(parseStudyForm("test", form, data)).toMatchObject({ total: 40, correct: 21, date: "2025-03-23" });
    form.set("unanswered", "۱۱");
    expect(() => parseStudyForm("test", form, data)).toThrow("جمع تعداد");
  });

  it("calculates accuracy and response rate for a Saturday-based week", () => {
    const base = { subject_id: subject.id, total: 40, correct: 21, incorrect: 9, unanswered: 10, minutes: 60, note: "" };
    expect(testSummary([{ ...base, date: "2025-03-23" }])).toMatchObject({ accuracy: 70, answerRate: 75 });
    expect(testSummary([])).toMatchObject({ total: 0, accuracy: null, answerRate: null });
    const saturday = "2025-03-22";
    const trend = testTrend([
      { ...base, date: addDays(saturday, -1) },
      { ...base, date: addDays(saturday, 1) },
      { ...base, date: addDays(saturday, 7) },
    ], addDays(saturday, 4));
    expect(trend.map(({ total }) => total)).toEqual([0, 40, 0, 0, 0, 0, 0]);
  });
});

describe("spaced reviews", () => {
  it("deduplicates and sorts valid intervals", () => {
    expect(parseIntervals("۱۴، ۳، ۱، ۷، ۷")).toEqual([1, 3, 7, 14]);
    expect(() => parseIntervals("۰، ۲")).toThrow("فاصله");
  });
});
