"use client";
import { useEffect, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/browser";
import { DataProvider, useData } from "@/lib/data/provider";
import { todayKey, formatClock, formatJalali } from "@/lib/dates";
import { plannedBlocks } from "@/features/scheduling/model";
import { Brand } from "@/components/brand";
import { Button, Panel } from "@/components/ui";
export default function OfflinePage() {
  const [user, setUser] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const { data } = await createBrowserClient().auth.getSession();
        if (
          mounted &&
          data.session?.expires_at &&
          data.session.expires_at > Date.now() / 1000
        )
          setUser(data.session.user.id);
      } finally {
        if (mounted) setReady(true);
      }
    }
    void load().catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <main className="content stack">
      <Brand />
      <h1>دسترسی آفلاین</h1>
      {!ready ? (
        <p>در حال بررسی نشست دستگاه…</p>
      ) : user ? (
        <DataProvider userId={user}>
          <OfflineDay />
        </DataProvider>
      ) : (
        <p>
          برای دسترسی به اطلاعات شخصی، دوباره آنلاین شوید و وارد حساب خود شوید.
        </p>
      )}
      <a className="text-link" href="/dashboard">
        بازگشت به داشبورد
      </a>
    </main>
  );
}
function OfflineDay() {
  const { records, save, queueTimer, loading, error, pending } = useData();
  const [msg, setMsg] = useState("");
  const zone = String(
      records.find((r) => r.kind === "settings")?.data.timezone ||
        "Asia/Tehran",
    ),
    day = todayKey(zone),
    blocks = plannedBlocks(records, day, zone);
  const tasks = records.filter(
    (r) =>
      r.kind === "task" &&
      (r.data.scheduled_date === day || r.data.status === "inbox"),
  );
  async function run(action: () => Promise<unknown>, form?: HTMLFormElement) {
    try {
      await action();
      form?.reset();
      setMsg("تغییر روی این دستگاه ذخیره شد.");
    } catch {
      setMsg("ذخیره روی دستگاه ممکن نشد.");
    }
  }
  if (loading) return <p>در حال خواندن حافظهٔ دستگاه…</p>;
  return (
    <>
      <p className="notice">
        نسخهٔ ذخیره‌شدهٔ همین حساب · {pending.toLocaleString("fa-IR")} تغییر در صف
        ارسال
      </p>
      {error && <p role="alert">{error}</p>}
      <Panel>
        <h2>برنامهٔ {formatJalali(day)}</h2>
        {blocks.length ? (
          blocks.map((b) => (
            <p key={b.id}>
              {formatClock(b.start, zone)} · {b.title}
            </p>
          ))
        ) : (
          <p>برای امروز برنامه‌ای در حافظهٔ دستگاه ثبت نشده است.</p>
        )}
      </Panel>
      <Panel>
        <h2>کارهای امروز و صندوق ورودی</h2>
        {tasks.map((t) => (
          <label key={t.id}>
            <input
              type="checkbox"
              checked={t.data.status === "done"}
              onChange={(e) => {
                const done = e.target.checked;
                void run(() =>
                  save(
                    "task",
                    {
                      ...t.data,
                      status: done ? "done" : "todo",
                      completed_at: done ? new Date().toISOString() : null,
                    },
                    t.id,
                  ),
                );
              }}
            />
            {String(t.data.title)}
          </label>
        ))}
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const title = String(new FormData(f).get("title") || "").trim();
            if (title)
              void run(
                () =>
                  save("task", { title, status: "todo", scheduled_date: day }),
                f,
              );
          }}
        >
          <label>
            کار جدید برای امروز
            <input name="title" required maxLength={240} />
          </label>
          <Button>افزودن کار</Button>
        </form>
      </Panel>
      <Panel>
        <h2>ثبت دستی زمان امروز</h2>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget,
              v = new FormData(f);
            void run(
              () =>
                queueTimer({
                  operationId: crypto.randomUUID(),
                  action: "manual",
                  projectId: String(v.get("project")),
                  durationSeconds: Number(v.get("minutes")) * 60,
                  localDate: day,
                }),
              f,
            );
          }}
        >
          <label>
            پروژه
            <select required name="project">
              <option value="">انتخاب پروژه</option>
              {records
                .filter((r) => r.kind === "project")
                .map((r) => (
                  <option value={r.id} key={r.id}>
                    {String(r.data.title)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            مدت به دقیقه
            <input name="minutes" required type="number" min="1" max="1440" />
          </label>
          <Button>ثبت در صف</Button>
        </form>
      </Panel>
      <p role="status">{msg}</p>
    </>
  );
}
