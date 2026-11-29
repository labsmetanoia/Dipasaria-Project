// The delivery report of a gift batch as CSV (semicolons: opens in columns in Indonesian Excel). For the company that
// sent it, or for the shop (owner and finance).
import { getCurrentAccount, getPrincipal } from "@/lib/auth";
import { can } from "@/lib/roles";
import { getRepo } from "@/lib/data";
import { reportRows, toCsv } from "@/lib/giftBatchView";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const got = await (await getRepo()).getGiftBatch((await params).id);
  if (!got) return new Response("Not found", { status: 404 });
  const me = await getPrincipal();
  const company = await getCurrentAccount();
  if (!(me && can(me.role, "customers")) && company?.id !== got.batch.account_id) return new Response("Not found", { status: 404 });
  return new Response("﻿" + toCsv(reportRows(got.orders)), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="laporan-${got.batch.code}.csv"`, "cache-control": "private, no-store" },
  });
}
