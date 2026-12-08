export interface EditorUser {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
}

export interface ArticleFrontmatterData {
  title: string;
  description: string;
  date: string;
  location: string;
  tags: [string?, string?];
}

export interface PullRequestInfo {
  number: number;
  title: string;
  body: string;
  url: string;
  state: "open" | "closed";
  draft: boolean;
  head: string;
  base: string;
  updatedAt: string;
}

export interface CommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

export interface ArticleSummary {
  slug: string;
  filePath: string;
  branch: string;
  hasDraftBranch: boolean;
  publishedOnDefault: boolean;
  title: string;
  pr: PullRequestInfo | null;
}

export interface ArticleDetail {
  slug: string;
  filePath: string;
  branch: string;
  defaultBranch: string;
  hasDraftBranch: boolean;
  publishedOnDefault: boolean;
  sourceBranch: string;
  markdown: string;
  fileSha: string | null;
  commits: CommitSummary[];
  pr: PullRequestInfo | null;
}

export type LlmProvider = "openai" | "anthropic" | "gemini";

export interface CommitMessageResult {
  message: string;
  source: "llm" | "fallback";
  provider?: LlmProvider;
  model?: string;
}

export interface EditorConfigStatus {
  oauthConfigured: boolean;
  sessionSecretConfigured: boolean;
  llmConfigured: boolean;
  llmProvider: LlmProvider;
  llmModel: string;
  llmAvailableModels: string[];
  repoFullName: string;
  defaultBranch: string;
  articlesDir: string;
  allowedUser: string;
  blogUrl: string;
  editorOrigin: string;
}

export interface UploadedImageInfo {
  key: string;
  url: string;
  contentType: string;
  size: number;
  alt: string;
  uploadedAt?: string;
}

export interface SaveDraftResponse {
  slug: string;
  branch: string;
  createdBranch: boolean;
  filePath: string;
  fileSha: string;
  commitSha: string;
  commitUrl: string;
  commitMessage: CommitMessageResult;
  commits: CommitSummary[];
  pr: PullRequestInfo | null;
}
