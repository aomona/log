import { defineHandler } from "void";
import { storage } from "void/storage";
import { requireEditorSession } from "@/server/auth";
import { resolveRequestOrigin } from "@/server/config";
import {
  buildImageObjectKey,
  deriveAltFromFilename,
  resolvePublicImageUrl,
  validateImageUpload,
} from "@/server/images";
import type { UploadedImageInfo } from "@/types/editor";

export const POST = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = await requireEditorSession(c, { checkOrigin: true });
  if (auth instanceof Response) return auth;

  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ error: "multipart/form-data 形式で画像を送信してください。" }, 400);
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return c.json({ error: "画像ファイルが選択されていません。" }, 400);
  }

  const rawSlug = formData.get("slug");
  const slug = typeof rawSlug === "string" ? rawSlug : undefined;
  const rawAlt = formData.get("alt");
  const alt =
    (typeof rawAlt === "string" ? rawAlt.trim() : "") || deriveAltFromFilename(fileEntry.name);

  try {
    const buffer = await fileEntry.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const validated = validateImageUpload({
      declaredType: fileEntry.type,
      size: bytes.byteLength,
      bytes,
    });

    const key = buildImageObjectKey({
      slug,
      extension: validated.extension,
    });

    await storage.put(key, buffer, {
      httpMetadata: {
        contentType: validated.contentType,
        cacheControl: "public, max-age=31536000, immutable",
      },
      customMetadata: {
        uploadedBy: auth.session.user.login,
        originalName: fileEntry.name.slice(0, 120),
        alt: alt.slice(0, 120),
      },
    });

    const requestOrigin = resolveRequestOrigin(c.req.url, auth.config.editorOrigin);
    const url = resolvePublicImageUrl({
      key,
      r2PublicUrl: auth.config.r2PublicUrl,
      requestOrigin,
    });

    const payload: UploadedImageInfo = {
      key,
      url,
      contentType: validated.contentType,
      size: bytes.byteLength,
      alt,
      uploadedAt: new Date().toISOString(),
    };
    return c.json(payload, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "画像のアップロードに失敗しました。";
    return c.json({ error: message }, 400);
  }
});
