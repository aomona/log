import { defineHandler } from "void";
import { getEditorConfig, resolveRequestOrigin } from "@/server/config";
import { exchangeOAuthCode, fetchAuthenticatedUser } from "@/server/github";
import {
  buildClearOAuthStateCookie,
  buildSessionCookie,
  encryptSession,
  isSecureRequest,
  OAUTH_STATE_COOKIE_NAME,
  parseCookieHeader,
} from "@/server/session";

export const GET = defineHandler(async (c) => {
  const config = getEditorConfig();
  const secure = isSecureRequest(c.req.url);
  c.header("Cache-Control", "no-store");

  if (!config.oauthConfigured || !config.sessionSecretConfigured) {
    return c.redirect("/?authError=config", 302);
  }

  const url = new URL(c.req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const cookies = parseCookieHeader(c.req.raw.headers.get("cookie"));
  const expectedState = cookies.get(OAUTH_STATE_COOKIE_NAME);

  const clearStateHeader = buildClearOAuthStateCookie(secure);

  if (oauthError) {
    c.header("Set-Cookie", clearStateHeader);
    return c.redirect("/?authError=denied", 302);
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    c.header("Set-Cookie", clearStateHeader);
    return c.redirect("/?authError=state", 302);
  }

  try {
    const origin = resolveRequestOrigin(c.req.url, config.editorOrigin);
    const redirectUri = `${origin}/api/auth/callback`;
    const accessToken = await exchangeOAuthCode({
      code,
      redirectUri,
      clientId: config.githubClientId,
      clientSecret: config.githubClientSecret,
    });
    const user = await fetchAuthenticatedUser(accessToken);

    if (user.login.toLowerCase() !== config.githubAllowedUser.toLowerCase()) {
      c.header("Set-Cookie", clearStateHeader);
      return c.redirect("/?authError=forbidden", 302);
    }

    const encrypted = await encryptSession({ accessToken, user }, config.sessionSecret);
    const headers = new Headers({
      Location: "/",
      "Cache-Control": "no-store",
    });
    headers.append("Set-Cookie", clearStateHeader);
    headers.append("Set-Cookie", buildSessionCookie(encrypted, secure));
    return new Response(null, { status: 302, headers });
  } catch {
    c.header("Set-Cookie", clearStateHeader);
    return c.redirect("/?authError=exchange", 302);
  }
});
