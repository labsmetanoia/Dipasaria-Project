// File storage for lot photos (public) and supplier documents (private). Supabase Storage in production (buckets
// "lot-photos" and "documents", created by schema.sql); in demo mode, memory, served by /media/... and /dokumen/....
import "server-only";
import { isSupabaseConfigured } from "./data";

export type Bucket = "lot-photos" | "documents";
type Mem = Map<string, { bytes: Uint8Array; mime: string }>;
const mem = ((globalThis as typeof globalThis & { __dpMedia?: Mem }).__dpMedia ??= new Map());

async function storage() {
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }).storage;
}

/** Store a file; returns its path, and its public address for the public bucket. */
export async function putFile(bucket: Bucket, path: string, bytes: Uint8Array, mime: string): Promise<{ path: string; url: string | null }> {
  if (!isSupabaseConfigured()) {
    mem.set(`${bucket}/${path}`, { bytes, mime });
    return { path, url: bucket === "lot-photos" ? `/media/${bucket}/${path}` : null };
  }
  const st = await storage();
  const { error } = await st.from(bucket).upload(path, bytes, { contentType: mime, upsert: false, cacheControl: "31536000" });
  if (error) throw new Error(`Penyimpanan file gagal: ${error.message}`);
  return { path, url: bucket === "lot-photos" ? st.from(bucket).getPublicUrl(path).data.publicUrl : null };
}

export async function removeFile(bucket: Bucket, path: string): Promise<void> {
  if (!isSupabaseConfigured()) { mem.delete(`${bucket}/${path}`); return; }
  await (await storage()).from(bucket).remove([path]);
}

/** Demo mode: the stored bytes (null in production, where Supabase serves files). */
export function memoryFile(bucket: Bucket, path: string): { bytes: Uint8Array; mime: string } | null {
  return isSupabaseConfigured() ? null : mem.get(`${bucket}/${path}`) ?? null;
}

/** A private document's address for a few minutes (production), for a redirect from a signed link. */
export async function signedFileUrl(bucket: Bucket, path: string, seconds = 300): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await (await storage()).from(bucket).createSignedUrl(path, seconds);
  return error ? null : data.signedUrl;
}
