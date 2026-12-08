import { describe, expect, it, vi } from "vite-plus/test";
import { DUMMY_ARTICLE_COUNT, DUMMY_POSTS_API_URL, fetchDummyArticles } from "@/lib/dummyArticles";

describe("fetchDummyArticles", () => {
  it("fetches and maps posts from dummyjson into article items", async () => {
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
      title: "Sample Post 1",
      href: "#dummy-post-1",
      location: "Demo",
      tags: ["alpha", "beta"],
      isDummy: true,
    });
    expect(items[0]!.date).toBe("2026-11-20");
    expect(items[1]!.date).toBe("2026-11-01");
    expect(items[0]!.minutesToRead).toBeGreaterThanOrEqual(1);
  });

  it("throws an error when the dummy API returns non-OK status", async () => {
    const mockFetch = vi.fn(
      async () => new Response("error", { status: 503 }),
    ) as unknown as typeof fetch;
    await expect(fetchDummyArticles(mockFetch)).rejects.toThrow("HTTP 503");
  });
});
