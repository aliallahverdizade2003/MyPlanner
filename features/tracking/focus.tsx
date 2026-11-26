"use client";

import { PageHeader } from "@/components/ui";
import { useTracking } from "@/lib/tracking/provider";
import { ActiveTimerPanel, StartTimerForm } from "./timer-controls";

export function FocusPage() {
  const { timer, error } = useTracking();
  return (
    <div className="stack tracking-focus">
      <PageHeader title="حالت تمرکز" description="روی یک کار تمرکز کنید و زمان آن را ثبت کنید." />
      {error && <p role="alert" className="notice">{error}</p>}
      {timer ? <ActiveTimerPanel focus /> : <StartTimerForm focus />}
    </div>
  );
}
