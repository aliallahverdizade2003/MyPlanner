export const DEFAULT_TIME_ZONE = "Asia/Tehran";

const DAY_MS = 86_400_000;

export const JALALI_MONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
] as const;

export const WEEKDAYS = [
  "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه",
] as const;

const persianParts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "UTC",
});

const wallFormatters = new Map<string, Intl.DateTimeFormat>();
const numericDateFormatters = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(timeZone: string) {
  let formatter = wallFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
      hourCycle: "h23", timeZone,
    });
    wallFormatters.set(timeZone, formatter);
  }
  return formatter;
}

function parts(formatter: Intl.DateTimeFormat, date: Date) {
  return Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
}

function utcDate(year: number, month: number, day: number, hours = 0, minutes = 0, seconds = 0) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hours, minutes, seconds, 0);
  return date;
}

function dateFromKey(key: string) {
  if (!isDateKey(key)) throw new RangeError("تاریخ معتبر نیست.");
  return new Date(`${key}T00:00:00.000Z`);
}

export function isDateKey(key: unknown): key is string {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key) || key.startsWith("0000")) return false;
  const date = new Date(`${key}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key;
}

export function dateKey(date: Date, timeZone = DEFAULT_TIME_ZONE): string {
  const { year, month, day } = parts(dateFormatter(timeZone), date);
  return `${year.padStart(4, "0")}-${month}-${day}`;
}

export function todayKey(timeZone = DEFAULT_TIME_ZONE): string {
  return dateKey(new Date(), timeZone);
}

export function addDays(key: string, days: number): string {
  return new Date(dateFromKey(key).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function weekday(key: string) {
  return dateFromKey(key).getUTCDay();
}

export function weekStart(key: string) {
  return addDays(key, -((weekday(key) + 1) % 7));
}

export function jalaliParts(key: string) {
  const { year, month, day } = parts(persianParts, dateFromKey(key));
  return { year: Number(year), month: Number(month), day: Number(day) };
}

export function jalaliToDateKey(year: number, month: number, day: number): string | null {
  if (
    !Number.isInteger(year) || year < 1 || year > 9377 ||
    !Number.isInteger(month) || month < 1 || month > 12 ||
    !Number.isInteger(day) || day < 1 || day > 31
  ) return null;

  // The Persian year begins around March of Gregorian year + 621.
  let lower = utcDate(year + 621, 1, 1).getTime() / DAY_MS;
  let upper = utcDate(year + 622, 4, 1).getTime() / DAY_MS;
  const target = year * 10_000 + month * 100 + day;
  while (lower <= upper) {
    const cursor = Math.floor((lower + upper) / 2);
    const date = new Date(cursor * DAY_MS);
    const result = parts(persianParts, date);
    const value = Number(result.year) * 10_000 + Number(result.month) * 100 + Number(result.day);
    if (value === target) return date.toISOString().slice(0, 10);
    if (value < target) lower = cursor + 1;
    else upper = cursor - 1;
  }
  return null;
}

export function monthStart(key: string) {
  const { day } = jalaliParts(key);
  return addDays(key, 1 - day);
}

export function shiftMonth(key: string, offset: number) {
  const { year, month } = jalaliParts(key);
  const slot = year * 12 + month - 1 + offset;
  const result = jalaliToDateKey(Math.floor(slot / 12), ((slot % 12 + 12) % 12) + 1, 1);
  if (!result) throw new RangeError("ماه خارج از بازهٔ قابل نمایش است.");
  return result;
}

export function nextMonthStart(key: string) {
  return shiftMonth(key, 1);
}

export function formatJalali(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const key = typeof value === "string" && isDateKey(value)
    ? value
    : dateKey(new Date(value), timeZone);
  const { year, month, day } = jalaliParts(key);
  return toPersianDigits(`${day} ${JALALI_MONTHS[month - 1]} ${year}`);
}

export function formatJalaliNumeric(key: string, digits: "fa" | "en" = "fa") {
  const { year, month, day } = jalaliParts(key);
  const value = `${year}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
  return digits === "fa" ? toPersianDigits(value) : value;
}

export function parseJalali(value: string) {
  const input = normalizeDigits(value.trim());
  const match = /^(\d{1,4})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})$/.exec(input);
  if (!match) return null;
  return jalaliToDateKey(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function toPersianDigits(value: string | number) {
  return String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

export function normalizeDigits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) % 16));
}

export function clockMinutes(clock: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)) throw new RangeError("ساعت معتبر نیست.");
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

export function minutesClock(value: number) {
  if (!Number.isInteger(value) || value < 0 || value > 1440) throw new RangeError("ساعت معتبر نیست.");
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function wallEpoch(date: Date, timeZone: string) {
  const value = parts(dateFormatter(timeZone), date);
  return utcDate(
    Number(value.year), Number(value.month), Number(value.day),
    Number(value.hour), Number(value.minute), Number(value.second),
  ).getTime();
}

export function wallDateTime(key: string, time: string, timeZone = DEFAULT_TIME_ZONE): Date {
  if (time === "24:00") return dayStart(addDays(key, 1), timeZone);
  const desired = dateFromKey(key).getTime() + clockMinutes(time) * 60_000;
  const samples = [desired - DAY_MS, desired, desired + DAY_MS];
  const candidates = samples.map((sample) => {
    const offset = wallEpoch(new Date(sample), timeZone) - sample;
    const instant = desired - offset;
    return { instant, difference: wallEpoch(new Date(instant), timeZone) - desired };
  });
  const exact = candidates.filter(({ difference }) => difference === 0);
  if (exact.length) return new Date(Math.min(...exact.map(({ instant }) => instant)));
  // A skipped wall time moves forward by the offset change.
  const after = candidates.filter(({ difference }) => difference > 0);
  const selected = (after.length ? after : candidates).sort((a, b) => Math.abs(a.difference) - Math.abs(b.difference))[0];
  return new Date(selected.instant);
}

export function dayStart(key: string, timeZone = DEFAULT_TIME_ZONE): Date {
  return wallDateTime(key, "00:00", timeZone);
}

export function formatClock(date: Date, timeZone = DEFAULT_TIME_ZONE, digits: "fa" | "en" = "fa") {
  const id = `${timeZone}:${digits}`;
  let formatter = numericDateFormatters.get(id);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(digits === "fa" ? "fa-IR" : "en-GB", {
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone,
    });
    numericDateFormatters.set(id, formatter);
  }
  return formatter.format(date);
}
