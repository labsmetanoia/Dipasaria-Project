// Netlify scheduled function (times in UTC): 12:45 UTC = 19:45 Jakarta, standing orders and weekly boxes for tomorrow,
// before the 20:00 cut-off. Calls the shop's own job route with CRON_SECRET (see cron-expire-unpaid.mts).
export const config = { schedule: "45 12 * * *" };

export default async function run(): Promise<Response> {
  const job = "standing-orders";
  const base = process.env.URL || process.env.NEXT_PUBLIC_SITE_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error(`[cron] ${job}: URL or CRON_SECRET missing`);
    return new Response("not configured", { status: 500 });
  }
  const res = await fetch(`${base}/api/cron/${job}`, { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(28_000) });
  const body = (await res.text()).slice(0, 500);
  console.log(`[cron] ${job}: ${res.status} ${body}`);
  return new Response(body, { status: res.ok ? 200 : 500 });
}
