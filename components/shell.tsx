"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Menu,
  X,
  CheckCheck,
  CloudOff,
  ArrowLeft,
  PanelRight,
  CalendarDays,
  ListChecks,
  PanelsTopLeft,
  Timer,
} from "lucide-react";
import { Brand } from "./brand";
import { navigation } from "@/lib/navigation";
import { useData } from "@/lib/data/provider";
import { formatJalali } from "@/lib/dates";
import { Reminders } from "./reminders";
export default function Shell({
  email,
  children,
}: {
  email: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const data = useData();
  const [drawer, open] = useState(false);
  const prefs = data.records.find((r) => r.kind === "settings")?.data;
  const title = navigation
    .flatMap((g) => [...g.items])
    .find((i) => "/" + i[0] === path)?.[1];
  const name = String(prefs?.display_name || email.split("@")[0] || "حساب من");
  const tz = String(prefs?.timezone || "Asia/Tehran");
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    function update() {
      document.documentElement.dataset.theme =
        prefs?.theme === "dark" ||
        ((!prefs?.theme || prefs.theme === "system") && mq.matches)
          ? "dark"
          : "light";
    }
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [prefs?.theme]);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  const side = (
    <>
      <Brand />
      <nav className="sidelinks" aria-label="منوی اصلی">
        {navigation.map((g) => (
          <div key={g.group}>
            <h2>{g.group}</h2>
            {g.items.map(([href, label, Icon]) => (
              <Link
                key={href}
                href={"/" + href}
                aria-current={path === "/" + href ? "page" : undefined}
                onClick={() => open(false)}
              >
                <Icon size={17} />
                {label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <Link className="account" href="/settings" onClick={() => open(false)}>
        <span>{name.slice(0, 1)}</span>
        <div>
          <b>{name}</b>
          <small>حساب شخصی</small>
        </div>
        <ArrowLeft size={15} />
      </Link>
    </>
  );
  return (
    <div className="app-shell">
      <a className="skip" href="#content">
        رفتن به محتوا
      </a>
      <aside className="sidebar">{side}</aside>
      <div className="main-area">
        <header className="topline">
          <span>
            <PanelRight size={17} /> فضای شخصی <i>/</i> {title}
          </span>
          <span className="sync">
            {data.online ? <CheckCheck size={16} /> : <CloudOff size={16} />}{" "}
            {data.pending
              ? "در صف ارسال · " + data.pending
              : data.online
                ? "روی لپ‌تاپ"
                : "آفلاین"}
          </span>
        </header>
        <main id="content" className="content">
          {data.error && (
            <p className="notice" role="status">
              {data.error}
            </p>
          )}
          {data.conflicts.length > 0 && path !== "/settings" && (
            <Link className="notice" href="/settings">
              تغییرات نیازمند بررسی در تنظیمات
            </Link>
          )}
          <Reminders />
          {children}
        </main>
        <footer className="foot">
          <span dir="ltr">MyPlanner</span>
          <span suppressHydrationWarning>{formatJalali(new Date(), tz)}</span>
        </footer>
      </div>
      <nav className="bottom" aria-label="دسترسی سریع">
        {(
          [
            ["dashboard", "نمای کلی", PanelsTopLeft],
            ["today", "امروز", CalendarDays],
            ["tasks", "کارها", ListChecks],
            ["timers", "زمان", Timer],
          ] as const
        ).map(([href, label, Icon]) => (
          <Link
            key={href}
            href={"/" + href}
            aria-current={path === "/" + href ? "page" : undefined}
          >
            <Icon size={21} />
            {label}
          </Link>
        ))}
        <Dialog.Root open={drawer} onOpenChange={open}>
          <Dialog.Trigger asChild>
            <button>
              <Menu size={21} />
              بیشتر
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content className="drawer" aria-describedby={undefined}>
              <Dialog.Title className="sr-only">منوی اصلی</Dialog.Title>
              <Dialog.Close aria-label="بستن منو" className="drawer-close">
                <X size={20} />
              </Dialog.Close>
              {side}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </nav>
    </div>
  );
}
