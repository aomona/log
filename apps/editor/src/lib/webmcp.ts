import type {
  ArticleFrontmatterData,
  ArticleSummary,
  CommitMessageResult,
  CommitSummary,
  PullRequestInfo,
} from "@/types/editor";
import type { LocalDraftRecord } from "@/lib/localDraftStore";

export interface WebMcpJsonSchema {
  type: string;
  description?: string;
  enum?: string[];
  default?: unknown;
  items?: WebMcpJsonSchema;
  properties?: Record<string, WebMcpJsonSchema>;
  required?: string[];
  maxItems?: number;
}

export interface WebMcpToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  consequentialHint?: boolean;
}

export interface WebMcpClient {
  requestUserInteraction?: (callback: () => Promise<unknown> | unknown) => Promise<unknown>;
}

export interface WebMcpToolDefinition<TInput = Record<string, unknown>, TOutput = unknown> {
  name: string;
  title?: string;
  description: string;
  inputSchema?: WebMcpJsonSchema;
  annotations?: WebMcpToolAnnotations;
  readOnlyHint?: boolean;
  execute: (input: TInput, client?: WebMcpClient) => Promise<TOutput> | TOutput;
}

export interface WebMcpRegisterOptions {
  signal?: AbortSignal;
}

export interface WebMcpModelContext {
  registerTool: (
    tool: WebMcpToolDefinition<any, any>,
    options?: WebMcpRegisterOptions,
  ) => Promise<void> | void;
  unregisterTool?: (name: string) => Promise<void> | void;
}

export interface EditorWebMcpAdapter {
  getArticles: () => ArticleSummary[];
  getLocalDrafts: () => LocalDraftRecord[];
  getActiveState: () => {
    slug: string | null;
    branch: string;
    hasDraftBranch: boolean;
    publishedOnDefault: boolean;
    isDirtyComparedToRemote: boolean;
    minutesToRead: number;
    editorMode: "visual" | "markdown";
    fullWidth: boolean;
    showProperties: boolean;
    frontmatter: ArticleFrontmatterData;
    bodyMarkdown: string;
    serializedMarkdown: string;
    pr: PullRequestInfo | null;
    commits: CommitSummary[];
  };
  openArticle: (slug: string) => Promise<void>;
  createArticle: (payload: {
    slug: string;
    title?: string;
    description?: string;
    date?: string;
    location?: string;
    tags?: [string?, string?];
    bodyMarkdown?: string;
  }) => { slug: string; branch: string };
  updateFrontmatter: (patch: Partial<ArticleFrontmatterData>) => ArticleFrontmatterData;
  updateBodyMarkdown: (content: string, mode: "replace" | "append" | "prepend") => string;
  setEditorView: (options: {
    mode?: "visual" | "markdown";
    fullWidth?: boolean;
    showProperties?: boolean;
  }) => { mode: "visual" | "markdown"; fullWidth: boolean; showProperties: boolean };
  previewCommitMessage: () => Promise<CommitMessageResult>;
  saveDraftToGitHub: (customCommitMessage?: string) => Promise<{
    branch: string;
    commitSha: string;
    commitUrl: string;
    commitMessage: CommitMessageResult;
    createdBranch: boolean;
  }>;
  submitPullRequest: (payload: {
    title: string;
    body: string;
    draft: boolean;
  }) => Promise<{ created: boolean; pr: PullRequestInfo }>;
}

export interface WebMcpRegistrationHandle {
  supported: boolean;
  apiSource: "document.modelContext" | "navigator.modelContext" | "none";
  toolNames: string[];
  cleanup: () => void;
}

export function resolveModelContext(
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
  nav: Navigator | undefined = typeof navigator !== "undefined" ? navigator : undefined,
): {
  modelContext: WebMcpModelContext | null;
  apiSource: "document.modelContext" | "navigator.modelContext" | "none";
} {
  const docContext = (doc as (Document & { modelContext?: WebMcpModelContext }) | undefined)
    ?.modelContext;
  if (docContext && typeof docContext.registerTool === "function") {
    return { modelContext: docContext, apiSource: "document.modelContext" };
  }

  const navContext = (nav as (Navigator & { modelContext?: WebMcpModelContext }) | undefined)
    ?.modelContext;
  if (navContext && typeof navContext.registerTool === "function") {
    return { modelContext: navContext, apiSource: "navigator.modelContext" };
  }

  return { modelContext: null, apiSource: "none" };
}

