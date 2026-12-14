import { ref } from "vue";

export interface SearchIndexEntry {
  searchText: string;
  normalizedTags: string[];
}

export const searchQuery = ref("");

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));
}

function stripMarkdown(source: string): string {
  return source
    .replace(/^---[\s\S]*?---\s*/, "")
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, " "))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildSearchIndex(
  article: { title: string; date: string; location: string; tags?: [string?, string?] },
  markdownSource: string,
): { searchText: string; normalizedTags: string[] } {
  const tags = (article.tags ?? []).filter((tag): tag is string => Boolean(tag));
  const normalizedTags = tags.map((tag) => normalizeSearchText(tag));
  const searchText = normalizeSearchText(
    [article.title, article.date, article.location, ...tags, stripMarkdown(markdownSource)].join(
      " ",
    ),
  );
  return { searchText, normalizedTags };
}

function parseQueryTokens(query: string): { tagTokens: string[]; textTokens: string[] } {
  const tagTokens: string[] = [];
  const textTokens: string[] = [];

  for (const raw of query.trim().split(/\s+/)) {
    if (!raw) continue;
    const normalized = normalizeSearchText(raw);
    if (normalized.startsWith("#") && normalized.length > 1) {
      tagTokens.push(normalized.slice(1));
    } else if (normalized.startsWith("tag:") && normalized.length > 4) {
      tagTokens.push(normalized.slice(4));
    } else {
      textTokens.push(normalized);
    }
  }

  return { tagTokens, textTokens };
}

export function matchesArticle(entry: SearchIndexEntry, query: string): boolean {
  const { tagTokens, textTokens } = parseQueryTokens(query);
  if (!tagTokens.length && !textTokens.length) return true;

  const tagsMatch = tagTokens.every((token) =>
    entry.normalizedTags.some((tag) => tag.includes(token)),
  );
  if (!tagsMatch) return false;

  return textTokens.every((token) => entry.searchText.includes(token));
}

function isExactTagToken(rawToken: string, normalizedTag: string): boolean {
  const normalized = normalizeSearchText(rawToken);
  return normalized === `#${normalizedTag}` || normalized === `tag:${normalizedTag}`;
}

export function isTagSelected(tag: string, query = searchQuery.value): boolean {
  const normalizedTag = normalizeSearchText(tag);
  return query
    .trim()
    .split(/\s+/)
    .some((token) => Boolean(token) && isExactTagToken(token, normalizedTag));
}

export function syncSearchFromUrl(search?: unknown): void {
  if (typeof window === "undefined") return;
  const queryString = typeof search === "string" ? search : window.location.search;
  const q = new URLSearchParams(queryString).get("q") ?? "";
  searchQuery.value = q;
}

export function setSearchQuery(value: string, { syncUrl = true } = {}): void {
  searchQuery.value = value;
  if (!syncUrl || typeof window === "undefined" || window.location.pathname !== "/") return;

  const url = new URL(window.location.href);
  const trimmed = value.trim();
  if (trimmed) url.searchParams.set("q", trimmed);
  else url.searchParams.delete("q");

  if (url.href !== window.location.href) {
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }
}

export function toggleTagFilter(tag: string): void {
  const normalizedTag = normalizeSearchText(tag);
  const tokens = searchQuery.value.trim().split(/\s+/).filter(Boolean);
  const exists = tokens.some((token) => isExactTagToken(token, normalizedTag));
  const nextTokens = exists
    ? tokens.filter((token) => !isExactTagToken(token, normalizedTag))
    : [...tokens, `#${tag}`];
  setSearchQuery(nextTokens.join(" "));
}
