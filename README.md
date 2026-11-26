# MyPlanner — مدیریت شخصی من

MyPlanner برنامه‌ای فارسی و راست‌به‌چپ برای مدیریت پروژه‌ها، کارها، زمان، برنامهٔ روزانه، دانشگاه، عادت‌ها، اهداف و مطالعه است. داده‌های هر حساب از طریق Supabase بین دستگاه‌ها همگام می‌شوند. پس از انتشار روی HTTPS می‌توانید برنامه را روی آیفون و مرورگرهای سازگار لپ‌تاپ نصب کنید.

اولین ورود با حساب خالی شروع می‌شود. پروژه، وظیفه، کلاس، هدف، عادت و فعالیت را خودتان ایجاد می‌کنید.

راهنمای مستقل HTML شامل آموزش کار با هر صفحه، امکانات و راه‌اندازی است. فایل را دانلود و در مرورگر باز کنید. داخل برنامه نیز از منوی «راهنمای استفاده» قابل دریافت است. [دریافت فایل HTML](https://raw.githubusercontent.com/aliallahverdizade2003/MyPlanner/main/public/guide-fa.html)

## امکانات

- پروژه‌ها، کارها، زیرکارها و ثبت سریع در صندوق ورودی
- یک تایمر فعال برای هر حساب، مکث و ادامه، ثبت دستی زمان، تاریخچه و حالت تمرکز
- تقویم خورشیدی با هفتهٔ شنبه تا جمعه، جدول روزانه، کلاس‌های تکرارشونده و قالب روز
- پیشنهاد برنامه براساس ظرفیت و مهلت، با پیش‌نمایش پیش از ذخیره
- اهداف، عادت‌ها، گزارش روزانه و هفتگی و ماهانه، مرورهای دوره‌ای و ماژول اختیاری مطالعه
- ورود برنامه با JSON، خروجی CSV و Excel و پشتیبان JSON
- همگام‌سازی زنده و صف محلی تغییرات پشتیبانی‌شده

برای وضعیت دقیق پیاده‌سازی و محدودیت‌ها، راهنمای امکانات را بخوانید. [فهرست امکانات](docs/FEATURES.md)

## فناوری‌ها

Next.js App Router، React، TypeScript، Tailwind CSS، Radix UI، Lucide، React Hook Form، Supabase Auth و PostgreSQL، Supabase Realtime، IndexedDB، Zod، Recharts و Vitest. رابط از فونت محلی Vazirmatn، ادامهٔ خانوادهٔ وزیر تحت مجوز SIL Open Font License، استفاده می‌کند. تقویم بر پایهٔ تقویم Persian در API استاندارد `Intl` ساخته شده است.

## دریافت و اجرای محلی

Git، Node.js نسخهٔ ۲۲٫۱۲ به بالا یا ۲۴ و npm را نصب کنید. اگر Git ندارید، از منوی **Code** در GitHub گزینهٔ **Download ZIP** را بزنید، فایل را خارج کنید و ترمینال را در پوشهٔ پروژه باز کنید. [مخزن MyPlanner](https://github.com/aliallahverdizade2003/MyPlanner)

```bash
git clone https://github.com/aliallahverdizade2003/MyPlanner.git
cd MyPlanner
npm ci
cp .env.example .env.local
```

در PowerShell به جای دستور `cp` می‌توانید `Copy-Item .env.example .env.local` را بزنید.

1. در Supabase یک پروژه بسازید. از بخش **Connect** یا **API Keys**، آدرس پروژه و کلید **Publishable** آن را بردارید.
2. این دو مقدار را در `.env.local` جایگزین کنید.
3. مهاجرت‌های `supabase/migrations` را از قدیمی به جدید اجرا کنید. راهنمای انتشار روش SQL Editor و Supabase CLI را توضیح می‌دهد. [راه‌اندازی Supabase](docs/DEPLOYMENT.md)
4. آدرس محلی و مسیر بازگشت احراز هویت را در **Authentication → URL Configuration** اضافه کنید. [تنظیم ورود](docs/DEPLOYMENT.md)

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

```bash
npm run dev
```

در مرورگر `http://localhost:3000` را باز کنید و یک حساب بسازید. برای بررسی نسخهٔ آمادهٔ انتشار این دستورها را در ریشهٔ پروژه اجرا کنید.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

برای اجرای خروجی Build در رایانهٔ خود از `npm start` استفاده کنید.

## انتشار و نصب

مخزن را در Vercel به‌عنوان پروژهٔ Next.js وارد کنید، دو متغیر عمومی Supabase را در **Project Settings → Environment Variables** تعریف کنید و شاخهٔ تولید را روی `main` بگذارید. برنامه پس از Build موفق یک آدرس HTTPS می‌گیرد. همان آدرس را در تنظیمات URL احراز هویت Supabase وارد کنید. رزرو دامنه، تنظیم برنامهٔ آنلاین و اجرای مهاجرت‌ها در پروژهٔ متعلق به صاحب برنامه انجام می‌شود. [راهنمای انتشار](docs/DEPLOYMENT.md)

آدرس HTTPS برنامه را در Safari آیفون باز کنید، **Share → Add to Home Screen** را بزنید و از آیکون صفحهٔ اصلی وارد شوید. روی لپ‌تاپ برنامه در مرورگر هم اجرا می‌شود و می‌توانید در مرورگر پشتیبانی‌شده آن را نصب کنید. [راهنمای فارسی](docs/USER_GUIDE_FA.md)

## مستندات

- [راهنمای کامل کاربر](docs/USER_GUIDE_FA.md)
- [معماری](docs/ARCHITECTURE.md)
- [دیتابیس و مهاجرت‌ها](docs/DATABASE.md)
- [قابلیت‌ها](docs/FEATURES.md)
- [راه‌اندازی و انتشار](docs/DEPLOYMENT.md)
- [نقشهٔ توسعه](docs/ROADMAP.md)
- [ورود برنامه با JSON و اتصال آینده](docs/AI_INTEGRATION.md)

اطلاعات حساب در پروژهٔ Supabase همان محیط نگهداری می‌شود. کلیدهای محرمانه، فایل `.env.local`، خروجی‌ها و نسخه‌های پشتیبان را خارج از مخزن عمومی نگه دارید.
