import type {
  ArticleDetail,
  ArticleSummary,
  CommitMessageResult,
  PullRequestInfo,
  SaveDraftResponse,
} from "@/types/editor";

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `リクエストに失敗しました (${response.status})`);
  }
  return data;
}

export async function fetchArticlesList(): Promise<ArticleSummary[]> {
  const response = await fetch("/api/articles", { credentials: "same-origin" });
  const data = await parseJsonResponse<{ articles: ArticleSummary[] }>(response);
  return data.articles;
}

export async function fetchArticleDetail(slug: string): Promise<ArticleDetail> {
  const response = await fetch(`/api/articles/${encodeURIComponent(slug)}`, {
    credentials: "same-origin",
  });
  const data = await parseJsonResponse<{ article: ArticleDetail }>(response);
  return data.article;
}

export async function saveArticleDraft(
  slug: string,
  payload: { markdown: string; title: string; customCommitMessage?: string; model?: string },
): Promise<SaveDraftResponse> {
  const response = await fetch(`/api/articles/${encodeURIComponent(slug)}/draft`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<SaveDraftResponse>(response);
}

export async function generateDraftCommitMessage(
  slug: string,
  payload: { markdown: string; title: string; model?: string },
): Promise<CommitMessageResult> {
  const response = await fetch(`/api/articles/${encodeURIComponent(slug)}/commit-message`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<CommitMessageResult>(response);
}

export async function submitArticlePullRequest(
  slug: string,
  payload: { title: string; body: string; draft: boolean },
): Promise<{ pr: PullRequestInfo; created: boolean }> {
  const response = await fetch(`/api/articles/${encodeURIComponent(slug)}/pr`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ pr: PullRequestInfo; created: boolean }>(response);
}

export async function logoutEditor(): Promise<void> {
  const response = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });
  await parseJsonResponse<{ ok: boolean }>(response);
}
