// Link this browser's app notifications to an order or to the signed-in account's phone number, or unlink it.
// POST { subscription: { endpoint, keys: { p256dh, auth } }, code?, phone? }
//   with code + phone (the tracking page): the browser gets that order's updates;
//   without them: the signed-in household or restaurant account's number, so every order by that number.
// DELETE { endpoint }: the browser turned notifications off.
import { NextResponse } from "next/server";
import { getRepo } from "@/lib/data";
import { getCurrentAccount } from "@/lib/auth";
import { getCurrentCustomer } from "@/lib/customer";
import { allow, clientIp, TOO_MANY } from "@/lib/guard";
import { endpointAllowed, keysValid } from "@/lib/notify/channels";
import { pushEnabled, pushTestOrigin } from "@/lib/notify/push";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/** Same-origin requests only (a page elsewhere must not link a browser on a visitor's behalf). */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host")); } catch { return false; }
}

async function body(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > 4000) return null;
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : null;
  } catch { return null; }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return bad("Permintaan tidak diizinkan.", 403);
  if (!pushEnabled()) return bad("Notifikasi aplikasi belum diaktifkan toko.", 503);
  if (!(await allow("lookup", await clientIp()))) return bad(TOO_MANY, 429);
  const b = await body(req);
  const sub = b?.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
  if (!endpointAllowed(endpoint, pushTestOrigin()) || !keysValid(sub?.keys?.p256dh, sub?.keys?.auth)) return bad("Langganan notifikasi tidak valid.");
  const keys = { endpoint, p256dh: String(sub!.keys!.p256dh), auth: String(sub!.keys!.auth) };
  const repo = await getRepo();
  if (typeof b?.code === "string" && typeof b?.phone === "string") {
    const order = await repo.lookupOrder(b.code, b.phone);
    if (!order) return bad("Pesanan tidak ditemukan.", 404);
    await repo.savePushSubscription({ ...keys, order_id: order.id, phone: null });
    return NextResponse.json({ ok: true, scope: "order" });
  }
  const who = (await getCurrentCustomer()) ?? (await getCurrentAccount());
  if (!who) return bad("Masuk ke akun Anda dulu.", 401);
  await repo.savePushSubscription({ ...keys, order_id: null, phone: who.phone });
  return NextResponse.json({ ok: true, scope: "account" });
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return bad("Permintaan tidak diizinkan.", 403);
  const b = await body(req);
  const endpoint = typeof b?.endpoint === "string" ? b.endpoint : "";
  if (!endpoint || endpoint.length > 1000) return bad("Langganan notifikasi tidak valid.");
  await (await getRepo()).deletePushEndpoint(endpoint);
  return NextResponse.json({ ok: true });
}
