import { env } from "void/env";
import type { EditorConfigStatus, LlmProvider } from "@/types/editor";

const DEFAULT_MODELS: Record<LlmProvider, string> = {
  openai: "gpt-6-luna",
  anthropic: "claude-haiku-4-5",
  gemini: "gemini-2.5-flash",
};

const PRESET_MODELS: Record<LlmProvider, string[]> = {
  openai: ["gpt-6-luna", "gpt-5-mini", "gpt-4.1-mini", "gpt-4o-mini"],
  anthropic: ["claude-haiku-4-5", "claude-sonnet-4-5"],
  gemini: ["gemini-2.5-flash", "gemini-2.5-pro"],
};

const DEV_FALLBACK_SESSION_SECRET = "log-editor-dev-session-secret-not-for-production";

export interface EditorServerConfig {
  editorOrigin: string;
  blogUrl: string;
  r2PublicUrl: string;
  githubClientId: string;
  githubClientSecret: string;
  githubOwner: string;
  githubRepo: string;
  githubDefaultBranch: string;
  githubArticlesDir: string;
  githubAllowedUser: string;
  sessionSecret: string;
  oauthConfigured: boolean;
  sessionSecretConfigured: boolean;
  llmProvider: LlmProvider;
  llmApiKey: string;
  llmModel: string;
  llmBaseUrl: string;
  llmConfigured: boolean;
  llmAvailableModels: string[];
}

export function getEditorConfig(): EditorServerConfig {
  const llmProvider: LlmProvider = env.LLM_PROVIDER ?? "openai";
  const githubOwner = env.GITHUB_OWNER;
  const githubRepo = env.GITHUB_REPO;
  const githubAllowedUser = (env.GITHUB_ALLOWED_USER || githubOwner).trim();
  const githubClientId = (env.GITHUB_CLIENT_ID || "").trim();
  const githubClientSecret = (env.GITHUB_CLIENT_SECRET || "").trim();
  const configuredSessionSecret = (env.EDITOR_SESSION_SECRET || "").trim();
  const sessionSecret =
    configuredSessionSecret || (import.meta.env.DEV ? DEV_FALLBACK_SESSION_SECRET : "");
  const llmApiKey = (env.LLM_API_KEY || "").trim();
  const llmModel = (env.LLM_MODEL || "").trim() || DEFAULT_MODELS[llmProvider];
  const llmAvailableModels = Array.from(new Set([llmModel, ...PRESET_MODELS[llmProvider]]));
  const llmBaseUrl = (env.LLM_BASE_URL || "").trim().replace(/\/+$/, "");

  return {
    editorOrigin: env.EDITOR_ORIGIN.replace(/\/+$/, ""),
    blogUrl: env.BLOG_URL.replace(/\/+$/, ""),
    r2PublicUrl: (env.R2_PUBLIC_URL || "").trim().replace(/\/+$/, ""),
    githubClientId,
    githubClientSecret,
    githubOwner,
    githubRepo,
    githubDefaultBranch: env.GITHUB_DEFAULT_BRANCH,
    githubArticlesDir: env.GITHUB_ARTICLES_DIR.replace(/^\/+|\/+$/g, ""),
    githubAllowedUser,
    sessionSecret,
    oauthConfigured: Boolean(githubClientId && githubClientSecret),
    sessionSecretConfigured: Boolean(sessionSecret),
    llmProvider,
    llmApiKey,
    llmModel,
    llmBaseUrl,
    llmConfigured: Boolean(llmApiKey),
    llmAvailableModels,
  };
}

export function toPublicConfigStatus(config: EditorServerConfig): EditorConfigStatus {
  return {
    oauthConfigured: config.oauthConfigured,
    sessionSecretConfigured: config.sessionSecretConfigured,
    llmConfigured: config.llmConfigured,
    llmProvider: config.llmProvider,
    llmModel: config.llmModel,
    llmAvailableModels: config.llmAvailableModels,
    repoFullName: `${config.githubOwner}/${config.githubRepo}`,
    defaultBranch: config.githubDefaultBranch,
    articlesDir: config.githubArticlesDir,
    allowedUser: config.githubAllowedUser,
    blogUrl: config.blogUrl,
    editorOrigin: config.editorOrigin,
  };
}

export function resolveRequestOrigin(requestUrl: string, configuredOrigin: string): string {
  const parsed = new URL(requestUrl);
  if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
    return parsed.origin;
  }
  return configuredOrigin || parsed.origin;
}
