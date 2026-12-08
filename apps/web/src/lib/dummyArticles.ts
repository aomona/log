import { calculateMinutesToRead } from "@log/shared/lib/calculateMinutesToRead";

export const DUMMY_ARTICLE_THRESHOLD = 10;
export const DUMMY_ARTICLE_COUNT = 10;
export const DUMMY_POSTS_API_URL = `https://dummyjson.com/posts?limit=${DUMMY_ARTICLE_COUNT}&select=id,title,body,tags`;

export interface DummyArticleItem {
  title: string;
  body: string;
  minutesToRead: number;
  date: string;
  location: string;
  tags: [string?, string?];
  href: string;
  isDummy: true;
}

interface DummyJsonPost {
  id: number;
  title: string;
  body: string;
  tags?: string[];
}

interface DummyJsonResponse {
  posts?: DummyJsonPost[];
}

function formatStaggeredDate(index: number, now: Date): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - (index + 1) * 19);
  return date.toISOString().slice(0, 10);
}

export async function fetchDummyArticles(
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<DummyArticleItem[]> {
  const response = await fetcher(DUMMY_POSTS_API_URL, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`ダミー記事の取得に失敗しました (HTTP ${response.status})`);
  }

  const data = (await response.json()) as DummyJsonResponse;
  const posts = Array.isArray(data.posts) ? data.posts : [];

  return posts.slice(0, DUMMY_ARTICLE_COUNT).map((post, index) => {
    const cleanTags = Array.isArray(post.tags)
      ? post.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
      : [];
    const body = typeof post.body === "string" ? post.body : "";
    return {
      title:
        typeof post.title === "string" && post.title.trim()
          ? post.title.trim()
          : `Dummy #${post.id}`,
      body,
      minutesToRead: calculateMinutesToRead(body),
      date: formatStaggeredDate(index, now),
      location: "Demo",
      tags: [cleanTags[0], cleanTags[1]],
      href: `#dummy-post-${post.id}`,
      isDummy: true,
    };
  });
}
