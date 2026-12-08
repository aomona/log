import { describe, expect, it, vi } from "vite-plus/test";
import {
  buildEditorWebMcpTools,
  registerEditorWebMcpTools,
  resolveModelContext,
  type EditorWebMcpAdapter,
  type WebMcpModelContext,
  type WebMcpToolDefinition,
} from "@/lib/webmcp";

function createMockAdapter(): EditorWebMcpAdapter {
  let bodyMarkdown = "Initial body";
  let frontmatter = {
    title: "Hello",
    description: "Desc",
    date: "2026-12-09",
    location: "Tokyo",
    tags: ["notes", undefined] as [string?, string?],
  };
  let editorMode: "visual" | "markdown" = "visual";
  let fullWidth = false;
  let showProperties = true;
  let activeSlug: string | null = "hello";
  let hasDraftBranch = true;

  return {
    getArticles: () => [
      {
        slug: "hello",
        filePath: "apps/web/pages/articles/hello.md",
        branch: "article/hello",
        hasDraftBranch: true,
        publishedOnDefault: false,
        title: "Hello",
        pr: null,
      },
      {
        slug: "coffee",
        filePath: "apps/web/pages/articles/coffee.md",
        branch: "main",
        hasDraftBranch: false,
        publishedOnDefault: true,
        title: "Morning Coffee",
        pr: null,
      },
    ],
    getLocalDrafts: () => [],
    getActiveState: () => ({
      slug: activeSlug,
      branch: activeSlug ? `article/${activeSlug}` : "main",
      hasDraftBranch,
      publishedOnDefault: false,
      isDirtyComparedToRemote: true,
      minutesToRead: 2,
      editorMode,
      fullWidth,
      showProperties,
      frontmatter,
      bodyMarkdown,
      serializedMarkdown: `---\ntitle: ${frontmatter.title}\n---\n\n${bodyMarkdown}`,
      pr: null,
      commits: [],
    }),
    openArticle: async (slug) => {
      activeSlug = slug;
    },
    createArticle: (payload) => {
      activeSlug = payload.slug;
      hasDraftBranch = false;
      frontmatter = {
        ...frontmatter,
        title: payload.title ?? "",
      };
      bodyMarkdown = payload.bodyMarkdown ?? "";
      return { slug: payload.slug, branch: `article/${payload.slug}` };
    },
    updateFrontmatter: (patch) => {
      frontmatter = { ...frontmatter, ...patch };
      return frontmatter;
    },
    updateBodyMarkdown: (content, mode) => {
      if (mode === "append") {
        bodyMarkdown = `${bodyMarkdown}\n\n${content}`;
      } else if (mode === "prepend") {
        bodyMarkdown = `${content}\n\n${bodyMarkdown}`;
      } else {
        bodyMarkdown = content;
      }
      return bodyMarkdown;
    },
    setEditorView: (options) => {
      if (options.mode) editorMode = options.mode;
      if (typeof options.fullWidth === "boolean") fullWidth = options.fullWidth;
      if (typeof options.showProperties === "boolean") showProperties = options.showProperties;
      return { mode: editorMode, fullWidth, showProperties };
    },
    previewCommitMessage: async () => ({
      message: "docs(article): update hello draft",
      source: "llm",
      provider: "openai",
      model: "gpt-4o-mini",
    }),
    saveDraftToGitHub: async (commitMessage) => ({
      branch: `article/${activeSlug}`,
      commitSha: "abcdef1234567",
      commitUrl: "https://github.com/example/repo/commit/abcdef1",
      commitMessage: {
        message: commitMessage || "docs(article): update hello draft",
        source: "llm",
      },
      createdBranch: false,
    }),
    submitPullRequest: async (payload) => ({
      created: true,
      pr: {
        number: 42,
        title: payload.title,
        body: payload.body,
        url: "https://github.com/example/repo/pull/42",
        state: "open",
        draft: payload.draft,
        head: `article/${activeSlug}`,
        base: "main",
        updatedAt: "2026-12-09T00:00:00Z",
      },
    }),
  };
}

