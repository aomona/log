import { defineHandler } from "void";
import { requireEditorSession } from "@/server/auth";
import { GitHubApiError, listArticles } from "@/server/github";

export const GET = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = await requireEditorSession(c);
  if (auth instanceof Response) return auth;

  try {
    const articles = await listArticles(auth.session.accessToken, auth.config);
    return c.json({ articles });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return c.json({ error: error.message }, error.status >= 400 ? (error.status as 400) : 500);
    }
    return c.json({ error: "記事一覧の取得に失敗しました。" }, 500);
  }
});
