import { defineHandler } from "void";
import { z } from "zod";
import { requireEditorSession } from "@/server/auth";
import { generateCommitMessage } from "@/server/commitMessage";
import {
  articleBranchName,
  articleFilePath,
  commitArticleToBranch,
  ensureArticleBranch,
  findOpenPullRequestForBranch,
  getFileContentOrNull,
  GitHubApiError,
  listFileCommits,
  validateSlug,
} from "@/server/github";
import type { CommitMessageResult, SaveDraftResponse } from "@/types/editor";

const modelNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[A-Za-z0-9._:/-]+$/, "モデル名の形式が不正です。")
  .optional();

const draftPayloadSchema = z.object({
  markdown: z.string().min(1, "本文が空です。"),
  title: z.string().optional().default(""),
  customCommitMessage: z.string().trim().max(120).optional(),
  model: modelNameSchema,
});

export const POST = defineHandler(async (c) => {
  c.header("Cache-Control", "no-store");
  const auth = await requireEditorSession(c, { checkOrigin: true });
  if (auth instanceof Response) return auth;

  const rawSlug = c.req.param("slug");
  if (!rawSlug) {
    return c.json({ error: "スラッグが指定されていません。" }, 400);
  }

  let parsedBody: z.infer<typeof draftPayloadSchema>;
  try {
    parsedBody = draftPayloadSchema.parse(await c.req.json());
  } catch (error) {
    const message =
      error instanceof z.ZodError ? error.issues[0]?.message : "不正なリクエストです。";
    return c.json({ error: message || "不正なリクエストです。" }, 400);
  }

  try {
    const slug = validateSlug(rawSlug);
    const branch = articleBranchName(slug);
    const filePath = articleFilePath(auth.config.githubArticlesDir, slug);

    const branchResult = await ensureArticleBranch(auth.session.accessToken, auth.config, slug);
    const previousFile =
      (await getFileContentOrNull(auth.session.accessToken, auth.config, filePath, branch)) ??
      (await getFileContentOrNull(
        auth.session.accessToken,
        auth.config,
        filePath,
        auth.config.githubDefaultBranch,
      ));

    let commitMessage: CommitMessageResult;
    if (parsedBody.customCommitMessage) {
      commitMessage = {
        message: parsedBody.customCommitMessage,
        source: "fallback",
      };
    } else {
      commitMessage = await generateCommitMessage(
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
    }

    const committed = await commitArticleToBranch(auth.session.accessToken, auth.config, {
      slug,
      branch: branchResult.branch,
      markdown: parsedBody.markdown,
      message: commitMessage.message,
    });

    const [commits, pr] = await Promise.all([
      listFileCommits(auth.session.accessToken, auth.config, branchResult.branch, filePath),
      findOpenPullRequestForBranch(auth.session.accessToken, auth.config, branchResult.branch),
    ]);

    const response: SaveDraftResponse = {
      slug,
      branch: branchResult.branch,
      createdBranch: branchResult.created,
      filePath: committed.filePath,
      fileSha: committed.fileSha,
      commitSha: committed.commitSha,
      commitUrl: committed.commitUrl,
      commitMessage,
      commits,
      pr,
    };

    return c.json(response);
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return c.json({ error: error.message }, error.status >= 400 ? (error.status as 400) : 500);
    }
    return c.json({ error: "下書きのコミットに失敗しました。" }, 500);
  }
});
