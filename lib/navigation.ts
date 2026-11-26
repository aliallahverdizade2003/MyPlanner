import {
  PanelsTopLeft,
  Inbox,
  FolderKanban,
  ListChecks,
  CalendarDays,
  CalendarRange,
  GraduationCap,
  LayoutTemplate,
  Timer,
  Flag,
  Repeat2,
  ChartNoAxesCombined,
  Focus,
  BookOpen,
  NotebookPen,
  Settings2,
} from "lucide-react";
export const navigation = [
  {
    group: "فضای کار",
    items: [
      ["dashboard", "نمای کلی", PanelsTopLeft],
      ["inbox", "صندوق ورودی", Inbox],
      ["projects", "پروژه‌ها", FolderKanban],
      ["tasks", "کارها", ListChecks],
    ],
  },
  {
    group: "زمان و برنامه",
    items: [
      ["today", "برنامهٔ روز", CalendarDays],
      ["calendar", "تقویم", CalendarRange],
      ["university", "کلاس‌های دانشگاه", GraduationCap],
      ["templates", "قالب‌های برنامه", LayoutTemplate],
      ["timers", "ثبت زمان", Timer],
      ["focus", "تمرکز", Focus],
    ],
  },
  {
    group: "پیشرفت",
    items: [
      ["goals", "اهداف", Flag],
      ["habits", "عادت‌ها", Repeat2],
      ["reports", "گزارش‌ها", ChartNoAxesCombined],
      ["study", "مطالعه و کنکور", BookOpen],
      ["reviews", "مرور دوره‌ای", NotebookPen],
      ["settings", "تنظیمات", Settings2],
      ["guide", "راهنمای استفاده", BookOpen],
    ],
  },
] as const;
export const cards = {
  time: "زمان ثبت‌شده",
  tasks: "کارهای امروز",
  projects: "پروژه‌های فعال",
  schedule: "برنامهٔ روز",
  timer: "تایمر",
  goals: "اهداف",
  habits: "عادت‌های امروز",
  recent: "آخرین فعالیت‌ها",
};
