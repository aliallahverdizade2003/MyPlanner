"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock3, ListChecks } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/browser";
import { key, url } from "@/lib/supabase/config";
import { Brand } from "./brand";
type Inputs = { email: string; password: string };
type Mode = "login" | "signup" | "forgot" | "reset";
export default function Auth({ reset = false }: { reset?: boolean }) {
  const [mode, set] = useState<Mode>(reset ? "reset" : "login");
  const [msg, message] = useState("");
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<Inputs>();
  const labels = {
    login: "ورود به حساب",
    signup: "ساخت حساب",
    forgot: "بازیابی دسترسی",
    reset: "ذخیرهٔ رمز جدید",
  };
  async function submit(v: Inputs) {
    message("");
    try {
      const auth = createBrowserClient().auth;
      const callback = window.location.origin + "/auth/callback";
      const result =
        mode === "signup"
          ? await auth.signUp({ ...v, options: { emailRedirectTo: callback } })
          : mode === "forgot"
            ? await auth.resetPasswordForEmail(v.email, {
                redirectTo: callback + "?next=/reset",
              })
            : mode === "reset"
              ? await auth.updateUser({ password: v.password })
              : await auth.signInWithPassword(v);
      if (result.error) {
        message(
          result.error.code === "invalid_credentials"
            ? "ایمیل یا رمز عبور درست نیست."
            : "درخواست انجام نشد. اطلاعات ورود و تنظیمات ایمیل را بررسی کنید.",
        );
        return;
      }
      if (
        mode === "forgot" ||
        (mode === "signup" && "session" in result.data && !result.data.session)
      ) {
        message("برای ادامه، ایمیل خود را در همین مرورگر باز کنید.");
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      message("اتصال به سرویس حساب برقرار نشد. دوباره تلاش کنید.");
    }
  }
  function change(m: Mode) {
    set(m);
    message("");
  }
  return (
    <main className="auth">
      <aside className="auth-art">
        <Brand />
        <div className="auth-center">
          <CalendarDays size={52} strokeWidth={1} />
          <h1>مدیریت شخصی من</h1>
          <p>برنامهٔ روز، پروژه‌ها و زمان شما در یک تقویم شمسی.</p>
          <div className="auth-features">
            <span>
              <ListChecks /> مدیریت کارها
            </span>
            <span>
              <Clock3 /> ثبت زمان
            </span>
          </div>
        </div>
        <div className="auth-orbit" />
      </aside>
      <section className="auth-form">
        <form className="stack" onSubmit={handleSubmit(submit)}>
          <header>
            <small>حساب MyPlanner</small>
            <h2>{labels[mode]}</h2>
          </header>
          {(!url || !key) && (
            <p className="notice">
              برای فعال‌سازی ورود، نشانی و کلید عمومی Supabase را مطابق راهنمای
              راه‌اندازی تنظیم کنید.
            </p>
          )}
          {mode !== "reset" && (
            <label>
              ایمیل
              <input
                type="email"
                dir="ltr"
                autoComplete="email"
                required
                {...register("email")}
              />
            </label>
          )}
          {mode !== "forgot" && (
            <label>
              {mode === "reset" ? "رمز جدید" : "رمز عبور"}
              <input
                dir="ltr"
                type="password"
                required
                minLength={mode === "login" ? 1 : 8}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                {...register("password")}
              />
            </label>
          )}
          <button
            className="button btn-default"
            disabled={!url || !key || isSubmitting}
          >
            {isSubmitting ? "در حال ارسال…" : labels[mode]}
            <ArrowLeft size={17} />
          </button>
          <p role="status">{msg}</p>
          <div className="row">
            {mode !== "login" && (
              <button type="button" onClick={() => change("login")}>
                بازگشت به ورود
              </button>
            )}
            {mode === "login" && (
              <>
                <button type="button" onClick={() => change("signup")}>
                  ساخت حساب جدید
                </button>
                <button type="button" onClick={() => change("forgot")}>
                  فراموشی رمز
                </button>
              </>
            )}
          </div>
        </form>
      </section>
    </main>
  );
}
