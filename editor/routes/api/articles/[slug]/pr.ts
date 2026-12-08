import { defineHandler } from "void";
import { z } from "zod";
import { requireEditorSession } from "@/server/auth";
import { createOrUpdatePullRequest, GitHubApiError, validateSlug } from "@/server/github";

const prPayloadSchema = z.object({
  title: z.string().trim().min(1, "PRタイトルを入力してください。").max(160),
  body: z.string().max(10_000).optional().default(""),
  draft: z.boolean().optional().default(true),
});

export const POST = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = await requireEditorSession(c, { checkOrigin: true });
  if (auth instanceof Response) return auth;

  const rawSlug = c.req.param("slug");
  if (!rawSlug) {
    return c.json({ error: "スラッグが指定されていません。" }, 400);
  }

  let parsedBody: z.infer<typeof prPayloadSchema>;
  try {
    parsedBody = prPayloadSchema.parse(await c.req.json());
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : "不正な入力です。";
    return c.json({ error: message || "不正な入力です。" }, 400);
  }

  try {
    const slug = validateSlug(rawSlug);
    const result = await createOrUpdatePullRequest(auth.session.accessToken, auth.config, {
      slug,
      title: parsedBody.title,
      body: parsedBody.body,
      draft: parsedBody.draft,
    });
    return c.json(result);
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return c.json({ error: error.message }, error.status >= 400 ? (error.status as 400) : 500);
    }
    return c.json({ error: "Pull Requestの作成に失敗しました。" }, 500);
  }
});
