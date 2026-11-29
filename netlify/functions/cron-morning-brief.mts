// Netlify scheduled function (times in UTC): 19:00 UTC = 02:00 Jakarta, the owner's morning brief before the auction.
// Calls the shop's own job route with CRON_SECRET (see cron-expire-unpaid.mts).
export const config = { schedule: "0 19 * * *" };

export default async function run(): Promise<Response> {
  const job = "morning-brief";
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
