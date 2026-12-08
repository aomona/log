import { defineHandler } from "void";
import { z } from "zod";
import { requireEditorSession } from "@/server/auth";
import { generateCommitMessage } from "@/server/commitMessage";
import {
  articleBranchName,
  articleFilePath,
  getFileContentOrNull,
  GitHubApiError,
  validateSlug,
} from "@/server/github";

const commitMessageSchema = z.object({
  markdown: z.string().min(1),
  title: z.string().optional().default(""),
  model: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9._:/-]+$/, "モデル名の形式が不正です。")
    .optional(),
});

export const POST = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = await requireEditorSession(c, { checkOrigin: true });
  if (auth instanceof Response) return auth;

  const rawSlug = c.req.param("slug");
  if (!rawSlug) {
    return c.json({ error: "スラッグが指定されていません。" }, 400);
  }

  let parsedBody: z.infer<typeof commitMessageSchema>;
  try {
    parsedBody = commitMessageSchema.parse(await c.req.json());
  } catch {
    return c.json({ error: "本文を指定してください。" }, 400);
  }

  try {
    const slug = validateSlug(rawSlug);
    const branch = articleBranchName(slug);
    const filePath = articleFilePath(auth.config.githubArticlesDir, slug);
    const previousFile =
      (await getFileContentOrNull(auth.session.accessToken, auth.config, filePath, branch)) ??
      (await getFileContentOrNull(
        auth.session.accessToken,
        auth.config,
        filePath,
        auth.config.githubDefaultBranch,
      ));

    const result = await generateCommitMessage(
      {
        slug,
        title: parsedBody.title,
        previousMarkdown: previousFile?.content ?? null,
        nextMarkdown: parsedBody.markdown,
        isNewArticle: !previousFile,
      },
      {
        provider: auth.config.llmProvider,
        apiKey: auth.config.llmApiKey,
        model: parsedBody.model || auth.config.llmModel,
        baseUrl: auth.config.llmBaseUrl || undefined,
      },
    );

    return c.json(result);
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return c.json({ error: error.message }, error.status >= 400 ? (error.status as 400) : 500);
    }
    return c.json({ error: "コミットメッセージの生成に失敗しました。" }, 500);
  }
});
