export interface LocalDraftRecord {
  slug: string;
  markdown: string;
  updatedAt: string;
  remoteMarkdown: string | null;
}

const DRAFT_KEY_PREFIX = "log-editor:draft:";
const INDEX_KEY = "log-editor:draft-index";

function hasStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readIndex(): string[] {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function writeIndex(slugs: string[]): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(INDEX_KEY, JSON.stringify([...new Set(slugs)]));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadLocalDraft(slug: string): LocalDraftRecord | null {
  if (!hasStorage() || !slug) return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_KEY_PREFIX}${slug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalDraftRecord;
    if (typeof parsed.markdown !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalDraft(record: LocalDraftRecord): void {
  if (!hasStorage() || !record.slug) return;
  try {
    window.localStorage.setItem(`${DRAFT_KEY_PREFIX}${record.slug}`, JSON.stringify(record));
    const index = readIndex();
    if (!index.includes(record.slug)) {
      writeIndex([record.slug, ...index]);
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearLocalDraft(slug: string): void {
  if (!hasStorage() || !slug) return;
  try {
    window.localStorage.removeItem(`${DRAFT_KEY_PREFIX}${slug}`);
    writeIndex(readIndex().filter((item) => item !== slug));
  } catch {
    // Ignore storage errors cleanly
  }
}

export function listLocalDrafts(): LocalDraftRecord[] {
  if (!hasStorage()) return [];
  const results: LocalDraftRecord[] = [];
  for (const slug of readIndex()) {
    const draft = loadLocalDraft(slug);
    if (draft) results.push(draft);
  }
  return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
