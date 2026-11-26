"use client";

import { useId, useState } from "react";
import { formatJalaliNumeric, isDateKey, parseJalali } from "@/lib/dates";

interface JalaliDateInputProps {
  value: string;
  onChange: (date: string) => void;
  label?: string;
  required?: boolean;
  id?: string;
  disabled?: boolean;
  digits?: "fa" | "en";
  name?: string;
}

export function JalaliDateInput({
  value, onChange, label, required, id, disabled, digits = "fa", name,
}: JalaliDateInputProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const [draft, setDraft] = useState<{ value: string; text: string }>();
  const formatted = isDateKey(value) ? formatJalaliNumeric(value, digits) : "";
  const text = draft?.value === value ? draft.text : formatted;
  const invalid = Boolean(text.trim() && !parseJalali(text));
  const control = (
    <input
      id={fieldId}
      name={name}
      type="text"
      dir="ltr"
      autoComplete="off"
      placeholder="۱۴۰۵/۰۱/۰۱"
      required={required}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      ref={(input) => {
        input?.setCustomValidity(invalid ? "تاریخ شمسی را کامل و معتبر وارد کنید." : "");
      }}
      value={text}
      onChange={({ currentTarget }) => {
        const text = currentTarget.value;
        const date = parseJalali(text);
        setDraft({ value: date ?? (text.trim() ? value : ""), text });
        if (date || !text.trim()) onChange(date ?? "");
      }}
      onBlur={() => {
        if (!invalid) setDraft(undefined);
      }}
    />
  );
  return label ? <label htmlFor={fieldId}>{label}{control}</label> : control;
}
