import type { CommitMessageResult, LlmProvider } from "@/types/editor";

export interface CommitMessageInput {
  slug: string;
  title: string;
  previousMarkdown: string | null;
  nextMarkdown: string;
  isNewArticle: boolean;
}

export interface LlmCommitConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

const MAX_DIFF_CHARS = 3800;

export function buildCompactDiff(previousMarkdown: string | null, nextMarkdown: string): string {
  if (!previousMarkdown) {
    const preview = nextMarkdown.trim().slice(0, MAX_DIFF_CHARS);
    return `NEW FILE:\n${preview}`;
  }

  const prevLines = previousMarkdown.split("\n");
  const nextLines = nextMarkdown.split("\n");
  const prevCounts = new Map<string, number>();
  for (const line of prevLines) {
    prevCounts.set(line, (prevCounts.get(line) ?? 0) + 1);
  }
  const nextCounts = new Map<string, number>();
  for (const line of nextLines) {
    nextCounts.set(line, (nextCounts.get(line) ?? 0) + 1);
  }

  const removed: string[] = [];
  for (const line of prevLines) {
    const remainingInNext = nextCounts.get(line) ?? 0;
    if (remainingInNext > 0) {
      nextCounts.set(line, remainingInNext - 1);
    } else if (line.trim()) {
      removed.push(`- ${line}`);
    }
  }

  const added: string[] = [];
  for (const line of nextLines) {
    const remainingInPrev = prevCounts.get(line) ?? 0;
    if (remainingInPrev > 0) {
      prevCounts.set(line, remainingInPrev - 1);
    } else if (line.trim()) {
      added.push(`+ ${line}`);
    }
  }

  const combined = [...removed, ...added].join("\n").trim();
  if (!combined) {
    return "Whitespace or formatting adjustments only.";
  }
  return combined.slice(0, MAX_DIFF_CHARS);
}

export function buildFallbackCommitMessage(input: CommitMessageInput): string {
  const label = input.title.trim() || input.slug;
  const verb = input.isNewArticle || !input.previousMarkdown ? "add" : "update";
  const candidate = `docs(${input.slug}): ${verb} ${label}`;
  return candidate.length > 72 ? `${candidate.slice(0, 69)}...` : candidate;
}

export function sanitizeCommitMessage(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, ""))
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);

  if (!cleaned) return fallback;

  const unwrapped = cleaned
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^commit message:\s*/i, "")
    .trim();

  if (!unwrapped) return fallback;
  return unwrapped.length > 72 ? unwrapped.slice(0, 72).trimEnd() : unwrapped;
}

function buildPrompts(input: CommitMessageInput): { system: string; user: string } {
  const diff = buildCompactDiff(input.previousMarkdown, input.nextMarkdown);
  const system = [
    "You write a single concise Git commit message for a personal blog article Markdown file.",
    "Rules:",
    "- Output ONLY one single-line commit subject, with no quotes, no markdown fences, and no explanation.",
    `- Use Conventional Commits format: docs(${input.slug}): <concise summary>`,
    "- Keep it under 72 characters.",
    "- Match the language of the article content (Japanese is preferred for Japanese articles) for the summary after the colon.",
    "- Describe what actually changed in the draft.",
  ].join("\n");

  const user = [
    `Article slug: ${input.slug}`,
    `Title: ${input.title || "(untitled)"}`,
    `Operation: ${input.isNewArticle || !input.previousMarkdown ? "create draft" : "update draft"}`,
    "",
    "Diff:",
    diff,
  ].join("\n");

  return { system, user };
}

async function callOpenAiCompatible(
  config: LlmCommitConfig,
  system: string,
  user: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const baseUrl = (config.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const endpoint = baseUrl.endsWith("/chat/completions") ? baseUrl : `${baseUrl}/chat/completions`;
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  const requestWithBody = (body: Record<string, unknown>) =>
    fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify(body),
    });

  let response = await requestWithBody({
    model: config.model,
    temperature: 0.2,
    max_completion_tokens: 120,
    messages,
  });

  // Newer OpenAI models may reject temperature or older OpenAI-compatible gateways may reject max_completion_tokens.
  if (response.status === 400) {
    response = await requestWithBody({
      model: config.model,
      messages,
    });
  }

  if (!response.ok) {
    throw new Error(`OpenAI API error: ${response.status}`);
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content ?? "";
}

async function callAnthropic(
  config: LlmCommitConfig,
  system: string,
  user: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const baseUrl = (config.baseUrl || "https://api.anthropic.com").replace(/\/+$/, "");
  const endpoint = baseUrl.endsWith("/messages") ? baseUrl : `${baseUrl}/v1/messages`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      model: config.model,
      max_tokens: 80,
      temperature: 0.2,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Anthropic API error: ${response.status}`);
  }
  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  return data.content?.find((block) => block.type === "text")?.text ?? "";
}

async function callGemini(
  config: LlmCommitConfig,
  system: string,
  user: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const baseUrl = (config.baseUrl || "https://generativelanguage.googleapis.com").replace(
    /\/+$/,
    "",
  );
  const endpoint = `${baseUrl}/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.apiKey,
    },
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 80,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }
  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

export async function generateCommitMessage(
  input: CommitMessageInput,
  config: LlmCommitConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<CommitMessageResult> {
  const fallback = buildFallbackCommitMessage(input);
  if (!config.apiKey) {
    return { message: fallback, source: "fallback" };
  }

  const { system, user } = buildPrompts(input);
  try {
    let raw = "";
    if (config.provider === "anthropic") {
      raw = await callAnthropic(config, system, user, fetchImpl);
    } else if (config.provider === "gemini") {
      raw = await callGemini(config, system, user, fetchImpl);
    } else {
      raw = await callOpenAiCompatible(config, system, user, fetchImpl);
    }
    const sanitized = sanitizeCommitMessage(raw, fallback);
    return {
      message: sanitized,
      source: sanitized === fallback && !raw.trim() ? "fallback" : "llm",
      provider: config.provider,
      model: config.model,
    };
  } catch {
    return {
      message: fallback,
      source: "fallback",
      provider: config.provider,
      model: config.model,
    };
  }
}
