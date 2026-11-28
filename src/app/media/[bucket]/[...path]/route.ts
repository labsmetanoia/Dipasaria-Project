// Demo mode only: lot photos kept in memory. In production they are served by Supabase Storage directly.
import { memoryFile } from "@/lib/media";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ bucket: string; path: string[] }> }) {
  const { bucket, path } = await params;
  if (bucket !== "lot-photos") return new Response("Not found", { status: 404 });
  const f = memoryFile("lot-photos", path.join("/"));
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(f.bytes), { headers: { "content-type": f.mime, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}
