// Scheduled job: collect market-intelligence data (PIPP, PIHPS, SP2KP, NOAA, Comtrade), then check the price alerts. Each call runs as many small tasks as fit in
// about 9 seconds and reports how many are left; .github/workflows/intel.yml calls again until none are.
// "Authorization: Bearer $CRON_SECRET". ?force=1 repeats today's tasks. POST ?task=pipp:volume with PIPP's volume JSON as
// the body: that feed is too slow for a site request, so the GitHub workflow fetches it and hands it over.
import { NextResponse } from "next/server";
import { getRepo } from "@/lib/data";
import { ingestVolume, runIntel } from "@/lib/intel/run";
import { afterCollection } from "@/lib/intel/after";
import { reportError } from "@/lib/monitor";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const force = new URL(req.url).searchParams.get("force") === "1";
  try {
    const repo = await getRepo();
    const report = await runIntel(repo, { force });
    const failed = report.done.filter((d) => d.status === "error").length;
    try { await repo.recordJob("intel", `${report.date}: ${report.done.length} tugas dijalankan${failed ? `, ${failed} gagal` : ""}, ${report.remaining} tersisa`); } catch { /* informational */ }
    // once nothing is left to collect: check the owner's price alerts (and on Mondays send the weekly summary)
    const after = report.remaining === 0 ? await afterCollection(repo) : null;
    return NextResponse.json({ ...report, alerts: after?.alerts ? { checked: after.alerts.checked, fired: after.alerts.fired.length } : null });
  } catch (e) {
    await reportError("job", e, { path: "/api/cron/intel" });
    return NextResponse.json({ error: "intel run failed" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (new URL(req.url).searchParams.get("task") !== "pipp:volume") return NextResponse.json({ error: "unknown task" }, { status: 400 });
  const text = await req.text();
  if (text.length > 100_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  let json: unknown;
  try { json = JSON.parse(text); } catch { return NextResponse.json({ error: "not json" }, { status: 400 }); }
  try {
    return NextResponse.json(await ingestVolume(await getRepo(), json));
  } catch (e) {
    await reportError("job", e, { path: "/api/cron/intel" });
    return NextResponse.json({ error: "ingest failed" }, { status: 500 });
  }
}
