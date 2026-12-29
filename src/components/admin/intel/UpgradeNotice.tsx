export function UpgradeNotice({ file = "supabase/upgrade-2026-12-intel-2.sql" }: { file?: string }) {
  return (
    <div className="card border-l-4 border-l-gold-ink p-4 text-sm" data-upgrade-notice>
      <p className="font-semibold">Bagian ini perlu satu pembaruan database.</p>
      <p className="mt-1">Buka Supabase → SQL Editor → New query, tempelkan seluruh isi <code>{file}</code>, lalu klik Run. Pembaruan itu hanya menambah tabel baru; data yang ada tidak berubah.</p>
    </div>
  );
}
