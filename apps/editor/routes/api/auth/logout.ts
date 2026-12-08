import { defineHandler } from "void";
import { getEditorConfig } from "@/server/config";
import {
  buildClearSessionCookie,
  isSecureRequest,
  verifySameOriginRequest,
} from "@/server/session";

export const POST = defineHandler((c) => {
  const config = getEditorConfig();
  const originCheck = verifySameOriginRequest(c.req.raw, config.editorOrigin);
  if (!originCheck.ok) {
    return c.json({ error: originCheck.reason }, 403);
  }

  c.header("Cache-Control", "no-store");
  c.header("Set-Cookie", buildClearSessionCookie(isSecureRequest(c.req.url)));
  return c.json({ ok: true });
});
