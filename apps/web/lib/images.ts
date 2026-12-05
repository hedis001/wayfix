import "server-only";
import { storage } from "@/lib/clients";
import { notFound } from "@/lib/api";

/** Streams a stored image. Screenshots can show personal data, so caches stay private. */
export async function imageResponse(key: string | null | undefined): Promise<Response> {
  if (!key) return notFound();
  const object = await storage.get(key);
  if (!object) return notFound();
  return new Response(new Uint8Array(object.body), {
    headers: {
      "Content-Type": object.contentType ?? "application/octet-stream",
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
