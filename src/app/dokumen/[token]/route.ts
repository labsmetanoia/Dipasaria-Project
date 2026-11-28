// A supplier document opened from its signed link (invoices, the back-office). Production: a redirect to a
// five-minute signed address in Supabase Storage. Demo mode: the file from memory.
import { getRepo } from "@/lib/data";
import { verifyDocToken } from "@/lib/docLink";
import { memoryFile, signedFileUrl } from "@/lib/media";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = verifyDocToken(token);
  const doc = id ? await (await getRepo()).getSupplierDocument(id) : null;
  if (!doc) return new Response("Tautan dokumen tidak berlaku.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const signed = await signedFileUrl("documents", doc.file_path);
  if (signed) return Response.redirect(signed, 302);
  const f = memoryFile("documents", doc.file_path);
  if (!f) return new Response("Dokumen tidak ditemukan.", { status: 404 });
  const name = (doc.file_name || "dokumen").replace(/[^\w.\- ]/g, "_");
  return new Response(Buffer.from(f.bytes), { headers: { "content-type": doc.mime, "content-disposition": `inline; filename="${name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
