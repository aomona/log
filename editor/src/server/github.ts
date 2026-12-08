import type {
  ArticleDetail,
  ArticleSummary,
  CommitSummary,
  EditorUser,
  PullRequestInfo,
} from "@/types/editor";
import type { EditorServerConfig } from "@/server/config";

const GITHUB_API_BASE = "https://api.github.com";
const USER_AGENT = "log-editor-app";
export const ARTICLE_BRANCH_PREFIX = "article/";
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class GitHubApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GitHubApiError";
    this.status = status;
  }
}

export function validateSlug(rawSlug: string): string {
  const slug = rawSlug.trim().toLowerCase();
  if (!slug || slug.length > 80 || !SLUG_PATTERN.test(slug)) {
    throw new GitHubApiError(
      400,
      "スラッグは半角英小文字・数字・ハイフンのみ（例: my-first-note）で指定してください。",
    );
  }
  return slug;
}

export function articleBranchName(slug: string): string {
  return `${ARTICLE_BRANCH_PREFIX}${validateSlug(slug)}`;
}

export function articleFilePath(articlesDir: string, slug: string): string {
  const normalizedDir = articlesDir.replace(/^\/+|\/+$/g, "");
  return `${normalizedDir}/${validateSlug(slug)}.md`;
}

export function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function decodeUtf8Base64(base64: string): string {
  const cleaned = base64.replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function encodePathSegments(path: string): string {
  return path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function githubFetch<T>(
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; data: T }> {
  const response = await fetch(`${GITHUB_API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": USER_AGENT,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!response.ok) {
    const message =
      typeof parsed === "object" &&
      parsed !== null &&
      "message" in parsed &&
      typeof parsed.message === "string"
        ? parsed.message
        : `GitHub API error (${response.status})`;
    throw new GitHubApiError(response.status, message);
  }

  return { status: response.status, data: parsed as T };
}

export async function exchangeOAuthCode(params: {
  code: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<string> {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      code: params.code,
      redirect_uri: params.redirectUri,
    }),
  });

  const data = (await response.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    throw new GitHubApiError(
      401,
      data.error_description || data.error || "GitHub OAuthトークンの取得に失敗しました。",
    );
  }
  return data.access_token;
}

interface GitHubUserResponse {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

export async function fetchAuthenticatedUser(token: string): Promise<EditorUser> {
  const { data } = await githubFetch<GitHubUserResponse>(token, "/user");
  return {
    login: data.login,
    name: data.name || data.login,
    avatarUrl: data.avatar_url,
    htmlUrl: data.html_url,
  };
}

interface GitHubContentItem {
  type: string;
  name: string;
  path: string;
  sha: string;
  content?: string;
  encoding?: string;
}

interface GitHubRefItem {
  ref: string;
  object: { sha: string };
}

interface GitHubPullResponse {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: "open" | "closed";
  draft: boolean;
  head: { ref: string };
  base: { ref: string };
  updated_at: string;
}

interface GitHubCommitItem {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { name: string; date: string } | null;
  };
}

function mapPullRequest(pr: GitHubPullResponse): PullRequestInfo {
  return {
    number: pr.number,
    title: pr.title,
    body: pr.body ?? "",
    url: pr.html_url,
    state: pr.state,
    draft: Boolean(pr.draft),
    head: pr.head.ref,
    base: pr.base.ref,
    updatedAt: pr.updated_at,
  };
}

function mapCommit(item: GitHubCommitItem): CommitSummary {
  return {
    sha: item.sha,
    shortSha: item.sha.slice(0, 7),
    message: item.commit.message.split("\n")[0] ?? "",
    author: item.commit.author?.name ?? "Unknown",
    date: item.commit.author?.date ?? "",
    url: item.html_url,
  };
}

async function getRefOrNull(
  token: string,
  config: EditorServerConfig,
  refPath: string,
): Promise<GitHubRefItem | null> {
  try {
    const { data } = await githubFetch<GitHubRefItem>(
      token,
      `/repos/${config.githubOwner}/${config.githubRepo}/git/ref/${encodePathSegments(refPath)}`,
    );
    return data;
  } catch (error) {
    if (error instanceof GitHubApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function getFileContentOrNull(
  token: string,
  config: EditorServerConfig,
  filePath: string,
  branch: string,
): Promise<{ content: string; sha: string } | null> {
  try {
    const { data } = await githubFetch<GitHubContentItem>(
      token,
      `/repos/${config.githubOwner}/${config.githubRepo}/contents/${encodePathSegments(filePath)}?ref=${encodeURIComponent(branch)}`,
    );
    if (data.type !== "file" || typeof data.content !== "string") {
      return null;
    }
    return {
      content: decodeUtf8Base64(data.content),
      sha: data.sha,
    };
  } catch (error) {
    if (error instanceof GitHubApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function findOpenPullRequestForBranch(
  token: string,
  config: EditorServerConfig,
  branch: string,
): Promise<PullRequestInfo | null> {
  const head = `${config.githubOwner}:${branch}`;
  const { data } = await githubFetch<GitHubPullResponse[]>(
    token,
    `/repos/${config.githubOwner}/${config.githubRepo}/pulls?state=open&head=${encodeURIComponent(head)}&base=${encodeURIComponent(config.githubDefaultBranch)}`,
  );
  return data[0] ? mapPullRequest(data[0]) : null;
}

export async function listFileCommits(
  token: string,
  config: EditorServerConfig,
  branch: string,
  filePath: string,
): Promise<CommitSummary[]> {
  try {
    const { data } = await githubFetch<GitHubCommitItem[]>(
      token,
      `/repos/${config.githubOwner}/${config.githubRepo}/commits?sha=${encodeURIComponent(branch)}&path=${encodeURIComponent(filePath)}&per_page=10`,
    );
    return data.map(mapCommit);
  } catch (error) {
    if (error instanceof GitHubApiError && (error.status === 404 || error.status === 409)) {
      return [];
    }
    throw error;
  }
}

export async function listArticles(
  token: string,
  config: EditorServerConfig,
): Promise<ArticleSummary[]> {
  const repoPath = `/repos/${config.githubOwner}/${config.githubRepo}`;
  const [defaultDirResult, refsResult, prsResult] = await Promise.all([
    githubFetch<GitHubContentItem[]>(
      token,
      `${repoPath}/contents/${encodePathSegments(config.githubArticlesDir)}?ref=${encodeURIComponent(config.githubDefaultBranch)}`,
    ).catch((error) => {
      if (error instanceof GitHubApiError && error.status === 404) {
        return { status: 404, data: [] as GitHubContentItem[] };
      }
      throw error;
    }),
    githubFetch<GitHubRefItem[]>(
      token,
      `${repoPath}/git/matching-refs/heads/${encodePathSegments(ARTICLE_BRANCH_PREFIX)}`,
    ).catch((error) => {
      if (error instanceof GitHubApiError && error.status === 404) {
        return { status: 404, data: [] as GitHubRefItem[] };
      }
      throw error;
    }),
    githubFetch<GitHubPullResponse[]>(token, `${repoPath}/pulls?state=open&per_page=100`),
  ]);

  const prByBranch = new Map<string, PullRequestInfo>();
  for (const pr of prsResult.data) {
    if (pr.base.ref === config.githubDefaultBranch) {
      prByBranch.set(pr.head.ref, mapPullRequest(pr));
    }
  }

  const publishedSlugs = new Set<string>();
  for (const item of defaultDirResult.data) {
    if (item.type !== "file") continue;
    if (!item.name.endsWith(".md") || item.name.endsWith(".dev.md")) continue;
    const slug = item.name.replace(/\.md$/, "");
    if (SLUG_PATTERN.test(slug)) {
      publishedSlugs.add(slug);
    }
  }

  const draftBranchSlugs = new Set<string>();
  for (const ref of refsResult.data) {
    const branchName = ref.ref.replace(/^refs\/heads\//, "");
    if (!branchName.startsWith(ARTICLE_BRANCH_PREFIX)) continue;
    const slug = branchName.slice(ARTICLE_BRANCH_PREFIX.length);
    if (SLUG_PATTERN.test(slug)) {
      draftBranchSlugs.add(slug);
    }
  }

  const allSlugs = new Set([...publishedSlugs, ...draftBranchSlugs]);
  const summaries: ArticleSummary[] = [];
  for (const slug of allSlugs) {
    const branch = articleBranchName(slug);
    const hasDraftBranch = draftBranchSlugs.has(slug);
    summaries.push({
      slug,
      filePath: articleFilePath(config.githubArticlesDir, slug),
      branch,
      hasDraftBranch,
      publishedOnDefault: publishedSlugs.has(slug),
      title: slug,
      pr: prByBranch.get(branch) ?? null,
    });
  }

  return summaries.sort((a, b) => {
    if (a.hasDraftBranch !== b.hasDraftBranch) return a.hasDraftBranch ? -1 : 1;
    return a.slug.localeCompare(b.slug);
  });
}

export async function getArticleDetail(
  token: string,
  config: EditorServerConfig,
  rawSlug: string,
): Promise<ArticleDetail | null> {
  const slug = validateSlug(rawSlug);
  const branch = articleBranchName(slug);
  const filePath = articleFilePath(config.githubArticlesDir, slug);

  const [branchRef, defaultFile, pr] = await Promise.all([
    getRefOrNull(token, config, `heads/${branch}`),
    getFileContentOrNull(token, config, filePath, config.githubDefaultBranch),
    findOpenPullRequestForBranch(token, config, branch),
  ]);

  const hasDraftBranch = Boolean(branchRef);
  const draftFile = hasDraftBranch
    ? await getFileContentOrNull(token, config, filePath, branch)
    : null;

  const activeFile = draftFile ?? defaultFile;
  if (!activeFile && !hasDraftBranch) {
    return null;
  }

  const sourceBranch = draftFile ? branch : config.githubDefaultBranch;
  const commits = await listFileCommits(token, config, sourceBranch, filePath);

  return {
    slug,
    filePath,
    branch,
    defaultBranch: config.githubDefaultBranch,
    hasDraftBranch,
    publishedOnDefault: Boolean(defaultFile),
    sourceBranch,
    markdown: activeFile?.content ?? "",
    fileSha: draftFile?.sha ?? defaultFile?.sha ?? null,
    commits,
    pr,
  };
}

export async function ensureArticleBranch(
  token: string,
  config: EditorServerConfig,
  rawSlug: string,
): Promise<{ branch: string; created: boolean }> {
  const slug = validateSlug(rawSlug);
  const branch = articleBranchName(slug);
  const existing = await getRefOrNull(token, config, `heads/${branch}`);
  if (existing) {
    return { branch, created: false };
  }

  const defaultRef = await getRefOrNull(token, config, `heads/${config.githubDefaultBranch}`);
  if (!defaultRef) {
    throw new GitHubApiError(
      404,
      `ベースブランチ '${config.githubDefaultBranch}' が見つかりませんでした。`,
    );
  }

  await githubFetch(token, `/repos/${config.githubOwner}/${config.githubRepo}/git/refs`, {
    method: "POST",
    body: JSON.stringify({
      ref: `refs/heads/${branch}`,
      sha: defaultRef.object.sha,
    }),
  });

  return { branch, created: true };
}

interface GitHubPutContentResponse {
  content: { sha: string; path: string };
  commit: { sha: string; html_url: string; message: string };
}

export async function commitArticleToBranch(
  token: string,
  config: EditorServerConfig,
  params: {
    slug: string;
    branch: string;
    markdown: string;
    message: string;
  },
): Promise<{ filePath: string; fileSha: string; commitSha: string; commitUrl: string }> {
  const slug = validateSlug(params.slug);
  const filePath = articleFilePath(config.githubArticlesDir, slug);
  const current = await getFileContentOrNull(token, config, filePath, params.branch);

  const { data } = await githubFetch<GitHubPutContentResponse>(
    token,
    `/repos/${config.githubOwner}/${config.githubRepo}/contents/${encodePathSegments(filePath)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        message: params.message,
        content: encodeUtf8Base64(params.markdown),
        branch: params.branch,
        ...(current?.sha ? { sha: current.sha } : {}),
      }),
    },
  );

  return {
    filePath: data.content.path,
    fileSha: data.content.sha,
    commitSha: data.commit.sha,
    commitUrl: data.commit.html_url,
  };
}

export async function createOrUpdatePullRequest(
  token: string,
  config: EditorServerConfig,
  params: {
    slug: string;
    title: string;
    body: string;
    draft: boolean;
  },
): Promise<{ pr: PullRequestInfo; created: boolean }> {
  const slug = validateSlug(params.slug);
  const branch = articleBranchName(slug);
  const existing = await findOpenPullRequestForBranch(token, config, branch);

  if (existing) {
    const { data } = await githubFetch<GitHubPullResponse>(
      token,
      `/repos/${config.githubOwner}/${config.githubRepo}/pulls/${existing.number}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          title: params.title,
          body: params.body,
        }),
      },
    );
    return { pr: mapPullRequest(data), created: false };
  }

  const { data } = await githubFetch<GitHubPullResponse>(
    token,
    `/repos/${config.githubOwner}/${config.githubRepo}/pulls`,
    {
      method: "POST",
      body: JSON.stringify({
        title: params.title,
        head: branch,
        base: config.githubDefaultBranch,
        body: params.body,
        draft: params.draft,
      }),
    },
  );

  return { pr: mapPullRequest(data), created: true };
}
