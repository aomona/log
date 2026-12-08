import { defineHandler } from "void";
import { storage } from "void/storage";
import { requireEditorSession } from "@/server/auth";
import { resolveRequestOrigin } from "@/server/config";
import {
  inferSafeImageContentType,
  resolvePublicImageUrl,
  sanitizeImageSlug,
} from "@/server/images";
import type { UploadedImageInfo } from "@/types/editor";

export const GET = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = await requireEditorSession(c);
  if (auth instanceof Response) return auth;

  const url = new URL(c.req.url);
  const slugParam = url.searchParams.get("slug");
  const prefix = slugParam ? `articles/${sanitizeImageSlug(slugParam)}/` : "articles/";

  const listed = await storage.list({ prefix, limit: 30 });
  const requestOrigin = resolveRequestOrigin(c.req.url, auth.config.editorOrigin);

  const images: UploadedImageInfo[] = listed.objects
    .sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime())
    .map((obj) => ({
      key: obj.key,
      url: resolvePublicImageUrl({
        key: obj.key,
        r2PublicUrl: auth.config.r2PublicUrl,
        requestOrigin,
      }),
      contentType: inferSafeImageContentType(obj.key, obj.httpMetadata?.contentType),
      size: obj.size,
      alt: obj.customMetadata?.alt || "",
      uploadedAt: obj.uploaded.toISOString(),
    }));

  return c.json({ images });
});
