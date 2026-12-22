import type { IntelDataClass } from "@/lib/types";
import { Badge } from "@/components/ui";
import { CLASS_LABEL } from "@/lib/intel/sources";

const CLASS_TONE: Record<IntelDataClass, "success" | "tide" | "warn" | "neutral" | "frozen"> = { internal: "success", official: "tide", observation: "neutral", estimate: "warn", projection: "frozen" };

export function ClassBadge({ c }: { c: IntelDataClass }) {
  return <Badge tone={CLASS_TONE[c]}>{CLASS_LABEL[c]}</Badge>;
}

export function StaleBadge({ stale }: { stale: boolean }) {
  return stale ? <Badge tone="coral">Basi</Badge> : null;
}

export function ConfidenceBadge({ c }: { c: "high" | "medium" | "low" }) {
  return <Badge tone={c === "high" ? "success" : c === "medium" ? "tide" : "neutral"}>Keyakinan {c === "high" ? "tinggi" : c === "medium" ? "sedang" : "rendah"}</Badge>;
}

export const formatValue = (v: number | null, unit: string) => (v === null ? "—" : unit === "Rp/kg" ? `Rp${Math.round(v).toLocaleString("id-ID")}/kg` : unit === "Rp" ? `Rp${Math.round(v).toLocaleString("id-ID")}` : unit === "kg" ? `${(v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 0 })} ton` : `${v.toLocaleString("id-ID")} ${unit}`);
