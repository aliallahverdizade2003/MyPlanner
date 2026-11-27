import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
async function notify(message) {
  if (process.platform === "darwin") {
    await run("osascript", [
      "-e",
      "on run argv",
      "-e",
      'display notification (item 1 of argv) with title "MyPlanner"',
      "-e",
      "end run",
      message,
    ]);
    return;
  }
  if (process.platform === "win32") {
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "Add-Type -AssemblyName System.Drawing",
      "$icon=New-Object System.Windows.Forms.NotifyIcon",
      'try { $icon.Icon=[System.Drawing.SystemIcons]::Information; $icon.Visible=$true; $icon.ShowBalloonTip(6500,"MyPlanner",$env:MYPLANNER_ALERT_TEXT,[System.Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 7 } finally { $icon.Dispose() }',
    ].join("\n");
    await run(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      {
        windowsHide: true,
        env: { ...process.env, MYPLANNER_ALERT_TEXT: message },
      },
    );
    return;
  }
  await run("notify-send", ["--", "MyPlanner", message]);
}
export function monitorAlerts(base) {
  const delivered = new Set();
  let busy = false,
    warned = false;
  async function check() {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch(new URL("/api/agenda/alerts", base), {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return;
      const { alerts } = await response.json();
      for (const alert of alerts) {
        if (delivered.has(alert.key)) continue;
        delivered.add(alert.key);
        try {
          await notify(alert.message);
        } catch {
          if (!warned) {
            console.warn(
              "Desktop notifications are unavailable. Check notification permissions or enable browser notifications.",
            );
            warned = true;
          }
        }
      }
      if (delivered.size > 512)
        delivered.delete(delivered.values().next().value);
    } catch {
      /* The local app may still be starting or already stopped. */
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(check, 20000);
  timer.unref();
  void check();
  return () => clearInterval(timer);
}
