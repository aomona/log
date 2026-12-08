export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MiB

const MIME_TO_EXT = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
  ["image/gif", "gif"],
]);

const EXT_TO_MIME = new Map<string, string>([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["gif", "image/gif"],
]);

const SAFE_KEY_PATTERN = /^articles\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9][a-z0-9._-]{0,120}$/;

export interface ImageUploadValidationResult {
  contentType: string;
  extension: string;
}

export function detectImageTypeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // GIF: GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  // AVIF: ....ftypavif / ....ftypavis
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69 &&
    (bytes[11] === 0x66 || bytes[11] === 0x73)
  ) {
    return "image/avif";
  }
  return null;
}

export function validateImageUpload(params: {
  declaredType: string;
  size: number;
  bytes: Uint8Array;
}): ImageUploadValidationResult {
  if (params.size <= 0) {
    throw new Error("空のファイルはアップロードできません。");
  }
  if (params.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error("画像サイズは 10MB 以下にしてください。");
  }

  const detected = detectImageTypeFromBytes(params.bytes);
  const declared = params.declaredType.toLowerCase().split(";")[0]?.trim() ?? "";

  const resolvedType = detected || (MIME_TO_EXT.has(declared) ? declared : "");
  const extension = MIME_TO_EXT.get(resolvedType);
  if (!resolvedType || !extension) {
    throw new Error("対応している画像形式は PNG / JPEG / WebP / AVIF / GIF のみです。");
  }

  return { contentType: resolvedType, extension };
}

export function sanitizeImageSlug(rawSlug: string | null | undefined): string {
  const cleaned = (rawSlug ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
  return cleaned || "misc";
}

export function buildImageObjectKey(params: {
  slug?: string | null;
  extension: string;
  now?: Date;
  randomId?: string;
}): string {
  const slug = sanitizeImageSlug(params.slug);
  const date = params.now ?? new Date();
  const ymd = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const random =
    params.randomId ||
    Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  return `articles/${slug}/${ymd}-${random}.${params.extension}`;
}

export function isValidImageObjectKey(key: string): boolean {
  return SAFE_KEY_PATTERN.test(key) && !key.includes("..");
}

export function resolvePublicImageUrl(params: {
  key: string;
  r2PublicUrl: string;
  requestOrigin: string;
}): string {
  if (params.r2PublicUrl) {
    return `${params.r2PublicUrl.replace(/\/+$/, "")}/${params.key}`;
  }
  return `${params.requestOrigin.replace(/\/+$/, "")}/images/${params.key}`;
}

export function inferSafeImageContentType(key: string, storedContentType?: string): string {
  if (storedContentType && MIME_TO_EXT.has(storedContentType.toLowerCase())) {
    return storedContentType.toLowerCase();
  }
  const ext = key.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME.get(ext) ?? "application/octet-stream";
}

export function deriveAltFromFilename(filename: string | null | undefined): string {
  if (!filename) return "";
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim()
    .slice(0, 120);
}
