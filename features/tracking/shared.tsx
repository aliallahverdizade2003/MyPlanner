"use client";

import { useData } from "@/lib/data/provider";
import type { PlannerRecord } from "@/lib/data/types";
import { DEFAULT_TIME_ZONE, normalizeDigits, toPersianDigits } from "@/lib/dates";

export const priorities = { low: "کم", medium: "معمولی", high: "زیاد" };
export const taskStatuses = {
  inbox: "صندوق ورودی", todo: "برای انجام", doing: "در حال انجام", done: "انجام‌شده", cancelled: "لغوشده",
};
export const projectStatuses = { active: "فعال", paused: "متوقف", archived: "بایگانی‌شده" };
export const sourceLabels = { timer: "تایمر", manual: "دستی", pomodoro: "پومودورو" };

export function readText(record: PlannerRecord | undefined, key: string, fallback = "") {
  return typeof record?.data[key] === "string" ? record.data[key] as string : fallback;
}

export function readNumber(record: PlannerRecord | undefined, key: string) {
  return typeof record?.data[key] === "number" ? record.data[key] as number : 0;
}

export function getTitle(record: PlannerRecord | undefined, fallback = "حذف‌شده") {
  return readText(record, "title", fallback);
}

export function formText(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

export function formTags(form: FormData, key = "tags") {
  return [...new Set(formText(form, key).split(/[،,]/).map((value) => value.trim()).filter(Boolean))];
}

export function formError(cause: unknown) {
  return cause instanceof Error ? cause.message : "ذخیره انجام نشد.";
}

export function formNumber(form: FormData, key: string) {
  return Number(normalizeDigits(formText(form, key)));
}

export function useTrackingPreferences() {
  const { records } = useData();
  const settings = records.find((row) => row.kind === "settings");
  const timeZone = readText(settings, "timezone", DEFAULT_TIME_ZONE);
  const digits = readText(settings, "digits") === "en" ? "en" : "fa";
  return {
    timeZone,
    digits: digits as "fa" | "en",
    formatNumber: (value: number | string) => digits === "fa" ? toPersianDigits(value) : normalizeDigits(String(value)),
  };
}

export function RecordOptions({ options }: { options: PlannerRecord[] }) {
  return options.map((option) => <option key={option.id} value={option.id}>{getTitle(option)}</option>);
}

export function TextOptions({ options }: { options: Record<string, string> }) {
  return Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>);
}
