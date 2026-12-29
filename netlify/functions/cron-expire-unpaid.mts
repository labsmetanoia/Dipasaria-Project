// Netlify scheduled function (times in UTC): every 20 minutes, cancel unpaid orders past their deadline, check open
// QR codes with Midtrans and send pending WhatsApp messages. It calls the shop's own job route with CRON_SECRET,
// exactly as the server's cron container does (deploy/crontab).
// Every 20 minutes, not 10: each run wakes two server functions, and server time is the largest cost on the free plan.
// Payment reminders look 30 minutes ahead, and the shop also runs this on checkout and back-office visits.
export const config = { schedule: "*/20 * * * *" };

export default async function run(): Promise<Response> {
  return callJob("expire-unpaid");
}

async function callJob(job: string): Promise<Response> {
  const base = process.env.URL || process.env.NEXT_PUBLIC_SITE_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error(`[cron] ${job}: URL or CRON_SECRET missing`);
    return new Response("not configured", { status: 500 });
  }
  // scheduled functions may run for 30 seconds
  const res = await fetch(`${base}/api/cron/${job}`, { headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(28_000) });
  const body = (await res.text()).slice(0, 500);
  console.log(`[cron] ${job}: ${res.status} ${body}`);
  return new Response(body, { status: res.ok ? 200 : 500 });
}
