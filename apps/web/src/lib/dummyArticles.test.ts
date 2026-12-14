import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  canShowDummyArticles,
  clearDummyArticleCache,
  DUMMY_ARTICLE_COUNT,
  DUMMY_ARTICLE_THRESHOLD,
  DUMMY_POSTS_API_URL,
  fetchDummyArticleById,
  fetchDummyArticles,
  getCachedDummyArticle,
} from "@/lib/dummyArticles";

describe("canShowDummyArticles", () => {
  it("returns true when total article count is 10 or fewer", () => {
    expect(canShowDummyArticles(0)).toBe(true);
    expect(canShowDummyArticles(DUMMY_ARTICLE_THRESHOLD - 1)).toBe(true);
    expect(canShowDummyArticles(DUMMY_ARTICLE_THRESHOLD)).toBe(true);
  });

  it("returns false when total article count exceeds 10", () => {
    expect(canShowDummyArticles(DUMMY_ARTICLE_THRESHOLD + 1)).toBe(false);
    expect(canShowDummyArticles(25)).toBe(false);
  });
});

describe("fetchDummyArticles", () => {
  beforeEach(() => {
    clearDummyArticleCache();
  });

  it("fetches and maps posts from dummyjson to /articles/dummy?id=...", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(DUMMY_POSTS_API_URL);
      return new Response(
        JSON.stringify({
          posts: Array.from({ length: DUMMY_ARTICLE_COUNT }, (_, idx) => ({
            id: idx + 1,
            title: `Sample Post ${idx + 1}`,
            body: "Sample body text for reading time estimation.",
            tags: ["alpha", "beta", "gamma"],
          })),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const items = await fetchDummyArticles(mockFetch, new Date("2026-12-09T00:00:00Z"));
    expect(items).toHaveLength(DUMMY_ARTICLE_COUNT);
    expect(items[0]).toMatchObject({
      id: 1,
      title: "Sample Post 1",
      href: "/articles/dummy?id=1",
      location: "Demo",
      tags: ["alpha", "beta"],
    });
    expect(items[0]!.date).toBe("2026-11-20");
    expect(items[1]!.date).toBe("2026-11-01");
    expect(getCachedDummyArticle(1)?.title).toBe("Sample Post 1");
  });

  it("fetches a single dummy article by id when cache misses", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe("https://dummyjson.com/posts/7?select=id,title,body,tags");
      return new Response(
        JSON.stringify({
          id: 7,
          title: "Direct Dummy Post",
          body: "Loaded directly on /articles/dummy?id=7",
          tags: ["demo"],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const item = await fetchDummyArticleById(7, mockFetch, new Date("2026-12-09T00:00:00Z"));
    expect(item.href).toBe("/articles/dummy?id=7");
    expect(item.title).toBe("Direct Dummy Post");
    expect(item.tags).toEqual(["demo", undefined]);

    // Subsequent lookup hits cache without calling fetch again
    const cached = await fetchDummyArticleById(7, mockFetch);
    expect(cached.title).toBe("Direct Dummy Post");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("throws an error when the dummy API returns non-OK status", async () => {
    const mockFetch = vi.fn(
      async () => new Response("error", { status: 503 }),
    ) as unknown as typeof fetch;
    await expect(fetchDummyArticles(mockFetch)).rejects.toThrow("HTTP 503");
  });
});
