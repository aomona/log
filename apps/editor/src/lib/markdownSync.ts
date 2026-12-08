import MarkdownIt from "markdown-it";
import TurndownService from "turndown";

const mdParser = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: false,
  typographer: false,
});

function convertTaskListHtml(html: string): string {
  return html.replace(/<ul>([\s\S]*?)<\/ul>/g, (fullMatch, inner: string) => {
    if (!/<li>\s*(?:<p>)?\[[ xX]\]\s+/.test(inner)) {
      return fullMatch;
    }
    const items = inner.replace(
      /<li>(\s*(?:<p>)?)\[([ xX])\]\s+([\s\S]*?)<\/li>/g,
      (_m, _prefix: string, mark: string, content: string) => {
        const checked = mark.toLowerCase() === "x" ? "true" : "false";
        const body = content.replace(/<\/p>\s*$/, "").trim();
        return `<li data-type="taskItem" data-checked="${checked}"><p>${body}</p></li>`;
      },
    );
    return `<ul data-type="taskList">${items}</ul>`;
  });
}

export function markdownToEditorHtml(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed) return "<p></p>";
  const rendered = mdParser.render(trimmed);
  return convertTaskListHtml(rendered);
}

function createTurndown(): TurndownService {
  const service = new TurndownService({
    headingStyle: "atx",
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "_",
    strongDelimiter: "**",
  });

  service.addRule("strikethrough", {
    filter: ["del", "s"],
    replacement(content) {
      return content ? `~~${content}~~` : "";
    },
  });

  service.addRule("fencedCodeBlockWithLang", {
    filter(node) {
      return (
        node.nodeName === "PRE" && Boolean(node.firstChild) && node.firstChild?.nodeName === "CODE"
      );
    },
    replacement(_content, node) {
      const codeNode = node.firstChild as Element;
      const className = codeNode.getAttribute("class") || "";
      const langMatch = className.match(/language-([^\s]+)/);
      const lang = langMatch ? langMatch[1] : "";
      const code = (codeNode.textContent ?? "").replace(/\n$/, "");
      const fence = code.includes("```") ? "~~~~" : "```";
      return `\n\n${fence}${lang}\n${code}\n${fence}\n\n`;
    },
  });

  service.addRule("tiptapTaskList", {
    filter(node) {
      return node.nodeName === "UL" && node.getAttribute("data-type") === "taskList";
    },
    replacement(content) {
      return `\n\n${content.trim()}\n\n`;
    },
  });

  service.addRule("tiptapTaskItem", {
    filter(node) {
      return node.nodeName === "LI" && node.getAttribute("data-type") === "taskItem";
    },
    replacement(content, node) {
      const element = node as Element;
      const checked = element.getAttribute("data-checked") === "true";
      const text = content.trim().replace(/\n+/g, "\n  ");
      return `- [${checked ? "x" : " "}] ${text}\n`;
    },
  });

  service.addRule("gfmTable", {
    filter: "table",
    replacement(_content, node) {
      const table = node as Element;
      const rows = Array.from(table.querySelectorAll("tr"));
      if (rows.length === 0) return "";

      const matrix = rows.map((row) =>
        Array.from(row.children)
          .filter((cell) => cell.nodeName === "TH" || cell.nodeName === "TD")
          .map((cell) =>
            service.turndown(cell.innerHTML).replace(/\n+/g, " ").replace(/\|/g, "\\|").trim(),
          ),
      );

      const columnCount = Math.max(...matrix.map((r) => r.length), 0);
      if (columnCount === 0) return "";

      const normalizeRow = (cells: string[]) => {
        const padded = [...cells];
        while (padded.length < columnCount) padded.push("");
        return `| ${padded.join(" | ")} |`;
      };

      const header = normalizeRow(matrix[0] ?? []);
      const separator = `| ${Array.from({ length: columnCount }, () => "---").join(" | ")} |`;
      const body = matrix.slice(1).map(normalizeRow);
      return `\n\n${[header, separator, ...body].join("\n")}\n\n`;
    },
  });

  return service;
}

const turndown = createTurndown();

export function editorHtmlToMarkdown(html: string): string {
  const trimmed = html.trim();
  if (!trimmed || trimmed === "<p></p>") return "";
  return turndown
    .turndown(trimmed)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
