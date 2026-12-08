import { defineEnv, oneOf, string, url } from "void/env";

export default defineEnv({
  // Public origin of this editor site (used for GitHub OAuth callback URL when behind proxies)
  EDITOR_ORIGIN: url().default("https://editor.log.aomona.me"),
  // Public URL of the main blog site
  BLOG_URL: url().default("https://log.aomona.me"),
  // Optional public custom domain for the R2 bucket (defaults to `${EDITOR_ORIGIN}/images`)
  R2_PUBLIC_URL: url().optional(),

  // GitHub OAuth App credentials
  GITHUB_CLIENT_ID: string().optional(),
  GITHUB_CLIENT_SECRET: string().optional(),

  // Target repository for article branches, commits, and pull requests
  GITHUB_OWNER: string().default("aomona"),
  GITHUB_REPO: string().default("log"),
  GITHUB_DEFAULT_BRANCH: string().default("main"),
  GITHUB_ARTICLES_DIR: string().default("apps/web/pages/articles"),
  // Restrict sign-in to a single GitHub username (defaults to GITHUB_OWNER)
  GITHUB_ALLOWED_USER: string().optional(),

  // Server-only secret used to encrypt the GitHub OAuth session cookie (AES-256-GCM)
  EDITOR_SESSION_SECRET: string().optional(),

  // External LLM provider configuration for automatic commit message generation
  LLM_PROVIDER: oneOf(["openai", "anthropic", "gemini"] as const).default("openai"),
  LLM_API_KEY: string().optional(),
  LLM_MODEL: string().optional(),
  // Optional custom base URL (OpenAI-compatible proxies, OpenRouter, custom gateways)
  LLM_BASE_URL: url().optional(),
});
