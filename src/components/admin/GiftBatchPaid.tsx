"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { markGiftBatchPaidAction } from "@/actions/giftBatch";

/** One transfer for the whole batch: mark every order in it paid at once. */
export function GiftBatchPaid({ id, count }: { id: string; count: number }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-3 bg-sand-50 px-4 py-3 text-sm">
      <span>{count} pesanan dalam kiriman ini belum lunas. Bila transfer untuk seluruh kiriman sudah masuk:</span>
      <button type="button" disabled={pending} onClick={() => { if (confirm("Tandai semua pesanan dalam kiriman ini lunas?")) start(async () => { const r = await markGiftBatchPaidAction(id); setMsg(r.ok ? `${r.data} pesanan ditandai lunas.` : r.error); router.refresh(); }); }} className="btn-primary text-sm">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Tandai semua lunas"}</button>
      {msg && <span role="status">{msg}</span>}
    </div>
  );
}
