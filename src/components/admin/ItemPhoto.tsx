"use client";
// Weighing photo of one order line: the packer photographs the fish on the scale (phone camera), the customer sees it
// next to the weight on the order page. Shrunk in the browser (about 1280 px JPEG) so it uploads quickly at 04:30.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, X } from "lucide-react";
import { uploadItemPhotoAction } from "@/actions/admin";
import { shrinkImage } from "@/lib/shrinkImage";

export function ItemPhoto({ orderId, itemId, url, label, canEdit }: { orderId: string; itemId: string; url: string | null; label: string; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const send = (data: string | null) => start(async () => {
    setErr(null);
    const r = await uploadItemPhotoAction(orderId, itemId, data);
    if (!r.ok) setErr(r.error); else router.refresh();
  });
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2" data-item-photo={itemId}>
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="block h-12 w-12 flex-none overflow-hidden border border-line" title={`Foto timbangan ${label}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={`Foto timbangan ${label}`} className="h-full w-full object-cover" />
        </a>
      )}
      {canEdit && (
        <label className={`inline-flex cursor-pointer items-center gap-1 border border-line px-2 py-1 text-xs font-semibold hover:border-ocean-950 ${pending ? "opacity-60" : ""}`}>
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
          {url ? "Ganti foto" : "Foto timbangan"}
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={pending} aria-label={`Foto timbangan ${label}`}
            onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) send(await shrinkImage(f, { maxSide: 1280, maxBytes: 450_000 })); }} />
        </label>
      )}
      {canEdit && url && <button type="button" disabled={pending} onClick={() => send(null)} className="inline-flex items-center gap-1 text-xs text-mute hover:text-gold-ink" aria-label={`Hapus foto ${label}`}><X className="h-3.5 w-3.5" /> Hapus</button>}
      {err && <span className="text-xs text-gold-ink">{err}</span>}
    </span>
  );
}
