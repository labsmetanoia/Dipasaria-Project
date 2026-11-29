// App notifications (web push). The message is encrypted for the browser and signed with the shop's VAPID key by the
// web-push library; we send the request ourselves (fetch) so a test can point a subscription at a local stand-in for
// the push service. Only endpoints of the browsers' push services are accepted (see endpointAllowed).
import "server-only";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { getRepo, isDemoMode } from "../data";
import { reportError } from "../monitor";
import { SITE_URL } from "../config";
import type { PushSubscriptionRow } from "../types";

interface Vapid { publicKey: string; privateKey: string; subject: string }

/**
 * VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (create once with `npx web-push generate-vapid-keys`) and VAPID_SUBJECT
 * (a mailto: or https: address of the shop). Demo mode makes a key pair for the life of the server process.
 */
export function vapid(): Vapid | null {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || (SITE_URL.startsWith("https://") ? SITE_URL : "mailto:halo@dipasaria.com");
  if (pub && priv) return { publicKey: pub, privateKey: priv, subject };
  if (!isDemoMode()) return null;
  const g = globalThis as typeof globalThis & { __dpVapid?: { publicKey: string; privateKey: string } };
  g.__dpVapid ??= generateVAPIDKeys();
  return { ...g.__dpVapid, subject };
}

export const pushEnabled = () => vapid() !== null;
/** For a test run only: a stand-in push service at this origin (http allowed). */
export const pushTestOrigin = () => process.env.PUSH_TEST_ORIGIN || null;

export interface PushPayload { title: string; body: string; url: string; tag: string }

/** "ok" delivered to the push service; "gone" the browser unsubscribed (remove it); "error" try WhatsApp instead. */
export async function sendPush(sub: Pick<PushSubscriptionRow, "endpoint" | "p256dh" | "auth">, payload: PushPayload): Promise<"ok" | "gone" | "error"> {
  const v = vapid();
  if (!v) return "error";
  try {
    // the link travels as a path on this site (the service worker opens nothing else)
    let path = "/";
    try { const u = new URL(payload.url, SITE_URL); path = u.pathname + u.search; } catch { /* keep "/" */ }
    const body = JSON.stringify({ ...payload, url: path, body: payload.body.slice(0, 600) });
    const d = generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, {
      vapidDetails: { subject: v.subject, publicKey: v.publicKey, privateKey: v.privateKey }, TTL: 24 * 3600, urgency: "high",
    });
    const res = await fetch(d.endpoint, { method: d.method, headers: d.headers as Record<string, string>, body: d.body as unknown as BodyInit, redirect: "manual", signal: AbortSignal.timeout(8000) });
    if (res.status === 404 || res.status === 410) return "gone";
    return res.ok ? "ok" : "error";
  } catch {
    return "error";
  }
}

/** Notify every browser linked to the order or to the phone. Returns how many accepted it. Never throws. */
export async function pushTo(target: { orderId?: string | null; phone?: string | null }, payload: PushPayload): Promise<number> {
  if (!pushEnabled()) return 0;
  try {
    const repo = await getRepo();
    const subs = await repo.pushTargets(target);
    const ok: string[] = [];
    for (const s of subs) {
      const r = await sendPush(s, payload);
      if (r === "ok") ok.push(s.id);
      else if (r === "gone") await repo.deletePushEndpoint(s.endpoint);
    }
    if (ok.length) await repo.markPushOk(ok);
    return ok.length;
  } catch (e) {
    await reportError("action", e, { path: "notify/push" });
    return 0;
  }
}
