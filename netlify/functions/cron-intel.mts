// Netlify scheduled function (times in UTC): every 15 minutes from 11:00 to 14:45 UTC = 18:00 to 21:45 Jakarta, after
// the day's landings and market surveys are in. Each run calls the shop's intel job route while time allows (a
// scheduled function may run 30 seconds; a route call at most ~10). Tasks done today are skipped, so later runs only
// pick up what is left or failed. The first run of the evening also fetches PIPP's monthly landing volume and value,
// which takes ~17 seconds (too long for a site request), and hands the JSON to the route to check and save.
export const config = { schedule: "*/15 11-14 * * *" };

const VOLUME_URL = "https://pipp.kkp.go.id/beranda/volume-dan-nilai-perdaratan-ikan?showDataBy=Bulanan";

export default async function run(): Promise<Response> {
  const base = process.env.URL || process.env.NEXT_PUBLIC_SITE_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error("[cron] intel: URL or CRON_SECRET missing");
    return new Response("not configured", { status: 500 });
  }
  const started = Date.now();
  const auth = { authorization: `Bearer ${secret}` };
  const now = new Date();
  if (now.getUTCHours() === 11 && now.getUTCMinutes() < 15) {
    try {
      const v = await fetch(VOLUME_URL, { signal: AbortSignal.timeout(20_000) });
      if (v.ok) {
        const res = await fetch(`${base}/api/cron/intel?task=pipp:volume`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: await v.text(), signal: AbortSignal.timeout(8_000) });
        console.log(`[cron] intel volume: ${res.status} ${(await res.text()).slice(0, 200)}`);
      } else console.error(`[cron] intel volume: PIPP answered ${v.status}`);
    } catch (e) {
      console.error("[cron] intel volume:", e instanceof Error ? e.message : e);
    }
  }
  let last = "";
  while (Date.now() - started < 18_000) {
    const res = await fetch(`${base}/api/cron/intel`, { headers: auth, signal: AbortSignal.timeout(11_000) });
    last = (await res.text()).slice(0, 400);
    if (!res.ok) { console.error(`[cron] intel: ${res.status} ${last}`); return new Response(last, { status: 500 }); }
    let remaining = 0;
    try { remaining = Number(JSON.parse(last).remaining) || 0; } catch { break; }
    if (remaining === 0) break;
  }
  console.log(`[cron] intel: ${last}`);
  return new Response(last, { status: 200 });
}
