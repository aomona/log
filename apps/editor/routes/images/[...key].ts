import { defineHandler } from "void";
import { storage } from "void/storage";
import { inferSafeImageContentType, isValidImageObjectKey } from "@/server/images";

export const GET = defineHandler(async (c) => {
  const rawKey = c.req.param("key");
  if (!rawKey) {
    return c.notFound();
  }

  let key: string;
  try {
    key = decodeURIComponent(rawKey).replace(/^\/+/, "");
  } catch {
    return c.notFound();
  }

  if (!isValidImageObjectKey(key)) {
    return c.notFound();
  }

  const object = await storage.get(key);
  if (!object) {
    return c.notFound();
  }

  const ifNoneMatch = c.req.header("if-none-match");
  if (ifNoneMatch && object.httpEtag && ifNoneMatch === object.httpEtag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: object.httpEtag,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  const headers = new Headers();
  headers.set("Content-Type", inferSafeImageContentType(key, object.httpMetadata?.contentType));
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Disposition", "inline");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  if (object.httpEtag) {
    headers.set("ETag", object.httpEtag);
  }

  return new Response(object.body, { status: 200, headers });
});
