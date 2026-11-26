import type { Metadata, Viewport } from "next";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "MyPlanner | مدیریت شخصی من", template: "%s · MyPlanner" },
  description: "برنامه‌ریزی روزانه، مدیریت پروژه و ثبت زمان",
  applicationName: "MyPlanner",
  appleWebApp: { capable: true, title: "MyPlanner", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple.png" },
};
export const viewport: Viewport = {
  themeColor: "#193e33",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
