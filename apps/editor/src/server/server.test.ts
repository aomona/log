import { describe, expect, it } from "vite-plus/test";
import {
  buildCompactDiff,
  buildFallbackCommitMessage,
  generateCommitMessage,
  sanitizeCommitMessage,
} from "@/server/commitMessage";
import {
  articleBranchName,
  articleFilePath,
  decodeUtf8Base64,
  encodeUtf8Base64,
  validateSlug,
} from "@/server/github";
import {
  buildImageObjectKey,
  deriveAltFromFilename,
  detectImageTypeFromBytes,
  isValidImageObjectKey,
  resolvePublicImageUrl,
  validateImageUpload,
} from "@/server/images";
import { decryptSession, encryptSession, parseCookieHeader } from "@/server/session";

describe("editor session encryption", () => {
  it("encrypts and decrypts session payloads with AES-GCM", async () => {
    const secret = "test-secret-key-for-session";
    const token = await encryptSession(
      {
        accessToken: "gho_example_token",
        user: {
          login: "aomona",
          name: "Aomona",
          avatarUrl: "https://avatars.githubusercontent.com/u/1",
          htmlUrl: "https://github.com/aomona",
        },
      },
      secret,
      1_700_000_000_000,
    );

    const decoded = await decryptSession(token, secret, 1_700_000_001_000);
    expect(decoded?.accessToken).toBe("gho_example_token");
    expect(decoded?.user.login).toBe("aomona");

    const wrongSecret = await decryptSession(token, "wrong-secret", 1_700_000_001_000);
    expect(wrongSecret).toBeNull();

    const expired = await decryptSession(
      token,
      secret,
      1_700_000_000_000 + 1000 * 60 * 60 * 24 * 8,
    );
    expect(expired).toBeNull();
  });

  it("parses cookie headers safely", () => {
    const map = parseCookieHeader("foo=bar; log_editor_session=abc%3D123; empty=");
    expect(map.get("foo")).toBe("bar");
    expect(map.get("log_editor_session")).toBe("abc=123");
    expect(map.get("empty")).toBe("");
  });
});

describe("github helpers", () => {
  it("validates slugs and constructs branch and file paths", () => {
    expect(validateSlug("My-First-Note")).toBe("my-first-note");
    expect(articleBranchName("hello-world")).toBe("article/hello-world");
    expect(articleFilePath("pages/articles/", "hello-world")).toBe("pages/articles/hello-world.md");
    expect(() => validateSlug("../secret")).toThrow();
    expect(() => validateSlug("日本語")).toThrow();
  });

  it("round-trips UTF-8 Japanese markdown via base64", () => {
    const source = "# 朝のコーヒー\n\n絵文字や日本語も正しく変換される☕️";
    const encoded = encodeUtf8Base64(source);
    expect(decodeUtf8Base64(encoded)).toBe(source);
  });
});

