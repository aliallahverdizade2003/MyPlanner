import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { timerCommandSchema } from "@/lib/tracking/validation";

const projection = "id,project_id,task_id,source,status,title,note,tags,local_date,manual_duration_seconds,started_at,finished_at,pomodoro,created_at,updated_at,segments:planner_time_segments(id,started_at,ended_at)";
const pageSize = 300;

function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function account(request: Request) {
  const client = await createServerClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error && error.status && error.status >= 500) {
    return response({ error: "سرویس ورود فعلاً در دسترس نیست." }, 503);
  }
  if (!user || request.headers.get("x-planner-user") !== user.id) {
    return response({ error: "وارد همان حساب کاربری شوید و دوباره تلاش کنید." }, 401);
  }
  return { client, userId: user.id };
}

export async function GET(request: Request) {
  const session = await account(request);
  if (session instanceof Response) return session;
  const after = new URL(request.url).searchParams.get("after");
  if (after && !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(after)) {
    return response({ error: "صفحهٔ درخواست‌شده معتبر نیست." }, 400);
  }

  const query = session.client.from("planner_time_sessions")
    .select(projection).eq("user_id", session.userId).is("deleted_at", null)
    .order("started_at", { referencedTable: "segments", ascending: true });
  let history = query.eq("status", "completed").order("id", { ascending: true }).limit(pageSize);
  if (after) history = history.gt("id", after);

  const active = after ? Promise.resolve({ data: null, error: null }) :
    session.client.from("planner_time_sessions").select(projection).eq("user_id", session.userId)
      .is("deleted_at", null).in("status", ["running", "paused"])
      .order("started_at", { referencedTable: "segments", ascending: true }).maybeSingle();

  const [sessions, timer] = await Promise.all([history, active]);
  if (sessions.error || timer.error) return response({ error: "دریافت جلسه‌ها با خطا روبه‌رو شد." }, 503);
  return response({
    sessions: sessions.data,
    timer: timer.data,
    serverNow: new Date().toISOString(),
    next: sessions.data.length === pageSize ? sessions.data.at(-1)?.id : null,
  });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(body + decoder.decode()) as unknown;
    size += value.byteLength;
    if (size > 32_000) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

const knownErrors: Record<string, [number, string]> = {
  TIME_OVERLAP: [409, "این بازه با یک جلسهٔ ساعت‌دار دیگر هم‌پوشانی دارد."],
  TIMER_CHANGED: [409, "وضعیت تایمر تغییر کرده است. پس از به‌روزرسانی دوباره تلاش کنید."],
  PROJECT_MISSING: [422, "پروژهٔ انتخاب‌شده در دسترس نیست."],
  TASK_MISSING: [422, "کار انتخاب‌شده به این پروژه تعلق ندارد یا حذف شده است."],
  INVALID_TIME: [422, "بازه یا مدت معتبر نیست. پایان فعالیت باید در گذشته باشد."],
  SESSION_MISSING: [404, "جلسه پیدا نشد."],
  POMODORO_NOT_READY: [409, "دورهٔ تمرکز هنوز تمام نشده است."],
};

export async function POST(request: Request) {
  const session = await account(request);
  if (session instanceof Response) return session;
  const parsed = timerCommandSchema.safeParse(await readBody(request).catch(() => null));
  if (!parsed.success) return response({ error: "اطلاعات تایمر یا ثبت دستی معتبر نیست." }, 422);

  const { error } = await session.client.rpc("planner_timer_command", { command: parsed.data });
  if (!error) return response({ ok: true });
  const known = knownErrors[error.message];
  if (known) return response({ code: error.message, error: known[1] }, known[0]);
  if (["22023", "22003", "22007", "22P02", "23505", "23514", "23503"].includes(error.code)) {
    return response({ error: "اطلاعات جلسه با قوانین ثبت زمان سازگار نیست." }, 422);
  }
  if (error.code === "42501") return response({ error: "دسترسی تایمر معتبر نیست." }, 403);
  return response({ error: "سرویس تایمر فعلاً قابل دسترسی نیست." }, 503);
}
