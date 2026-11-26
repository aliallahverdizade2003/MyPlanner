export const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export function config() {
  if (!url || !key)
    throw new Error("تنظیمات اتصال Supabase را در محیط اجرا وارد کنید.");
  return { url, key };
}
