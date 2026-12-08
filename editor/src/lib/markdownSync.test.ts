import { describe, expect, it } from "vite-plus/test";
import {
  parseArticleMarkdown,
  serializeArticleMarkdown,
  slugifyInput,
} from "@/lib/articleDocument";
import { editorHtmlToMarkdown, markdownToEditorHtml } from "@/lib/markdownSync";

describe("articleDocument frontmatter parser and serializer", () => {
  it("parses standard log. frontmatter and strips synced leading h1", () => {
    const raw = [
      "---",
      "title: 日帰りの荷物を小さくまとめる",
      "description: 出発前の荷物と、実際に使ったものを記録する。",
      "date: 2026-11-29",
      "location: Kyoto",
      "tags: [notes, web]",
      "---",
      "",
      "# 日帰りの荷物を小さくまとめる",
      "",
      "天気予報を見て傘とノートを入れた。",
    ].join("\n");

    const parsed = parseArticleMarkdown(raw);
    expect(parsed.frontmatter).toEqual({
      title: "日帰りの荷物を小さくまとめる",
      description: "出発前の荷物と、実際に使ったものを記録する。",
      date: "2026-11-29",
      location: "Kyoto",
      tags: ["notes", "web"],
    });
    expect(parsed.body).toBe("天気予報を見て傘とノートを入れた。");
  });

  it("serializes frontmatter and keeps h1 synchronized with title", () => {
    const output = serializeArticleMarkdown(
      {
        title: "新しい記事: メモ",
        description: "テストの説明",
        date: "2026-12-09",
        location: "Tokyo",
        tags: ["notes", "dev"],
      },
      "## 見出し\n\n本文です。",
    );

    expect(output).toContain('title: "新しい記事: メモ"');
    expect(output).toContain("tags: [notes, dev]");
    expect(output).toContain("# 新しい記事: メモ\n\n## 見出し\n\n本文です。\n");
  });

  it("slugifies ascii strings cleanly", () => {
    expect(slugifyInput("  Hello, World 2026! ")).toBe("hello-world-2026");
  });
});

describe("markdownSync bidirectional conversion", () => {
  it("converts markdown elements into Tiptap HTML and back to clean markdown", () => {
    const source = [
      "## 見出し",
      "",
      "通常の段落に **太字** と _斜体_ と ~~打消し~~ と `code` がある。",
      "",
      "- 箇条書き1",
      "- 箇条書き2",
      "",
      "> 引用のテキスト",
      "",
      "```ts",
      "const count = 42;",
      "```",
    ].join("\n");

    const html = markdownToEditorHtml(source);
    expect(html).toContain("<h2>見出し</h2>");
    expect(html).toContain("<strong>太字</strong>");
    expect(html).toContain('class="language-ts"');

    const roundTripped = editorHtmlToMarkdown(html);
    expect(roundTripped).toContain("## 見出し");
    expect(roundTripped).toContain("**太字**");
    expect(roundTripped).toContain("```ts\nconst count = 42;\n```");
    expect(roundTripped).toContain("> 引用のテキスト");
  });

  it("round-trips task lists and tables", () => {
    const source = [
      "- [x] 完了したタスク",
      "- [ ] 未完了のタスク",
      "",
      "| 項目 | 値 |",
      "| --- | --- |",
      "| A | 100 |",
    ].join("\n");

    const html = markdownToEditorHtml(source);
    expect(html).toContain('data-type="taskList"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain("<table>");

    const markdown = editorHtmlToMarkdown(html);
    expect(markdown).toContain("- [x] 完了したタスク");
    expect(markdown).toContain("- [ ] 未完了のタスク");
    expect(markdown).toContain("| 項目 | 値 |");
    expect(markdown).toContain("| A | 100 |");
  });
});
