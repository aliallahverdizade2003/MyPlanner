import { NextResponse } from "next/server";
import { recordDataSchema, recordsMutationSchema } from "../../../lib/data/validation";
import { database,write } from "@/lib/local/store";
import {OWNER} from "@/lib/local/owner";
import type { RecordChange } from "../../../lib/data/types";

const pageSize = 500;
const contentLimit = 2_000_000;

function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request){
  const after=new URL(request.url).searchParams.get("after");
  const db=await database();
  const {rows}=await db.query<{id:string}>("select * from planner_records where ($1::uuid is null or id>$1::uuid) order by id limit 500",[after]);
  return response({records:rows,next:rows.length===pageSize?rows.at(-1)?.id:null});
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

  try {
    const data=await write(async tx=>(await tx.query<{result:{outcome:string}}>("select apply_planner_operation($1,$2,$3::jsonb) as result",[OWNER,parsed.data.operationId,JSON.stringify(changes)])).rows[0].result);
    return response(data,data.outcome==="conflict"?409:200);
  }catch(e){console.error("Local record write failed", (e as Error).message);return response({error:"ذخیره در فایل انجام نشد. فضای دیسک، رکوردهای مرتبط و دسترسی فایل را بررسی کنید."},422)}
}
