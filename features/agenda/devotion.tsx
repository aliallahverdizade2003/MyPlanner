"use client";
import { useState } from "react";
import { MoonStar, Minus, Plus } from "lucide-react";
import { useData } from "@/lib/data/provider";
import type { SaveRecord } from "@/lib/data/types";
const daily = ["نماز غفیله", "دعای عهد", "دعای عاشورا"];
const prayers = ["صبح", "ظهر", "عصر", "مغرب", "عشا"];
export function Devotion({ day }: { day: string }) {
  const d = useData(),
    [err, E] = useState("");
  const prefs = d.records.find((r) => r.kind === "settings")?.data || {};
  const counts = (prefs.qada || {}) as Record<string, number>;
  async function change(fn: () => Promise<unknown>) {
    try {
      E("");
      await fn();
    } catch (e) {
      E((e as Error).message);
    }
  }
  return (
    <section className="panel devotion">
      <h2>
        <MoonStar /> عبادت و پیگیری روزانه
      </h2>
      <div className="agenda-checks">
        {daily.map((title) => {
          const habit = d.records.find(
            (r) => r.kind === "habit" && r.data.title === title,
          );
          const log =
            habit &&
            d.records.find(
              (r) =>
                r.kind === "habit_log" &&
                r.data.habit_id === habit.id &&
                r.data.date === day,
            );
          return (
            <label key={title}>
              <input
                type="checkbox"
                disabled={d.loading || !!d.pending}
                checked={log?.data.status === "done"}
                onChange={(e) => {
                  const checked = e.target.checked;
                  void change(async () => {
                    const id = habit?.id || crypto.randomUUID(),
                      batch: SaveRecord[] = [];
                    if (!habit)
                      batch.push({
                        kind: "habit",
                        id,
                        data: {
                          title,
                          weekdays: [0, 1, 2, 3, 4, 5, 6],
                          target_count: 1,
                          duration_minutes: 0,
                          start_date: day,
                          status: "active",
                        },
                      });
                    batch.push({
                      kind: "habit_log",
                      id: log?.id,
                      data: {
                        habit_id: id,
                        date: day,
                        status: checked ? "done" : "missed",
                        count: checked ? 1 : 0,
                      },
                    });
                    await d.saveMany(batch);
                  });
                }}
              />
              {title}
            </label>
          );
        })}
      </div>
      <details>
        <summary>
          نماز قضا ·{" "}
          {Object.values(counts)
            .reduce((a, b) => a + b, 0)
            .toLocaleString("fa-IR")}{" "}
          باقی‌مانده
        </summary>
        {prayers.map((p) => (
          <div className="qada" key={p}>
            <b>{p}</b>
            <button
              aria-label={"کم کردن نماز " + p}
              disabled={d.loading || !!d.pending || !counts[p]}
              onClick={() =>
                change(() =>
                  d.save(
                    "settings",
                    { ...prefs, qada: { ...counts, [p]: counts[p] - 1 } },
                    d.userId,
                  ),
                )
              }
            >
              <Minus size={15} />
            </button>
            <output>{(counts[p] || 0).toLocaleString("fa-IR")}</output>
            <button
              aria-label={"افزودن نماز " + p}
              disabled={d.loading || !!d.pending}
              onClick={() =>
                change(() =>
                  d.save(
                    "settings",
                    {
                      ...prefs,
                      qada: { ...counts, [p]: (counts[p] || 0) + 1 },
                    },
                    d.userId,
                  ),
                )
              }
            >
              <Plus size={15} />
            </button>
          </div>
        ))}
      </details>
      {err && <p role="alert">{err}</p>}
    </section>
  );
}
