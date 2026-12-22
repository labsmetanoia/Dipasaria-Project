"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { runIntelNowAction } from "@/actions/intel";

export function RunNow() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const run = () => start(async () => {
    const r = await runIntelNowAction();
    if (!r.ok) { setMsg(r.error); return; }
    const failed = r.data.done.filter((d) => d.status === "error").length;
    setMsg(r.data.done.length === 0 && r.data.remaining === 0 ? "Semua tugas hari ini sudah selesai." : `${r.data.done.length} tugas dijalankan${failed ? `, ${failed} gagal` : ""}. ${r.data.remaining ? `${r.data.remaining} tersisa: tekan lagi untuk melanjutkan.` : "Semua tugas hari ini selesai."}`);
    router.refresh();
  });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={run} disabled={pending} className="btn-secondary py-2">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Ambil data sekarang</button>
      {msg && <p role="status" className="text-sm text-mute">{msg}</p>}
    </div>
  );
}
