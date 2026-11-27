import {
  WEEKDAYS,
  addDays,
  weekday,
  wallDateTime,
  normalizeDigits,
  isDateKey,
} from "@/lib/dates";
import type { SaveRecord } from "@/lib/data/types";
export const ZONE = "Asia/Tehran";
export function category(title: string) {
  if (/کنکور/.test(title)) return "مطالعه کنکور";
  if (/Voice Command/i.test(title)) return "Voice Command";
  if (/رفتن|برگشت|رفت‌وآمد/.test(title)) return "رفت‌وآمد";
  if (/آماده|استراحت|خواب|شام|صبحانه/.test(title)) return "استراحت";
  if (/استخر|پیاده/.test(title))
    return title.includes("استخر") ? "استخر" : "پیاده‌روی";
  if (/تکالیف|تمرین/.test(title)) return "تکالیف و پروژه‌های دانشگاه";
  if (/جبران/.test(title)) return "جبران کارهای عقب‌مانده";
  if (/کلاس|دانشگاه/.test(title)) return "دانشگاه";
  return title === "کار" ? "کار حضوری" : "شخصی";
}
export function parseTerm(input: string, first: string, last: string) {
  if (!isDateKey(first) || !isDateKey(last) || last < first)
    throw Error("بازهٔ ترم معتبر نیست.");
  const rows: SaveRecord[] = [];
  const targets: Record<string, number> = {};
  let day = -1,
    inTargets = false,
    previousEnd = "";
  const seen = new Set<number>();
  for (const line of normalizeDigits(input).split(/\r?\n/)) {
    const heading = line.match(/^##\s+([^|]+)\s*\|/);
    if (heading) {
      day = WEEKDAYS.indexOf(heading[1].trim() as (typeof WEEKDAYS)[number]);
      previousEnd = "";
      continue;
    }
    if (/^#\s/.test(line)) {
      day = -1;
      inTargets = line.includes("ساعات هفتگی هدف");
    }
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length !== 2) continue;
    const [clock, title] = cells;
    if (inTargets) {
      const hours = title.match(/([\d.]+)\s*ساعت/);
      if (hours)
        targets[/Voice Command/i.test(clock) ? "Voice Command" : clock] =
          Number(hours[1]) +
          Number(title.match(/(\d+)\s*دقیقه/)?.[1] || 0) / 60;
      continue;
    }
    if (day < 0) continue;
    const times: string[] = clock.match(/\d{2}:\d{2}/g) || [];
    if (clock.includes("بعد از رسیدن") && previousEnd)
      times.push(previousEnd, "23:00");
    if (!times.length) continue;
    seen.add(day);
    let date = first;
    while (weekday(date) !== day) date = addDays(date, 1);
    if (date > last) continue;
    const start = wallDateTime(date, times[0], ZONE),
      end = times[1]
        ? wallDateTime(date, times[1], ZONE)
        : new Date(+start + 1000);
    previousEnd = times[1] || times[0];
    const reserve = /تکالیف|تمرین‌ها|زمان شناور|جبران/.test(title);
    const group =
      title === "ناهار" && [0, 2, 3].includes(day)
        ? "کار حضوری"
        : category(title);
    rows.push({
      kind: "event",
      data: {
        title,
        term: true,
        reserve,
        milestone: times.length === 1,
        agenda_category: group,
        start_at: start.toISOString(),
        end_at: end.toISOString(),
        time_zone: ZONE,
        is_fixed: true,
        is_locked: true,
        event_type: reserve
          ? "flexible"
          : group === "مطالعه کنکور"
            ? "study"
            : "fixed",
        recurrence: { frequency: "weekly", weekdays: [day], until: last },
      },
    });
  }
  if (seen.size !== 7 || rows.length === 0)
    throw Error(
      "جدول هفت روز پیدا نشد. فایل متنی مشخصات برنامه را انتخاب کنید.",
    );
  return { rows, targets };
}
