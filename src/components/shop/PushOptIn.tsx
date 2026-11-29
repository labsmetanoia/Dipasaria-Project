"use client";
// Turn on app notifications for this order (tracking page) or for every order of the signed-in account. Once a browser
// has notifications on, visiting another order's page links that order too.
import { useEffect, useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n/client";

type State = "checking" | "unsupported" | "iphone" | "denied" | "off" | "on" | "busy" | "failed";

const toKey = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

async function link(sub: PushSubscription, scope: { code: string; phone: string } | null): Promise<boolean> {
  const res = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), ...(scope ?? {}) }) });
  return res.ok;
}

export function PushOptIn({ publicKey, scope }: { publicKey: string; scope: { code: string; phone: string } | null }) {
  const { t } = useT();
  const [state, setState] = useState<State>("checking");

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setState(ios && !standalone ? "iphone" : "unsupported"); return; }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        // already on in this browser: make sure this order (or account) is linked too
        setState((await link(sub, scope).catch(() => false)) ? "on" : "off");
      } else setState("off");
    })().catch(() => setState("unsupported"));
  }, [scope]);

  const enable = async () => {
    setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") { setState("denied"); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }));
      setState((await link(sub, scope)) ? "on" : "failed");
    } catch {
      setState("failed");
    }
  };
  const disable = async () => {
    setState("busy");
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
    } finally { setState("off"); }
  };

  if (state === "checking") return null;
  return (
    <div className="card p-4 text-sm" data-push-optin={state}>
      <p className="flex items-center gap-2 font-semibold text-ocean-900"><BellRing className="h-4 w-4" />{t.push.title}</p>
      {state === "on" ? (
        <p className="mt-1 flex flex-wrap items-center gap-3 text-success-600">{t.push.on} <button type="button" onClick={disable} className="text-xs font-semibold text-mute underline">{t.push.off}</button></p>
      ) : state === "iphone" ? <p className="mt-1 text-ink/80">{t.push.iphone}</p>
        : state === "unsupported" ? <p className="mt-1 text-mute">{t.push.unsupported}</p>
        : state === "denied" ? <p className="mt-1 text-mute">{t.push.denied}</p>
        : (
          <>
            <p className="mt-1 text-ink/80">{scope ? t.push.bodyOrder : t.push.bodyAccount}</p>
            <button type="button" onClick={enable} disabled={state === "busy"} className="btn-secondary mt-2 text-sm">{state === "busy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} {t.push.enable}</button>
            {state === "failed" && <p className="mt-2 text-gold-ink" role="alert">{t.push.failed}</p>}
          </>
        )}
      <p className="mt-2 text-xs text-mute">{t.push.note}</p>
    </div>
  );
}