describe("LLM commit message generation", () => {
  it("builds compact diffs and sanitizes raw LLM responses", () => {
    const diff = buildCompactDiff("# タイトル\n\n古い文章", "# タイトル\n\n新しい文章");
    expect(diff).toContain("- 古い文章");
    expect(diff).toContain("+ 新しい文章");

    const fallback = buildFallbackCommitMessage({
      slug: "morning-coffee",
      title: "朝のコーヒー",
      previousMarkdown: null,
      nextMarkdown: "# 朝のコーヒー",
      isNewArticle: true,
    });
    expect(fallback).toBe("docs(morning-coffee): add 朝のコーヒー");
    expect(
      sanitizeCommitMessage(
        '```text\n"docs(morning-coffee): 朝のコーヒーの下書きを追加"\n```',
        fallback,
      ),
    ).toBe("docs(morning-coffee): 朝のコーヒーの下書きを追加");
  });

  it("supports openai, anthropic, and gemini providers", async () => {
    const input = {
      slug: "rainy-walk",
      title: "雨の日の散歩",
      previousMarkdown: "# 雨の日の散歩\n\n最初のメモ",
      nextMarkdown: "# 雨の日の散歩\n\n最初のメモ\n\n傘について追記",
      isNewArticle: false,
    };

    const openaiFetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "docs(rainy-walk): 傘についての段落を追記" } }],
        }),
        { status: 200 },
      )) as typeof fetch;

    const openaiResult = await generateCommitMessage(
      input,
      { provider: "openai", apiKey: "sk-test", model: "gpt-4o-mini" },
      openaiFetch,
    );
    expect(openaiResult.source).toBe("llm");
    expect(openaiResult.message).toBe("docs(rainy-walk): 傘についての段落を追記");

    const anthropicFetch = (async () =>
      new Response(
        JSON.stringify({
          content: [{ type: "text", text: "docs(rainy-walk): 雨の日の散歩の下書きを更新" }],
        }),
        { status: 200 },
      )) as typeof fetch;

    const anthropicResult = await generateCommitMessage(
      input,
      { provider: "anthropic", apiKey: "sk-ant-test", model: "claude-haiku-4-5" },
      anthropicFetch,
    );
    expect(anthropicResult.source).toBe("llm");
    expect(anthropicResult.message).toBe("docs(rainy-walk): 雨の日の散歩の下書きを更新");

    const geminiFetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: "docs(rainy-walk): 傘のエピソードを追加" }],
              },
            },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;

    const geminiResult = await generateCommitMessage(
      input,
      { provider: "gemini", apiKey: "AIza-test", model: "gemini-2.5-flash" },
      geminiFetch,
    );
    expect(geminiResult.source).toBe("llm");
    expect(geminiResult.message).toBe("docs(rainy-walk): 傘のエピソードを追加");
  });

  it("falls back cleanly when API key is missing or provider errors", async () => {
    const input = {
      slug: "winter-note",
      title: "冬のメモ",
      previousMarkdown: null,
      nextMarkdown: "# 冬のメモ",
      isNewArticle: true,
    };
    const noKey = await generateCommitMessage(input, {
      provider: "openai",
      apiKey: "",
      model: "gpt-4o-mini",
    });
    expect(noKey.source).toBe("fallback");
    expect(noKey.message).toBe("docs(winter-note): add 冬のメモ");

    const failingFetch = (async () =>
      new Response("rate limited", { status: 429 })) as typeof fetch;
    const failed = await generateCommitMessage(
      input,
      { provider: "gemini", apiKey: "test-key", model: "gemini-2.5-flash" },
      failingFetch,
    );
    expect(failed.source).toBe("fallback");
    expect(failed.message).toBe("docs(winter-note): add 冬のメモ");
  });

  it("retries OpenAI requests without optional sampling params on 400", async () => {
    const input = {
      slug: "night-walk",
      title: "夜の散歩",
      previousMarkdown: null,
      nextMarkdown: "# 夜の散歩\n\n星が見えた。",
      isNewArticle: true,
    };

    const calls: Array<Record<string, unknown>> = [];
    const retryFetch = (async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      calls.push(body);
      if (calls.length === 1) {
        return new Response(JSON.stringify({ error: { message: "Unsupported parameter" } }), {
          status: 400,
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "docs(night-walk): 夜の散歩の下書きを追加" } }],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const result = await generateCommitMessage(
      input,
      { provider: "openai", apiKey: "sk-test", model: "gpt-6-luna" },
      retryFetch,
    );

    expect(calls).toHaveLength(2);
    expect(calls[0]?.model).toBe("gpt-6-luna");
    expect(calls[1]).not.toHaveProperty("temperature");
    expect(result.source).toBe("llm");
    expect(result.model).toBe("gpt-6-luna");
    expect(result.message).toBe("docs(night-walk): 夜の散歩の下書きを追加");
  });
});

describe("R2 image upload helpers", () => {
  it("detects PNG/JPEG magic bytes and rejects SVG/unsupported files", () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(detectImageTypeFromBytes(pngBytes)).toBe("image/png");
    expect(
      validateImageUpload({ declaredType: "image/png", size: pngBytes.length, bytes: pngBytes }),
    ).toEqual({ contentType: "image/png", extension: "png" });

    const svgBytes = new TextEncoder().encode("<svg><script>alert(1)</script></svg>");
    expect(() =>
      validateImageUpload({
        declaredType: "image/svg+xml",
        size: svgBytes.length,
        bytes: svgBytes,
      }),
    ).toThrow();
  });

  it("builds safe R2 object keys and public URLs", () => {
    const key = buildImageObjectKey({
      slug: "Morning Coffee!",
      extension: "webp",
      now: new Date("2026-12-09T00:00:00Z"),
      randomId: "a1b2c3d4e5f6",
    });
    expect(key).toBe("articles/morning-coffee/20261209-a1b2c3d4e5f6.webp");
    expect(isValidImageObjectKey(key)).toBe(true);
    expect(isValidImageObjectKey("articles/../secret.png")).toBe(false);
    expect(
      resolvePublicImageUrl({
        key,
        r2PublicUrl: "",
        requestOrigin: "https://editor.log.aomona.me",
      }),
    ).toBe(
      "https://editor.log.aomona.me/images/articles/morning-coffee/20261209-a1b2c3d4e5f6.webp",
    );
    expect(
      resolvePublicImageUrl({
        key,
        r2PublicUrl: "https://media.log.aomona.me/",
        requestOrigin: "https://editor.log.aomona.me",
      }),
    ).toBe("https://media.log.aomona.me/articles/morning-coffee/20261209-a1b2c3d4e5f6.webp");
    expect(deriveAltFromFilename("coffee_cup-photo.webp")).toBe("coffee cup photo");
  });
});
