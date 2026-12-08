import type { ArticleFrontmatterData } from "@/types/editor";

export interface ParsedArticleDocument {
  frontmatter: ArticleFrontmatterData;
  body: string;
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const LEADING_H1_REGEX = /^\s*#\s+(.+?)\r?\n(?:\r?\n)?/;

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return trimmed;
}

function formatYamlValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '""';
  if (/[:#[\]{}&*!|>'"%@`]|^\s|\s$/.test(trimmed)) {
    return JSON.stringify(trimmed);
  }
  return trimmed;
}

function parseTagsValue(raw: string): [string?, string?] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const items = trimmed
      .slice(1, -1)
      .split(",")
      .map((item) => stripQuotes(item))
      .filter(Boolean)
      .slice(0, 2);
    return items as [string?, string?];
  }
  const single = stripQuotes(trimmed);
  return single ? [single] : [];
}

export function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function createDefaultFrontmatter(title = ""): ArticleFrontmatterData {
  return {
    title,
    description: "",
    date: todayIsoDate(),
    location: "Tokyo",
    tags: [],
  };
}

export function parseArticleMarkdown(rawMarkdown: string): ParsedArticleDocument {
  const normalized = rawMarkdown.replace(/\r\n/g, "\n");
  const match = normalized.match(FRONTMATTER_REGEX);
  const frontmatter = createDefaultFrontmatter();

  let body = normalized;
  if (match) {
    const yamlBlock = match[1] ?? "";
    body = normalized.slice(match[0].length).replace(/^\n+/, "");
    const lines = yamlBlock.split("\n");
    const collectedTags: string[] = [];
    let readingTagList = false;

    for (const line of lines) {
      if (readingTagList) {
        const listMatch = line.match(/^\s*-\s+(.+)$/);
        if (listMatch) {
          collectedTags.push(stripQuotes(listMatch[1] ?? ""));
          continue;
        }
        readingTagList = false;
      }

      const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!keyMatch) continue;
      const key = keyMatch[1];
      const rawValue = keyMatch[2] ?? "";

      if (key === "title") frontmatter.title = stripQuotes(rawValue);
      else if (key === "description") frontmatter.description = stripQuotes(rawValue);
      else if (key === "date") frontmatter.date = stripQuotes(rawValue);
      else if (key === "location") frontmatter.location = stripQuotes(rawValue);
      else if (key === "tags") {
        if (rawValue.trim()) {
          frontmatter.tags = parseTagsValue(rawValue);
        } else {
          readingTagList = true;
        }
      }
    }

    if (collectedTags.length > 0 && frontmatter.tags.length === 0) {
      frontmatter.tags = collectedTags.slice(0, 2) as [string?, string?];
    }
  }

  const h1Match = body.match(LEADING_H1_REGEX);
  if (h1Match) {
    if (!frontmatter.title) {
      frontmatter.title = (h1Match[1] ?? "").trim();
    }
    body = body.slice(h1Match[0].length);
  }

  return {
    frontmatter,
    body: body.trimEnd(),
  };
}

export function serializeArticleMarkdown(
  frontmatter: ArticleFrontmatterData,
  bodyMarkdown: string,
): string {
  const title = frontmatter.title.trim() || "無題の記事";
  const description = frontmatter.description.trim();
  const date = frontmatter.date.trim() || todayIsoDate();
  const location = frontmatter.location.trim() || "Tokyo";
  const tags = frontmatter.tags
    .map((tag) => tag?.trim() ?? "")
    .filter(Boolean)
    .slice(0, 2);

  const yamlLines = [
    "---",
    `title: ${formatYamlValue(title)}`,
    ...(description ? [`description: ${formatYamlValue(description)}`] : []),
    `date: ${formatYamlValue(date)}`,
    `location: ${formatYamlValue(location)}`,
    `tags: [${tags.map((tag) => formatYamlValue(tag)).join(", ")}]`,
    "---",
  ];

  const cleanedBody = bodyMarkdown.replace(/\r\n/g, "\n").replace(LEADING_H1_REGEX, "").trim();
  const sections = [yamlLines.join("\n"), `# ${title}`];
  if (cleanedBody) {
    sections.push(cleanedBody);
  }
  return `${sections.join("\n\n")}\n`;
}

export function slugifyInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}
