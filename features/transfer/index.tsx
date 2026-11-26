"use client";

import { useState } from "react";
import { Button, Field, Panel } from "@/components/ui";
import { schedulePreferences } from "@/features/scheduling/model";
import { useData } from "@/lib/data/provider";
import { todayKey } from "@/lib/dates";
import { useTracking } from "@/lib/tracking/provider";
import { csvFrom, exportTables, makeBackup, previewImport, type ImportPreview } from "./model";

const maximumFileSize = 10 * 1024 * 1024;

function download(name: string, body: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function message(issue: unknown) {
  return issue instanceof Error ? issue.message : "عملیات انجام نشد.";
}

function splitCell(value: string | number): (string | number)[] {
  if (typeof value === "number" || value.length <= 30_000) return [value];
  return value.match(/[\s\S]{1,30000}/g) ?? [value];
}

async function exportWorkbook(backup: ReturnType<typeof makeBackup>) {
  const excel = await import("exceljs");
  const workbook = new (excel.Workbook ?? excel.default.Workbook)();
  for (const { name, rows } of exportTables(backup)) {
    const sheet = workbook.addWorksheet(name, { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
    const fields = Object.keys(rows[0] ?? {});
    if (!fields.length) {
      sheet.addRow(["داده‌ای وجود ندارد."]);
      continue;
    }

    const splitRows = rows.map(row => fields.map(field => splitCell(row[field])));
    const widths = fields.map((_, index) => splitRows.reduce((width, row) => Math.max(width, row[index].length), 1));
    sheet.addRow(fields.flatMap((field, index) =>
      Array.from({ length: widths[index] }, (_, part) => part === 0 ? field : `${field} (${part + 1})`),
    ));
    for (const row of splitRows) {
      sheet.addRow(row.flatMap((parts, index) => [
        ...parts, ...new Array<string>(widths[index] - parts.length).fill(""),
      ]));
    }
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach(column => { column.width = 26; });
  }
  const bytes = await workbook.xlsx.writeBuffer();
  return new Uint8Array(bytes);
}

export function TransferPanel() {
  const { records, userId, saveMany, loading, pending } = useData();
  const { sessions, timer, loading: trackingLoading } = useTracking();
  const { timeZone, digits } = schedulePreferences(records);
  const [input, setInput] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [reviewedAt, setReviewedAt] = useState("");
  const [confirmOverlap, setConfirmOverlap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const signature = JSON.stringify([userId, timeZone, records
    .map(record => `${record.id}:${record.updated_at}`).sort()]);
  const number = new Intl.NumberFormat(digits === "fa" ? "fa-IR" : "en-US");

  function setSource(value: string) {
    setInput(value.replace(/^\uFEFF/, ""));
    setPreview(null);
    setConfirmOverlap(false);
    setError("");
    setFeedback("");
  }

  async function readFile(file?: File) {
    if (!file) return;
    if (file.size > maximumFileSize) {
      setError("حجم فایل ورودی باید کمتر از ۱۰ مگابایت باشد.");
      return;
    }
    try {
      setSource(await file.text());
    } catch (issue) {
      setError(message(issue));
    }
  }

  function prepare() {
    setError("");
    setFeedback("");
    setConfirmOverlap(false);
    setPreview(null);
    try {
      if (input.length > maximumFileSize) throw new Error("متن ورودی از حد مجاز بزرگ‌تر است.");
      setPreview(previewImport(input, records, userId, timeZone, digits));
      setReviewedAt(signature);
    } catch (issue) {
      setError(message(issue));
    }
  }

  async function commit() {
    if (!preview?.entries.length || (preview.overlaps.length > 0 && !confirmOverlap)) return;
    if (reviewedAt !== signature) {
      prepare();
      setError("اطلاعات حساب پس از پیش‌نمایش تغییر کرد. پیش‌نمایش تازه را بررسی کنید.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const count = preview.entries.length;
      await saveMany(preview.entries);
      setSource("");
      setFeedback(`${number.format(count)} رکورد برای همگام‌سازی ثبت شد.`);
    } catch (issue) {
      setError(message(issue));
    } finally {
      setBusy(false);
    }
  }

  async function exportData(format: "json" | "csv" | "xlsx") {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const backup = makeBackup(records, timer ? [...sessions, timer] : sessions, userId, timeZone);
      const base = `myplanner-${todayKey(timeZone)}`;
      if (format === "json") download(`${base}.json`, JSON.stringify(backup, null, 2), "application/json");
      if (format === "csv") download(`${base}.csv`, csvFrom(backup), "text/csv;charset=utf-8");
      if (format === "xlsx") {
        download(`${base}.xlsx`, await exportWorkbook(backup), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      }
    } catch (issue) {
      setError(message(issue));
    } finally {
      setBusy(false);
    }
  }

  return <div className="stack">
    <Panel className="stack">
      <h2>خروجی و پشتیبان</h2>
      <p className="muted">رکوردها، جلسات زمانی و آمار بازه‌های روز، هفته و ماه را دریافت کنید.</p>
      {pending > 0 && <p className="notice">نسخهٔ دریافت‌شده می‌تواند شامل تغییرات همگام‌نشدهٔ دستگاه باشد.</p>}
      <div className="actions">
        <Button variant="secondary" onClick={() => void exportData("json")} disabled={busy || loading || trackingLoading}>پشتیبان JSON</Button>
        <Button variant="secondary" onClick={() => void exportData("csv")} disabled={busy || loading || trackingLoading}>CSV</Button>
        <Button variant="secondary" onClick={() => void exportData("xlsx")} disabled={busy || loading || trackingLoading}>Excel</Button>
      </div>
    </Panel>
    <Panel className="stack">
      <h2>ورود برنامه یا بازیابی</h2>
      <p className="muted">برنامهٔ JSON نسخهٔ ۱ یا پشتیبان همین حساب را وارد کنید. بازیابی رکوردهای موجود را حفظ می‌کند و فقط رکوردهای جاافتاده را می‌افزاید.</p>
      <Field label="فایل JSON"><input type="file" accept="application/json,.json" onChange={event => void readFile(event.currentTarget.files?.[0])} /></Field>
      <Field label="متن JSON"><textarea dir="ltr" rows={6} spellCheck={false} value={input} onChange={event => setSource(event.currentTarget.value)} /></Field>
      <div><Button variant="secondary" onClick={prepare} disabled={busy || loading || !input.trim()}>پیش‌نمایش</Button></div>

      {preview && <div className="stack">
        <h3>{preview.mode === "plan" ? "پیش‌نمایش ورود برنامه" : "پیش‌نمایش بازیابی"}</h3>
        <p>{number.format(preview.entries.length)} رکورد جدید. {number.format(preview.skipped)} مورد از قبل موجود یا رد شده است.</p>
        {!!preview.items.length && <ul style={{ maxHeight: 220, overflow: "auto" }}>
          {preview.items.map((item, index) => <li key={preview.entries[index].id}>
            {item.kind} · {item.title}{item.note && <> · {item.note}</>}
          </li>)}
        </ul>}
        {!!preview.warnings.length && <ul className="notice">
          {preview.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
        </ul>}
        {!!preview.overlaps.length && <div className="stack notice">
          <h4>{number.format(preview.overlaps.length)} هم‌پوشانی زمانی</h4>
          <ul style={{ maxHeight: 160, overflow: "auto" }}>
            {preview.overlaps.slice(0, 150).map((warning, index) => <li key={index}>{warning}</li>)}
          </ul>
          {preview.overlaps.length > 150 && <p>بخشی از فهرست هم‌پوشانی‌ها در پیش‌نمایش نشان داده شد.</p>}
          <label className="row"><input type="checkbox" checked={confirmOverlap} onChange={event => setConfirmOverlap(event.currentTarget.checked)} /> افزودن با این هم‌پوشانی‌ها را تأیید می‌کنم.</label>
        </div>}
        {!!preview.entries.length && <div><Button onClick={() => void commit()} disabled={busy || (preview.overlaps.length > 0 && !confirmOverlap)}>
          {preview.mode === "plan" ? "تأیید و افزودن برنامه" : "تأیید و بازیابی رکوردها"}
        </Button></div>}
      </div>}
      {error && <p role="alert" className="notice">{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
    </Panel>
  </div>;
}
