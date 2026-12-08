import type { Context } from "hono";
import { getEditorConfig, type EditorServerConfig } from "@/server/config";
import {
  decryptSession,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  verifySameOriginRequest,
  type EditorSessionPayload,
} from "@/server/session";

export interface AuthenticatedContext {
  config: EditorServerConfig;
  session: EditorSessionPayload;
}

export async function getOptionalSession(
  request: Request,
  config = getEditorConfig(),
): Promise<EditorSessionPayload | null> {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  const raw = cookies.get(SESSION_COOKIE_NAME);
  if (!raw) return null;
  const session = await decryptSession(raw, config.sessionSecret);
  if (!session) return null;
  if (session.user.login.toLowerCase() !== config.githubAllowedUser.toLowerCase()) {
    return null;
  }
  return session;
}

export async function requireEditorSession(
  c: Context,
  options: { checkOrigin?: boolean } = {},
): Promise<AuthenticatedContext | Response> {
  const config = getEditorConfig();
  if (options.checkOrigin) {
    const originCheck = verifySameOriginRequest(c.req.raw, config.editorOrigin);
    if (!originCheck.ok) {
      return c.json({ error: originCheck.reason }, 403);
    }
  }

  const session = await getOptionalSession(c.req.raw, config);
  if (!session) {
    return c.json({ error: "GitHubでサインインしてください。" }, 401);
  }
  return { config, session };
}
