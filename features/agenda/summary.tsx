import type { PlannerRecord } from "@/lib/data/types";
import { addDays, weekStart, dateKey, formatJalali, dayStart } from "@/lib/dates";
import { plannedBlocks } from "@/features/scheduling/model";
import { outcomes } from "./engine";
import { keyFor, length, groupFor, amount } from "./timeline";
import { ZONE } from "./term";
export function Summary({
  records,
  day,
  weekly,
}: {
  records: PlannerRecord[];
  day: string;
  weekly: boolean;
}) {
  const start = weekly ? weekStart(day) : day,
    end = addDays(start, weekly ? 7 : 1);
  const targets = records.find((r) => r.kind === "settings")?.data
    .weekly_targets as Record<string, number> | undefined;
  const totals = new Map<string, { plan: number; actual: number }>();
  let lost = 0,
    done = 0,
    missed = 0,
    partial = 0,
    count = 0;
  const moved: string[] = [];
  for (let d = start; d < end; d = addDays(d, 1)) {
    for (const b of plannedBlocks(records, d, ZONE)) {
      if (b.occurrenceDate !== d) continue;
      const g = groupFor(b),
        metric = totals.get(g) || { plan: 0, actual: 0 },
        o = outcomes(b.source)[keyFor(b)];
      count++;
      metric.plan += length(b);
      if (o) {
        metric.actual += o.minutes;
        lost += Math.max(0, length(b) - o.minutes);
        if (o.state === "done") done++;
        else if (o.state === "partial") partial++;
        else missed++;
        if (o.recovery || (b.taskId && o.state !== "done")) moved.push(b.title);
      }
      totals.set(g, metric);
    }
  }
  const tasks = records.filter((r) => r.kind === "task" && r.data.smart);
  const open = tasks.filter((r) => r.data.due_at && !["done", "cancelled"].includes(String(r.data.status)));
  const nearest = open.filter((r) => Date.parse(String(r.data.due_at)) > Date.now()).sort((a, b) => Date.parse(String(a.data.due_at)) - Date.parse(String(b.data.due_at)))[0];
  const cutoff = Math.min(Date.now(), +dayStart(end, ZONE));
  const lateIds = new Set(records.filter((r) => r.kind === "event" && r.data.task_id &&
    Date.parse(String(r.data.end_at)) < cutoff && !Object.values(outcomes(r)).some((o) => o.state === "done")
  ).map((r) => r.data.task_id));
  const behind = open.filter((r) => Date.parse(String(r.data.due_at)) < cutoff || lateIds.has(r.id));
  const ahead = open.filter(
    (r) =>
      r.data.due_at &&
      dateKey(new Date(String(r.data.due_at)), ZONE) >= end &&
      dateKey(new Date(String(r.data.due_at)), ZONE) < addDays(end, 7) &&
      r.data.status !== "done",
  );
  const onTime = tasks.filter(
    (r) =>
      r.data.completed_at &&
      r.data.due_at &&
      Date.parse(String(r.data.completed_at)) <=
        Date.parse(String(r.data.due_at)) &&
      dateKey(new Date(String(r.data.completed_at)), ZONE) >= start &&
      dateKey(new Date(String(r.data.completed_at)), ZONE) < end,
  );
  return (
    <section className="panel stack">
      <h2>{weekly ? "کارنامهٔ هفته" : "کارنامهٔ روز"}</h2>
      <div className="agenda-facts">
        <span>
          برنامه <b>{amount(count)}</b>
        </span>
        <span>
          انجام شد <b>{amount(done)}</b>
        </span>
        <span>
          بخشی <b>{amount(partial)}</b>
        </span>
        <span>
          انجام نشد <b>{amount(missed)}</b>
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>فعالیت</th>
              {weekly && <th>هدف (ساعت)</th>}
              <th>برنامه (دقیقه)</th>
              <th>عملکرد ثبت‌شده (دقیقه)</th>
            </tr>
          </thead>
          <tbody>
            {[
              ...new Set([
                ...totals.keys(),
                ...Object.keys(weekly ? targets || {} : {}),
              ]),
            ].map((g) => {
              const v = totals.get(g) || { plan: 0, actual: 0 };
              return (
                <tr key={g}>
                  <td>{g}</td>
                  {weekly && (
                    <td>
                      {targets?.[g] !== undefined ? amount(targets[g]) : "—"}
                    </td>
                  )}
                  <td>{amount(v.plan)}</td>
                  <td>
                    {amount(v.actual)}{" "}
                    <progress
                      max={Math.max(1, v.plan, v.actual)}
                      value={v.actual}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p>درصد تحقق فعالیت‌ها · {amount(count ? (100 * done) / count : 0)}٪</p>
      <p>
        زمان انجام‌شده{" "}
        {amount([...totals.values()].reduce((a, v) => a + v.actual, 0) / 60)}{" "}
        ساعت · زمان انجام‌نشدهٔ ثبت‌شده {amount(lost)} دقیقه · موعدهای موفق{" "}
        {amount(onTime.length)}
      </p>
      <p>کارهای بازِ عقب‌افتاده · {amount(behind.length)}</p>
      {nearest && <p>نزدیک‌ترین موعد باز · {String(nearest.data.title)}، {formatJalali(String(nearest.data.due_at))}</p>}
      {moved.length > 0 && (
        <p>نیازمند جبران · {[...new Set(moved)].join("، ")}</p>
      )}
      {weekly && ahead.length > 0 && (
        <p>
          موعدهای هفتهٔ بعد · {ahead.map((t) => String(t.data.title)).join("، ")}
        </p>
      )}
    </section>
  );
}
