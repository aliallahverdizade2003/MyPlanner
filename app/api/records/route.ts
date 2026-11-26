import { NextResponse } from "next/server";
import { recordDataSchema, recordsMutationSchema } from "../../../lib/data/validation";
import { createServerClient } from "../../../lib/supabase/server";
import type { RecordChange } from "../../../lib/data/types";

const pageSize = 500;
const contentLimit = 2_000_000;

function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function account(request: Request) {
  const client = await createServerClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error && error.status && error.status >= 500) {
    return response({ error: "سرویس ورود در دسترس نیست. دوباره تلاش کنید." }, 503);
  }
  if (!user || request.headers.get("x-planner-user") !== user.id) {
    return response({ error: "برای همگام‌سازی وارد همین حساب شوید." }, 401);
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

  let query = session.client.from("planner_records")
    .select("id,kind,data,created_at,updated_at,version,deleted_at")
    .eq("user_id", session.userId)
    .order("id", { ascending: true })
    .limit(pageSize);
  if (after) query = query.gt("id", after);

  const { data, error } = await query;
  if (error) return response({ error: "خواندن اطلاعات با خطا روبه‌رو شد." }, 503);
  return response({ records: data, next: data.length === pageSize ? data.at(-1)?.id : null });
}

async function requestBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return undefined;

  const decoder = new TextDecoder();
  let total = 0;
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > contentLimit) {
      await reader.cancel();
      return undefined;
    }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode()) as unknown;
}

export async function POST(request: Request) {
  const session = await account(request);
  if (session instanceof Response) return session;

  const parsed = recordsMutationSchema.safeParse(await requestBody(request).catch(() => undefined));
  if (!parsed.success) return response({ error: "درخواست ذخیره معتبر نیست." }, 422);

  const changes: RecordChange[] = [];
  for (const change of parsed.data.changes) {
    if (change.action === "delete") {
      changes.push(change);
      continue;
    }
    const validated = recordDataSchema(change.kind).safeParse(change.data);
    if (!validated.success) return response({ error: "یکی از فیلدهای رکورد معتبر نیست." }, 422);
    changes.push({ ...change, data: validated.data });
  }

  const { data, error } = await session.client.rpc("apply_planner_operation", {
    p_account: session.userId,
    p_operation_id: parsed.data.operationId,
    p_changes: changes,
  });

  if (error) {
    if (error.code === "23505") return response({ error: "رکورد یکتای دیگری برای این مورد وجود دارد." }, 422);
    if (error.code === "23503") return response({ error: "یکی از رکوردهای مرتبط در این حساب وجود ندارد." }, 422);
    if (["22023", "22P02", "23514"].includes(error.code)) {
      return response({ error: "داده‌ها با قوانین ذخیره‌سازی سازگار نیستند." }, 422);
    }
    if (error.code === "42501") return response({ error: "دسترسی ذخیره‌سازی معتبر نیست." }, 403);
    return response({ error: "ذخیره‌سازی فعلاً انجام نشد. دوباره تلاش کنید." }, 503);
  }

  return response(data, data.outcome === "conflict" ? 409 : 200);
}
