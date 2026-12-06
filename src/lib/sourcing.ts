// Chef's sourcing desk: a restaurant asks for a species or size outside the range ("kerapu macan 2 kg, 3 ekor, Jumat"),
// and the owner answers the same day: an offer with a price, or a plain no. Answers show on the restaurant's account
// page, and the back-office gives a WhatsApp link to send the same answer.
import type { SourcingRequest, SourcingStatus } from "./types";
import { addDays } from "./format";

export const SOURCING_STATUS_LABEL: Record<SourcingStatus, string> = { open: "Menunggu jawaban", offered: "Bisa dicarikan", declined: "Tidak tersedia", closed: "Selesai" };
export const SOURCING_STATUS_LABEL_EN: Record<SourcingStatus, string> = { open: "Waiting for an answer", offered: "We can source it", declined: "Not available", closed: "Done" };
/** How far ahead a request may ask for delivery. */
export const SOURCING_MAX_DAYS = 60;

export type SourcingInput = Pick<SourcingRequest, "item" | "qty" | "needed_by" | "note">;

export function cleanSourcing(raw: Partial<Record<keyof SourcingInput, unknown>>): SourcingInput {
  const d = String(raw.needed_by ?? "").trim();
  return { item: String(raw.item ?? "").trim(), qty: String(raw.qty ?? "").trim(), needed_by: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null, note: String(raw.note ?? "").trim() };
}

/** Validation of a restaurant's request (null = fine). */
export function sourcingError(r: SourcingInput, today: string): string | null {
  if (r.item.length < 3 || r.item.length > 200) return "Tulis jenis dan ukuran yang dicari (3–200 karakter).";
  if (r.qty.length > 60) return "Jumlah maksimal 60 karakter.";
  if (r.note.length > 300) return "Catatan maksimal 300 karakter.";
  if (r.needed_by && (r.needed_by <= today || r.needed_by > addDays(today, SOURCING_MAX_DAYS))) return `Tanggal dibutuhkan paling cepat besok dan paling lambat ${SOURCING_MAX_DAYS} hari lagi.`;
  return null;
}

/** Validation of the owner's answer (null = fine). An offer or a refusal always says something. */
export function answerError(status: string, reply: string): string | null {
  if (!["offered", "declined", "closed"].includes(status)) return "Status jawaban tidak dikenal.";
  if (reply.length > 500) return "Jawaban maksimal 500 karakter.";
  if (status !== "closed" && reply.trim().length < 3) return "Tulis jawabannya: harga dan tanggal, atau alasan tidak tersedia.";
  return null;
}
