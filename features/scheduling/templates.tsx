"use client";

import Link from "next/link";
import { LayoutTemplate, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, EmptyState, Field, PageHeader, Panel } from "@/components/ui";
import { useData } from "@/lib/data/provider";
import { toPersianDigits } from "@/lib/dates";
import { eventLabels, schedulePreferences, type EventType } from "./model";
import { builtInTemplates, getTemplate } from "./planner";
import styles from "./scheduling.module.css";

type Template = ReturnType<typeof getTemplate>;
type DraftBlock = NonNullable<Template["blocks"]>[number] & { id: string };

function TemplateEditor({
  template, savedId, onClose,
}: {
  template?: Template;
  savedId?: string;
  onClose: () => void;
}) {
  const { save, records } = useData();
  const prefs = schedulePreferences(records);
  const [blocks, setBlocks] = useState<DraftBlock[]>(() => (template?.blocks ?? []).map((block, index) => ({ ...block, id: String(index) })));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function editBlock(id: string, update: Partial<DraftBlock>) {
    setBlocks((current) => current.map((block) => block.id === id ? { ...block, ...update } : block));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const payload = new FormData(event.currentTarget);
    const start = String(payload.get("start"));
    const end = String(payload.get("end"));
    if (end <= start || blocks.some((block) => block.end_time <= block.start_time)) {
      return setError("در بازه کاری و تمام بلوک‌ها، پایان باید پس از شروع باشد.");
    }
    const ordered = [...blocks].sort((a, b) => a.start_time.localeCompare(b.start_time));
    if (ordered.some((block, index) => index > 0 && block.start_time < ordered[index - 1].end_time)) {
      return setError("بلوک‌های قالب نباید با هم هم‌پوشانی داشته باشند.");
    }
    setBusy(true);
    try {
      await save("template", {
        title: String(payload.get("title")).trim(), start_time: start, end_time: end,
        rest_minutes: Number(payload.get("rest")),
        blocks: blocks.map(({ title, start_time, end_time, event_type, is_fixed }) => ({
          title: title.trim(), start_time, end_time, event_type, is_fixed,
        })),
      }, savedId);
      onClose();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "ذخیره قالب انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <Panel className="stack">
    <h2>{savedId ? "ویرایش قالب" : "ساخت قالب"}</h2>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="نام قالب"><input name="title" required maxLength={240} autoFocus defaultValue={template?.title ?? ""} /></Field>
        <Field label="شروع بازه کاری"><input name="start" type="time" dir="ltr" required defaultValue={template?.start_time ?? prefs.start} /></Field>
        <Field label="پایان بازه کاری"><input name="end" type="time" dir="ltr" required defaultValue={template?.end_time ?? prefs.end} /></Field>
        <Field label="استراحت بین بلوک‌ها (دقیقه)"><input name="rest" type="number" min={0} max={120} required defaultValue={template?.rest_minutes ?? prefs.rest} /></Field>
      </div>
      {blocks.length > 0 && <ul className={styles.formList}>{blocks.map((block) => <li className="stack" key={block.id}>
        <div className="form-grid">
          <Field label="نام بلوک"><input required maxLength={240} value={block.title} onChange={(e) => editBlock(block.id, { title: e.target.value })} /></Field>
          <Field label="نوع بلوک"><select value={block.event_type} onChange={(e) => editBlock(block.id, { event_type: e.target.value as EventType })}>
            {Object.entries(eventLabels).filter(([key]) => key !== "university" && key !== "holiday").map(([key, title]) => <option value={key} key={key}>{title}</option>)}
          </select></Field>
          <Field label="ساعت شروع"><input required type="time" dir="ltr" value={block.start_time} onChange={(e) => editBlock(block.id, { start_time: e.target.value })} /></Field>
          <Field label="ساعت پایان"><input required type="time" dir="ltr" value={block.end_time} onChange={(e) => editBlock(block.id, { end_time: e.target.value })} /></Field>
        </div>
        <div className="actions">
          <label className="row"><input type="checkbox" checked={block.is_fixed} onChange={(e) => editBlock(block.id, { is_fixed: e.target.checked })} /> ساعت ثابت</label>
          <Button type="button" variant="danger" size="sm" onClick={() => setBlocks((current) => current.filter(({ id }) => id !== block.id))}>حذف بلوک</Button>
        </div>
      </li>)}</ul>}
      <Button type="button" variant="secondary" disabled={blocks.length >= 50} onClick={() => {
        const id = crypto.randomUUID();
        setBlocks((current) => [...current, { id, title: "", start_time: "09:00", end_time: "10:00", event_type: "flexible", is_fixed: false }]);
      }}>افزودن بلوک قالب</Button>
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="actions"><Button type="submit" disabled={busy}>ذخیره قالب</Button><Button type="button" variant="ghost" onClick={onClose}>انصراف</Button></div>
    </form>
  </Panel>;
}

export function TemplatesPage() {
  const { records, loading, remove } = useData();
  const prefs = schedulePreferences(records);
  const templates = records.filter(({ kind }) => kind === "template").map(getTemplate);
  const [editing, setEditing] = useState<{ savedId?: string; template?: Template }>();
  const [deleting, setDeleting] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const digits = (value: string | number) => prefs.digits === "fa" ? toPersianDigits(value) : String(value);
  const create = <Button onClick={() => setEditing({})}><Plus size={16} /> ساخت قالب</Button>;

  async function erase(id: string) {
    setBusy(true);
    setError("");
    try {
      await remove(id);
      if (editing?.savedId === id) setEditing(undefined);
      setDeleting("");
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "حذف قالب انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  function list(items: Template[], personal: boolean) {
    return <ul className={styles.formList}>
      {items.map((template) => <li className="stack" key={template.id}>
        <div className="actions">
          <h3>{template.title}</h3>
          <span className="muted"><bdi dir="ltr">{digits(template.start_time)}–{digits(template.end_time)}</bdi> · {digits(template.rest_minutes)} دقیقه استراحت
            {Boolean(template.blocks?.length) && ` · ${digits(template.blocks?.length ?? 0)} بلوک`}</span>
        </div>
        <div className="actions">
          <Link className="button btn-secondary btn-sm" href={`/today?template=${template.id}`}>استفاده در برنامه روز</Link>
          <Button size="sm" variant="ghost" onClick={() => { setEditing({ template, savedId: personal ? template.id : undefined }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            {personal ? "ویرایش قالب" : "ساخت نسخه شخصی"}
          </Button>
          {personal && <Button size="sm" variant="danger" onClick={() => { setDeleting(template.id); setError(""); }}>حذف قالب</Button>}
        </div>
        {deleting === template.id && <div className="notice" role="alert">
          <p>حذف قالب را تأیید می‌کنید؟</p>
          <div className="actions"><Button variant="danger" disabled={busy} onClick={() => { void erase(template.id); }}>تأیید حذف</Button>
            <Button variant="ghost" onClick={() => setDeleting("")}>انصراف</Button></div>
          {error && <p>{error}</p>}
        </div>}
      </li>)}
    </ul>;
  }

  return <div className="stack">
    <PageHeader title="قالب‌های برنامه" description="بازه کاری، وقفه‌ها و بلوک‌های تکراری را برای برنامه‌ریزی روز ذخیره کنید." actions={create} />
    {editing && <TemplateEditor key={editing.savedId ?? editing.template?.id ?? "new"} template={editing.template}
      savedId={editing.savedId} onClose={() => setEditing(undefined)} />}
    <Panel className="stack">
      <h2>قالب‌های شخصی</h2>
      {loading ? <p role="status">در حال دریافت قالب‌ها…</p> : templates.length ? list(templates, true) :
        <EmptyState icon={LayoutTemplate} title="هنوز قالبی ایجاد نکرده‌اید." action={create} />}
    </Panel>
    <Panel className="stack"><h2>قالب‌های پیشنهادی</h2>{list(builtInTemplates, false)}</Panel>
  </div>;
}
