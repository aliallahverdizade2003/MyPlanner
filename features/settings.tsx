"use client";
import { useState } from "react";
import { useData } from "@/lib/data/provider";
import { createBrowserClient } from "@/lib/supabase/browser";
import { cards } from "@/lib/navigation";
import { Panel, PageHeader, Button } from "@/components/ui";
import { TransferPanel } from "./transfer";
export function SettingsPage() {
  const d = useData(),
    s = d.records.find((r) => r.kind === "settings")?.data || {};
  const [message, set] = useState("");
  const hidden = Array.isArray(s.dashboard_hidden) ? s.dashboard_hidden : [];
  async function save(values: Record<string, unknown>) {
    try {
      await d.save("settings", { ...s, ...values }, d.userId);
      set("تنظیمات ذخیره شد.");
    } catch {
      set("مقدار واردشده معتبر نیست یا ذخیره‌سازی ممکن نشد.");
    }
  }
  async function logout() {
    if (
      d.pending &&
      !window.confirm(
        "تغییراتی در صف ارسال دارید. برای ارسال آن‌ها باید دوباره با همین حساب وارد شوید. خارج می‌شوید؟",
      )
    )
      return;
    const { error } = await createBrowserClient().auth.signOut({
      scope: "local",
    });
    if (error) {
      set("خروج انجام نشد. اتصال را بررسی کنید.");
      return;
    }
    window.location.replace("/login");
  }
  return (
    <>
      <PageHeader
        title="تنظیمات"
        description="نمایش، همگام‌سازی و مدیریت داده‌های حساب"
      />
      <div className="stack">
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        <Panel>
          <h2>ظاهر و حساب</h2>
          {!d.loading && (
            <form
              className="form-grid"
              key={[s.display_name, s.theme, s.digits, s.timezone].join("|")}
              onSubmit={(e) => {
                e.preventDefault();
                void save(Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              <label>
                نام نمایشی
                <input
                  maxLength={100}
                  name="display_name"
                  defaultValue={String(s.display_name || "")}
                />
              </label>
              <label>
                منطقهٔ زمانی
                <input
                  dir="ltr"
                  name="timezone"
                  required
                  defaultValue={String(s.timezone || "Asia/Tehran")}
                  list="zones"
                />
                <datalist id="zones">
                  {Intl.supportedValuesOf("timeZone").map((z) => (
                    <option key={z} value={z} />
                  ))}
                </datalist>
              </label>
              <label>
                پوسته
                <select name="theme" defaultValue={String(s.theme || "system")}>
                  <option value="system">مطابق دستگاه</option>
                  <option value="light">روشن</option>
                  <option value="dark">تیره</option>
                </select>
              </label>
              <label>
                ارقام نمایش
                <select name="digits" defaultValue={String(s.digits || "fa")}>
                  <option value="fa">فارسی</option>
                  <option value="en">لاتین</option>
                </select>
              </label>
              <Button>ذخیرهٔ تنظیمات</Button>
            </form>
          )}
        </Panel>
        <Panel>
          <h2>کارت‌های داشبورد</h2>
          <div className="actions">
            {Object.entries(cards).map(([id, label]) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(id)}
                  onChange={(e) =>
                    void save({
                      dashboard_hidden: e.target.checked
                        ? hidden.filter((k) => k !== id)
                        : [...hidden, id],
                    })
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </Panel>
        <Panel>
          <h2>یادآوری‌ها</h2>
          <div className="stack">
            <label>
              <input
                type="checkbox"
                checked={!!s.reminders_enabled}
                onChange={(e) =>
                  void save({ reminders_enabled: e.target.checked })
                }
              />
              یادآوری هنگام باز بودن برنامه
            </label>
            <label>
              فاصلهٔ یادآوری
              <select
                value={Number(s.reminder_lead_minutes ?? 10)}
                onChange={(e) =>
                  void save({ reminder_lead_minutes: Number(e.target.value) })
                }
              >
                {[0, 5, 10, 15, 30, 60].map((n) => (
                  <option key={n} value={n}>
                    {n.toLocaleString("fa-IR")} دقیقه پیش از موعد
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!s.browser_reminders}
                onChange={async (e) => {
                  if (!e.target.checked) {
                    await save({ browser_reminders: false });
                    return;
                  }
                  try {
                    if (
                      "Notification" in window &&
                      (await Notification.requestPermission()) === "granted"
                    ) {
                      await save({
                        browser_reminders: true,
                        reminders_enabled: true,
                      });
                      return;
                    }
                  } catch {}
                  set("مرورگر یا تنظیمات دستگاه اجازهٔ اعلان نداده است.");
                }}
              />
              نمایش اعلان دستگاه با اجازهٔ مرورگر
            </label>
          </div>
        </Panel>
        <Panel>
          <h2>همگام‌سازی</h2>
          <p>
            {d.online ? "متصل" : "آفلاین"} · {d.pending.toLocaleString("fa-IR")}{" "}
            عملیات در صف
          </p>
          <Button
            variant="outline"
            onClick={() =>
              void d.refresh().catch(() => set("دریافت اطلاعات انجام نشد."))
            }
          >
            دریافت آخرین تغییرات
          </Button>
          {d.conflicts.map((c) => (
            <div className="notice" key={c.operationId}>
              <p>{c.reason}</p>
              <details>
                <summary>مشاهدهٔ تغییر ذخیره‌شدهٔ دستگاه</summary>
                <pre dir="ltr">{JSON.stringify(c.operation, null, 2)}</pre>
              </details>
              <div className="actions">
                <button onClick={() => void d.retryConflict(c.operationId)}>
                  ارسال مجدد تغییر من
                </button>
                <button onClick={() => void d.discardConflict(c.operationId)}>
                  پذیرش نسخهٔ سرور
                </button>
              </div>
            </div>
          ))}
        </Panel>
        <TransferPanel />
        <Panel>
          <h2>حساب کاربری</h2>
          <button onClick={logout}>خروج از این دستگاه</button>
        </Panel>
      </div>
    </>
  );
}