function asTextResult(payload: unknown) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
  };
}

async function confirmConsequentialAction(
  client: WebMcpClient | undefined,
  message: string,
): Promise<boolean> {
  if (client && typeof client.requestUserInteraction === "function") {
    const result = await client.requestUserInteraction(async () => {
      if (typeof window !== "undefined" && typeof window.confirm === "function") {
        return window.confirm(message);
      }
      return true;
    });
    return Boolean(result);
  }
  return true;
}

export function buildEditorWebMcpTools(adapter: EditorWebMcpAdapter): WebMcpToolDefinition[] {
  return [
    {
      name: "list_articles",
      title: "List Articles & Local Drafts",
      description:
        "Lists all blog articles from GitHub (draft branches and published main articles) as well as uncommitted local browser drafts. Optionally filter by keyword.",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Optional case-insensitive filter matching article slug or title.",
          },
        },
      },
      annotations: { readOnlyHint: true },
      readOnlyHint: true,
      execute: (input: { query?: string } = {}) => {
        const q = (input.query || "").trim().toLowerCase();
        const remote = adapter.getArticles().filter((item) => {
          if (!q) return true;
          return item.slug.toLowerCase().includes(q) || item.title.toLowerCase().includes(q);
        });
        const localDrafts = adapter
          .getLocalDrafts()
          .filter((item) => (!q ? true : item.slug.toLowerCase().includes(q)))
          .map((item) => ({
            slug: item.slug,
            updatedAt: item.updatedAt,
            hasLocalEdits:
              item.remoteMarkdown === null || item.markdown.trim() !== item.remoteMarkdown.trim(),
          }));

        return asTextResult({
          activeSlug: adapter.getActiveState().slug,
          remoteCount: remote.length,
          localDraftCount: localDrafts.length,
          articles: remote,
          localDrafts,
        });
      },
    },
    {
      name: "get_current_article",
      title: "Get Current Active Article",
      description:
        "Returns the currently open article in the editor, including its slug, frontmatter metadata, Markdown body, reading time, sync status, PR status, and recent commits.",
      inputSchema: {
        type: "object",
        properties: {},
      },
      annotations: { readOnlyHint: true },
      readOnlyHint: true,
      execute: () => {
        return asTextResult(adapter.getActiveState());
      },
    },
    {
      name: "open_article",
      title: "Open Article",
      description:
        "Opens an existing article or local draft in the editor by its slug (e.g. 'morning-coffee').",
      inputSchema: {
        type: "object",
        properties: {
          slug: {
            type: "string",
            description: "The slug of the article to open.",
          },
        },
        required: ["slug"],
      },
      execute: async (input: { slug?: string } = {}) => {
        const slug = String(input.slug || "").trim();
        if (!slug) {
          throw new Error("slug is required.");
        }
        await adapter.openArticle(slug);
        const state = adapter.getActiveState();
        return asTextResult({
          opened: true,
          slug: state.slug,
          title: state.frontmatter.title,
          branch: state.branch,
        });
      },
    },
    {
      name: "create_article",
      title: "Create New Article Draft",
      description:
        "Creates a new local article draft in the editor with the specified slug and optional initial frontmatter and Markdown body.",
      inputSchema: {
        type: "object",
        properties: {
          slug: {
            type: "string",
            description: "URL-safe slug using lowercase alphanumeric characters and hyphens.",
          },
          title: {
            type: "string",
            description: "Article title.",
          },
          description: {
            type: "string",
            description: "Short summary for OGP and article listing.",
          },
          date: {
            type: "string",
            description: "Publication date in YYYY-MM-DD format.",
          },
          location: {
            type: "string",
            description: "Location where the article was written (e.g. Tokyo).",
          },
          tags: {
            type: "array",
            items: { type: "string" },
            maxItems: 2,
            description: "Up to two short article tags.",
          },
          bodyMarkdown: {
            type: "string",
            description: "Initial Markdown body content (without YAML frontmatter).",
          },
        },
        required: ["slug"],
      },
      execute: (
        input: {
          slug?: string;
          title?: string;
          description?: string;
          date?: string;
          location?: string;
          tags?: string[];
          bodyMarkdown?: string;
        } = {},
      ) => {
        const slug = String(input.slug || "").trim();
        if (!slug) {
          throw new Error("slug is required.");
        }
        const normalizedTags: [string?, string?] | undefined = Array.isArray(input.tags)
          ? [input.tags[0]?.trim() || undefined, input.tags[1]?.trim() || undefined]
          : undefined;

        const created = adapter.createArticle({
          slug,
          title: input.title,
          description: input.description,
          date: input.date,
          location: input.location,
          tags: normalizedTags,
          bodyMarkdown: input.bodyMarkdown,
        });
        return asTextResult({
          created: true,
          ...created,
        });
      },
    },
    {
      name: "update_article_frontmatter",
      title: "Update Article Frontmatter",
      description:
        "Updates frontmatter metadata fields (title, description, date, location, tags) on the currently open article.",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", description: "New article title." },
          description: { type: "string", description: "Short summary for OGP and listings." },
          date: { type: "string", description: "Date in YYYY-MM-DD format." },
          location: { type: "string", description: "Location string (e.g. Tokyo)." },
          tags: {
            type: "array",
            items: { type: "string" },
            maxItems: 2,
            description: "Up to two article tags.",
          },
        },
      },
      execute: (input: {
        title?: string;
        description?: string;
        date?: string;
        location?: string;
        tags?: string[];
      }) => {
        if (!adapter.getActiveState().slug) {
          throw new Error("No article is currently open.");
        }
        const patch: Partial<ArticleFrontmatterData> = {};
        if (typeof input.title === "string") patch.title = input.title;
        if (typeof input.description === "string") patch.description = input.description;
        if (typeof input.date === "string") patch.date = input.date;
        if (typeof input.location === "string") patch.location = input.location;
        if (Array.isArray(input.tags)) {
          patch.tags = [input.tags[0]?.trim() || undefined, input.tags[1]?.trim() || undefined];
        }
        const updated = adapter.updateFrontmatter(patch);
        return asTextResult({
          slug: adapter.getActiveState().slug,
          frontmatter: updated,
        });
      },
    },
    {
      name: "update_article_content",
      title: "Update Article Markdown Content",
      description:
        "Replaces, appends to, or prepends to the Markdown body of the currently open article. Automatically synchronizes with the Notion-style visual editor and local autosave.",
      inputSchema: {
        type: "object",
        properties: {
          markdown: {
            type: "string",
            description: "Markdown content (body only, without YAML frontmatter).",
          },
          mode: {
            type: "string",
            enum: ["replace", "append", "prepend"],
            default: "replace",
            description:
              "How to apply the content: 'replace' overwrites the body, 'append' adds to the end, 'prepend' adds to the start.",
          },
        },
        required: ["markdown"],
      },
      execute: (input: { markdown?: string; mode?: "replace" | "append" | "prepend" } = {}) => {
        if (!adapter.getActiveState().slug) {
          throw new Error("No article is currently open.");
        }
        const mode = input.mode ?? "replace";
        const bodyMarkdown = adapter.updateBodyMarkdown(String(input.markdown ?? ""), mode);
        return asTextResult({
          slug: adapter.getActiveState().slug,
          mode,
          characterCount: bodyMarkdown.length,
        });
      },
    },
    {
      name: "set_editor_view",
      title: "Configure Editor View",
      description:
        "Changes editor display settings such as switching between 'visual' and 'markdown' modes, toggling full-width page canvas, or showing/hiding page properties.",
      inputSchema: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            enum: ["visual", "markdown"],
            description: "Editor mode to activate.",
          },
          fullWidth: {
            type: "boolean",
            description: "Enable or disable full-width Notion page layout.",
          },
          showProperties: {
            type: "boolean",
            description: "Show or hide inline frontmatter page properties.",
          },
        },
      },
      execute: (input: {
        mode?: "visual" | "markdown";
        fullWidth?: boolean;
        showProperties?: boolean;
      }) => {
        const view = adapter.setEditorView(input);
        return asTextResult(view);
      },
    },
    {
      name: "preview_commit_message",
      title: "Preview AI Commit Message",
      description:
        "Generates a Conventional Commits message preview from the current article diff without committing to GitHub.",
      inputSchema: {
        type: "object",
        properties: {},
      },
      annotations: { readOnlyHint: true },
      readOnlyHint: true,
      execute: async () => {
        if (!adapter.getActiveState().slug) {
          throw new Error("No article is currently open.");
        }
        const result = await adapter.previewCommitMessage();
        return asTextResult(result);
      },
    },
    {
      name: "save_draft_to_github",
      title: "Commit Draft to GitHub",
      description:
        "Commits the currently open article to its GitHub draft branch (article/<slug>), creating the branch if needed. Uses AI commit message generation unless commitMessage is supplied.",
      inputSchema: {
        type: "object",
        properties: {
          commitMessage: {
            type: "string",
            description: "Optional custom commit message override.",
          },
        },
      },
      annotations: { consequentialHint: true },
      execute: async (input: { commitMessage?: string } = {}, client?: WebMcpClient) => {
        const state = adapter.getActiveState();
        if (!state.slug) {
          throw new Error("No article is currently open.");
        }
        const confirmed = await confirmConsequentialAction(
          client,
          `記事「${state.frontmatter.title || state.slug}」をブランチ ${state.branch} にコミットしますか？`,
        );
        if (!confirmed) {
          return asTextResult({ cancelled: true });
        }
        const saved = await adapter.saveDraftToGitHub(input.commitMessage);
        return asTextResult({
          committed: true,
          ...saved,
        });
      },
    },
    {
      name: "submit_pull_request",
      title: "Create or Update GitHub Pull Request",
      description:
        "Creates or updates a GitHub Pull Request from the active article/<slug> branch into main.",
      inputSchema: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Pull Request title.",
          },
          body: {
            type: "string",
            description: "Pull Request description in Markdown.",
          },
          draft: {
            type: "boolean",
            default: true,
            description: "Whether to open the PR as a draft (only applies when creating a new PR).",
          },
        },
      },
      annotations: { consequentialHint: true },
      execute: async (
        input: { title?: string; body?: string; draft?: boolean } = {},
        client?: WebMcpClient,
      ) => {
        const state = adapter.getActiveState();
        if (!state.slug) {
          throw new Error("No article is currently open.");
        }
        if (!state.hasDraftBranch) {
          throw new Error("Save the draft to GitHub first to create the article branch.");
        }
        const prTitle =
          input.title?.trim() ||
          state.pr?.title ||
          `article: ${state.frontmatter.title || state.slug}`;
        const prBody =
          input.body ??
          state.pr?.body ??
          `## 概要\n${state.frontmatter.description || state.frontmatter.title || state.slug}`;
        const draft = input.draft ?? state.pr?.draft ?? true;

        const confirmed = await confirmConsequentialAction(
          client,
          `ブランチ ${state.branch} のPull Request「${prTitle}」を送信しますか？`,
        );
        if (!confirmed) {
          return asTextResult({ cancelled: true });
        }

        const result = await adapter.submitPullRequest({
          title: prTitle,
          body: prBody,
          draft,
        });
        return asTextResult(result);
      },
    },
  ];
}

export async function registerEditorWebMcpTools(
  adapter: EditorWebMcpAdapter,
  options?: { document?: Document; navigator?: Navigator },
): Promise<WebMcpRegistrationHandle> {
  const { modelContext, apiSource } = resolveModelContext(options?.document, options?.navigator);
  if (!modelContext) {
    return {
      supported: false,
      apiSource: "none",
      toolNames: [],
      cleanup: () => {},
    };
  }

  const controller = new AbortController();
  const tools = buildEditorWebMcpTools(adapter);
  const registeredNames: string[] = [];

  for (const tool of tools) {
    try {
      await modelContext.registerTool(tool, { signal: controller.signal });
      registeredNames.push(tool.name);
    } catch {
      // Ignore duplicate registration or partial browser support gracefully
    }
  }

  return {
    supported: true,
    apiSource,
    toolNames: registeredNames,
    cleanup: () => {
      controller.abort();
      if (typeof modelContext.unregisterTool === "function") {
        for (const name of registeredNames) {
          try {
            void modelContext.unregisterTool(name);
          } catch {
            // Already unregistered via AbortSignal
          }
        }
      }
    },
  };
}
