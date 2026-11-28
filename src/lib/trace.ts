// Traceability for an order's documents: the lot of each line, the supplier certificates that cover those lots
// (as signed links restaurants can open without signing in), and the core temperatures.
import "server-only";
import type { Order } from "./types";
import type { Repo } from "./data/repo";
import { DOC_KIND_LABEL, orderTrace } from "./lots";
import { docHref } from "./docLink";
import { formatDate } from "./format";

export interface Trace {
  lines: Record<string, string | null>;
  docs: Array<{ id: string; label: string; href: string }>;
  temps: { packed: number | null; dispatch: number | null };
}

export async function invoiceTrace(order: Order, repo: Repo): Promise<Trace> {
  const [purchases, docs] = await Promise.all([repo.listPurchases({ date: order.delivery_date }), repo.listSupplierDocuments()]);
  const t = orderTrace(order, purchases, docs);
  return {
    lines: t.lines,
    docs: t.docs.map((d) => ({ id: d.id, label: `${DOC_KIND_LABEL[d.kind]}${d.number ? ` ${d.number}` : ""} · ${d.supplier}${d.valid_until ? ` · berlaku s.d. ${formatDate(d.valid_until, "short")} ${d.valid_until.slice(0, 4)}` : ""}`, href: docHref(d.id) })),
    temps: { packed: order.temp_packed ?? null, dispatch: order.temp_dispatch ?? null },
  };
}
