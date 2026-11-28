import "server-only";
// The activity log: who changed what in the back-office. Writing it never blocks the change itself; a failure is
// reported to monitoring instead.
import { getRepo } from "./data";
import type { Principal } from "./auth";
import { reportError } from "./monitor";

export async function logActivity(p: Principal, action: string, target: string, detail: Record<string, unknown> = {}) {
  try {
    await (await getRepo()).logActivity({ actor_id: p.id, actor_name: p.name, role: p.role, action, target: target.slice(0, 200), detail });
  } catch (e) {
    await reportError("action", `Catatan aktivitas gagal disimpan: ${e instanceof Error ? e.message : String(e)}`, { path: action }).catch(() => undefined);
  }
}
