// What runs once the day's collection is complete: the owner's price alerts, and on Mondays the weekly summary.
// Kept apart from alerts.ts so the rules there stay free of server-only imports.
import type { Repo } from "@/lib/data/repo";
import { addDays, nowJakarta } from "@/lib/format";
import { alert } from "@/lib/monitor";
import { runAlerts, weeklySummary, type AlertRun } from "./alerts";
import { loadIntel } from "./view";

/** The chat channel (Telegram, Slack or Discord) when ALERT_WEBHOOK_URL is set. */
export const chatConfigured = () => /^https:\/\//.test(process.env.ALERT_WEBHOOK_URL ?? "");
export const chatSender = () => (chatConfigured() ? alert : undefined);

/** Runs once the day's collection is complete: checks the alerts, and on Mondays sends the weekly summary to the chat
 * channel (once). Never throws: a failure here must not fail the collection. */
export async function afterCollection(repo: Repo, today: string = nowJakarta().date): Promise<{ alerts: AlertRun | null; weekly: boolean }> {
  let alerts: AlertRun | null = null, weekly = false;
  try { alerts = await runAlerts(repo, today, chatSender()); } catch (e) { console.error("[intel] alerts failed:", e instanceof Error ? e.message : e); }
  try {
    const monday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
    if (monday && chatConfigured() && (await repo.hitRateLimit("intel:weekly", 5 * 86400, 1))) {
      const d = await loadIntel(repo);
      const events = await repo.listIntelAlertEvents(addDays(today, -7)).catch(() => []);
      await alert(weeklySummary({ today, series: d.series, obs: d.obs, events }).text);
      weekly = true;
    }
  } catch (e) { console.error("[intel] weekly summary failed:", e instanceof Error ? e.message : e); }
  return { alerts, weekly };
}
