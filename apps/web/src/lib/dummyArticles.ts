import { calculateMinutesToRead } from "@log/shared/lib/calculateMinutesToRead";

export const DUMMY_ARTICLE_THRESHOLD = 10;
export const DUMMY_ARTICLE_COUNT = 10;
export const DUMMY_ARTICLE_BASE_PATH = "/articles/dummy";
export const DUMMY_POSTS_API_URL = `https://dummyjson.com/posts?limit=${DUMMY_ARTICLE_COUNT}&select=id,title,body,tags`;

export function canShowDummyArticles(articleCount: number): boolean {
  return articleCount <= DUMMY_ARTICLE_THRESHOLD;
}

export interface DummyArticleItem {
  id: number;
  title: string;
  body: string;
  minutesToRead: number;
  date: string;
  location: string;
  tags: [string?, string?];
  href: string;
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

const dummyCache = new Map<number, DummyArticleItem>();

function formatStaggeredDate(index: number, now: Date): string {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - (index + 1) * 19);
  return date.toISOString().slice(0, 10);
}

function mapDummyPost(post: DummyJsonPost, index: number, now: Date): DummyArticleItem {
  const cleanTags = Array.isArray(post.tags)
    ? post.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
    : [];
  const body = typeof post.body === "string" ? post.body : "";
  return {
    id: post.id,
    title:
      typeof post.title === "string" && post.title.trim() ? post.title.trim() : `Dummy #${post.id}`,
    body,
    minutesToRead: calculateMinutesToRead(body),
    date: formatStaggeredDate(index, now),
    location: "Demo",
    tags: [cleanTags[0], cleanTags[1]],
    href: `${DUMMY_ARTICLE_BASE_PATH}?id=${post.id}`,
  };
}

export function getCachedDummyArticle(id: number): DummyArticleItem | undefined {
  return dummyCache.get(id);
}

export function clearDummyArticleCache(): void {
  dummyCache.clear();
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

  const items = posts.slice(0, DUMMY_ARTICLE_COUNT).map((post, index) => {
    const mapped = mapDummyPost(post, index, now);
    dummyCache.set(mapped.id, mapped);
    return mapped;
  });

  return items;
}

export async function fetchDummyArticleById(
  rawId: number,
  fetcher: typeof fetch = fetch,
  now: Date = new Date(),
): Promise<DummyArticleItem> {
  const id = Number.isInteger(rawId) && rawId > 0 ? rawId : 1;
  const cached = dummyCache.get(id);
  if (cached) return cached;

  const response = await fetcher(
    `https://dummyjson.com/posts/${encodeURIComponent(String(id))}?select=id,title,body,tags`,
    { headers: { Accept: "application/json" } },
  );
  if (!response.ok) {
    throw new Error(`ダミー記事の取得に失敗しました (HTTP ${response.status})`);
  }

  const post = (await response.json()) as DummyJsonPost;
  const mapped = mapDummyPost({ ...post, id: post.id || id }, Math.max(0, id - 1), now);
  dummyCache.set(mapped.id, mapped);
  return mapped;
}