describe("WebMCP editor integration", () => {
  it("resolves document.modelContext before navigator.modelContext", () => {
    const docContext: WebMcpModelContext = { registerTool: vi.fn() };
    const navContext: WebMcpModelContext = { registerTool: vi.fn() };

    const fromDoc = resolveModelContext(
      { modelContext: docContext } as unknown as Document,
      { modelContext: navContext } as unknown as Navigator,
    );
    expect(fromDoc.apiSource).toBe("document.modelContext");
    expect(fromDoc.modelContext).toBe(docContext);

    const fromNav = resolveModelContext(
      {} as unknown as Document,
      { modelContext: navContext } as unknown as Navigator,
    );
    expect(fromNav.apiSource).toBe("navigator.modelContext");
    expect(fromNav.modelContext).toBe(navContext);

    const none = resolveModelContext({} as unknown as Document, {} as unknown as Navigator);
    expect(none.apiSource).toBe("none");
    expect(none.modelContext).toBeNull();
  });

  it("registers tools with AbortSignal and unregisters cleanly on cleanup", async () => {
    const registered: Array<{ tool: WebMcpToolDefinition; signal?: AbortSignal }> = [];
    const unregisterTool = vi.fn();
    const mockContext: WebMcpModelContext = {
      registerTool: async (tool, options) => {
        registered.push({ tool, signal: options?.signal });
      },
      unregisterTool,
    };

    const handle = await registerEditorWebMcpTools(createMockAdapter(), {
      document: { modelContext: mockContext } as unknown as Document,
      navigator: {} as unknown as Navigator,
    });

    expect(handle.supported).toBe(true);
    expect(handle.apiSource).toBe("document.modelContext");
    expect(handle.toolNames).toContain("list_articles");
    expect(handle.toolNames).toContain("update_article_content");
    expect(handle.toolNames).toContain("save_draft_to_github");
    expect(registered[0]?.signal?.aborted).toBe(false);

    handle.cleanup();
    expect(registered[0]?.signal?.aborted).toBe(true);
    expect(unregisterTool).toHaveBeenCalledTimes(handle.toolNames.length);
  });

  it("executes read, update, and user-confirmed consequential tools", async () => {
    const adapter = createMockAdapter();
    const tools = new Map(buildEditorWebMcpTools(adapter).map((tool) => [tool.name, tool]));

    const listRes = (await tools.get("list_articles")!.execute({ query: "coffee" })) as {
      structuredContent: { remoteCount: number };
    };
    expect(listRes.structuredContent.remoteCount).toBe(1);

    await tools.get("update_article_content")!.execute({
      markdown: "## Added Section",
      mode: "append",
    });
    expect(adapter.getActiveState().bodyMarkdown).toBe("Initial body\n\n## Added Section");

    await tools.get("update_article_frontmatter")!.execute({
      title: "Updated Title",
      tags: ["webmcp", "notion"],
    });
    expect(adapter.getActiveState().frontmatter.title).toBe("Updated Title");
    expect(adapter.getActiveState().frontmatter.tags).toEqual(["webmcp", "notion"]);

    // Declined consequential action via WebMCP client.requestUserInteraction
    const declined = (await tools
      .get("save_draft_to_github")!
      .execute({}, { requestUserInteraction: async () => false })) as {
      structuredContent: { cancelled: boolean };
    };
    expect(declined.structuredContent.cancelled).toBe(true);

    // Approved consequential action
    const approved = (await tools
      .get("save_draft_to_github")!
      .execute(
        { commitMessage: "docs(article): custom" },
        { requestUserInteraction: async () => true },
      )) as { structuredContent: { committed: boolean; commitSha: string } };
    expect(approved.structuredContent.committed).toBe(true);
    expect(approved.structuredContent.commitSha).toBe("abcdef1234567");
  });
});
