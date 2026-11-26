"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";
import { JalaliDateInput } from "@/features/scheduling/date-input";
import { useData } from "@/lib/data/provider";
import { addDays, DEFAULT_TIME_ZONE, formatJalali, formatJalaliNumeric, normalizeDigits, shiftMonth, todayKey } from "@/lib/dates";
import { formatDuration } from "@/lib/tracking/metrics";
import type { DayRange } from "./model";
import styles from "./insights.module.css";

export function useInsightLocale() {
  const { records } = useData();
  const settings = records.find(({ kind }) => kind === "settings")?.data;
  const timeZone = typeof settings?.timezone === "string" ? settings.timezone : DEFAULT_TIME_ZONE;
  const digits = settings?.digits === "en" ? "en" : "fa";
  const number = new Intl.NumberFormat(digits === "en" ? "en-US" : "fa-IR", { maximumFractionDigits: 1 });
  const decimal = (value: number) => number.format(value);
  const duration = (value: number) => digits === "en" ? normalizeDigits(formatDuration(value)) : formatDuration(value);
  const date = (value: string) => digits === "en" ? normalizeDigits(formatJalali(value)) : formatJalali(value);
  const shortDate = (value: string) => formatJalaliNumeric(value, digits);
  return { digits, timeZone, today: todayKey(timeZone), decimal, duration, date, shortDate } as const;
}

export function Statistic({ value, title, note }: { value: ReactNode; title: string; note?: ReactNode }) {
  return <div className={styles.stat}>
    <span>{title}</span><strong>{value}</strong>{note && <small>{note}</small>}
  </div>;
}

export function Progress({ percentage, label }: { percentage: number | null; label: string }) {
  return <progress className={styles.progress} aria-label={label} max={100}
    value={Math.max(0, Math.min(100, percentage ?? 0))} />;
}

export function FormActions({
  editing, saving, onCancel, onRemove,
}: { editing?: boolean; saving: boolean; onCancel?: () => void; onRemove?: () => void }) {
  return <div className={styles.actions}>
    <Button type="submit" disabled={saving}>{saving ? "در حال ذخیره…" : editing ? "ذخیره تغییرات" : "ذخیره"}</Button>
    {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>انصراف</Button>}
    {onRemove && <Button type="button" variant="outline" className={styles.delete}
      onClick={onRemove} disabled={saving}>حذف</Button>}
  </div>;
}

export function TimeNavigation({
  period, value, onChange, range, label = "تاریخ گزارش",
}: {
  period: "day" | "week" | "month" | "last7";
  value: string;
  onChange: (day: string) => void;
  range: DayRange;
  label?: string;
}) {
  const { today, digits, date } = useInsightLocale();
  const step = (direction: number) => {
    onChange(period === "month" ? shiftMonth(value, direction) : addDays(value, direction * (period === "day" ? 1 : 7)));
  };
  return <div className={styles.timeNavigation}>
    <div className={styles.actions}>
      <Button variant="outline" size="icon" aria-label="بازه قبل" onClick={() => step(-1)}><ChevronRight size={17} /></Button>
      <Button variant="outline" size="icon" aria-label="بازه بعد" onClick={() => step(1)}><ChevronLeft size={17} /></Button>
      <Button variant="ghost" onClick={() => onChange(today)}>امروز</Button>
    </div>
    <strong>{period === "day" ? date(range.start) : `${date(range.start)} تا ${date(addDays(range.end, -1))}`}</strong>
    <JalaliDateInput value={value} onChange={(next) => { if (next) onChange(next); }} label={label} digits={digits} />
  </div>;
}

export async function stableRecordId(scope: string, ...values: string[]) {
  const input = new TextEncoder().encode(JSON.stringify([scope, ...values]));
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", input)).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
