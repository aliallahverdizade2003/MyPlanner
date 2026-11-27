import { NextResponse } from "next/server";
import {database,write} from "@/lib/local/store";
import { timerCommandSchema } from "@/lib/tracking/validation";

function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request){
 const after=new URL(request.url).searchParams.get('after');
 const db=await database();
 const projection="select s.*, s.local_date::text as local_date, coalesce((select jsonb_agg(to_jsonb(g) order by started_at) from planner_time_segments g where g.session_id=s.id),'[]') as segments from planner_time_sessions s where s.deleted_at is null ";
 const sessions=(await db.query<{id:string}>(projection+"and status='completed' and ($1::uuid is null or id>$1::uuid) order by id limit 300",[after])).rows;
 const timer=after?null:(await db.query(projection+"and status in ('running','paused')")).rows[0]??null;
 return response({sessions,timer,serverNow:new Date().toISOString(),next:sessions.length===300?sessions.at(-1)?.id:null});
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

  const parsed = timerCommandSchema.safeParse(await readBody(request).catch(() => null));
  if (!parsed.success) return response({ error: "اطلاعات تایمر یا ثبت دستی معتبر نیست." }, 422);

  let error:{code:string;message:string};
  try{await write(tx=>tx.query("select planner_timer_command($1::jsonb)",[JSON.stringify(parsed.data)]));return response({ok:true})}catch(e){error=e as typeof error}
  const known = knownErrors[error.message];
  if (known) return response({ code: error.message, error: known[1] }, known[0]);
  if (["22023", "22003", "22007", "22P02", "23505", "23514", "23503"].includes(error.code)) {
    return response({ error: "اطلاعات جلسه با قوانین ثبت زمان سازگار نیست." }, 422);
  }
  if (error.code === "42501") return response({ error: "دسترسی تایمر معتبر نیست." }, 403);
  return response({ error: "سرویس تایمر فعلاً قابل دسترسی نیست." }, 503);
}
