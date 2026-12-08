import { defineHandler } from "void";
import { requireEditorSession } from "@/server/auth";
import { getArticleDetail, GitHubApiError } from "@/server/github";

export const GET = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = await requireEditorSession(c);
  if (auth instanceof Response) return auth;

  const slug = c.req.param("slug");
  if (!slug) {
    return c.json({ error: "スラッグが指定されていません。" }, 400);
  }

  try {
    const article = await getArticleDetail(auth.session.accessToken, auth.config, slug);
    if (!article) {
      return c.json({ error: "記事が見つかりませんでした。" }, 404);
    }
    return c.json({ article });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return c.json({ error: error.message }, error.status >= 400 ? (error.status as 400) : 500);
    }
    return c.json({ error: "記事の取得に失敗しました。" }, 500);
  }
});
