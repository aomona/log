import { defineHandler } from "void";
import { getEditorConfig, resolveRequestOrigin } from "@/server/config";
import { buildOAuthStateCookie, generateRandomState, isSecureRequest } from "@/server/session";

export const GET = defineHandler((c) => {
  const config = getEditorConfig();
  if (!config.oauthConfigured || !config.sessionSecretConfigured) {
    return c.redirect("/?authError=config", 302);
  }

  const origin = resolveRequestOrigin(c.req.url, config.editorOrigin);
  const redirectUri = `${origin}/api/auth/callback`;
  const state = generateRandomState();
  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", config.githubClientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("scope", "repo read:user");
  authorizeUrl.searchParams.set("state", state);

  c.header("Cache-Control", "no-store");
  c.header("Set-Cookie", buildOAuthStateCookie(state, isSecureRequest(c.req.url)));
  return c.redirect(authorizeUrl.toString(), 302);
});
