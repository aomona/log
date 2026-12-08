import type { Editor } from "@tiptap/vue-3";

export type BlockIconName =
  | "text"
  | "h2"
  | "h3"
  | "h4"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "quote"
  | "codeBlock"
  | "divider"
  | "table"
  | "image";

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  group: "basic" | "media";
  icon: BlockIconName;
  shortcut?: string;
  keywords: string[];
  turnIntoSupported?: boolean;
  isActive?: (editor: Editor) => boolean;
  run: (editor: Editor, helpers: { openImageDialog: () => void }) => void;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "paragraph",
    label: "テキスト",
    description: "通常の本文段落を入力します",
    group: "basic",
    icon: "text",
    keywords: ["text", "paragraph", "p", "テキスト", "本文", "段落"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("paragraph"),
    run: (editor) => {
      editor.chain().focus().setParagraph().run();
    },
  },
  {
    id: "heading2",
    label: "見出し 2",
    description: "大きなセクション見出し",
    group: "basic",
    icon: "h2",
    shortcut: "##",
    keywords: ["h2", "heading", "heading2", "見出し", "見出し2", "大見出し"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("heading", { level: 2 }),
    run: (editor) => {
      editor.chain().focus().toggleHeading({ level: 2 }).run();
    },
  },
  {
    id: "heading3",
    label: "見出し 3",
    description: "中サイズのセクション見出し",
    group: "basic",
    icon: "h3",
    shortcut: "###",
    keywords: ["h3", "heading", "heading3", "見出し", "見出し3", "中見出し"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("heading", { level: 3 }),
    run: (editor) => {
      editor.chain().focus().toggleHeading({ level: 3 }).run();
    },
  },
  {
    id: "heading4",
    label: "見出し 4",
    description: "小さなサブ見出し",
    group: "basic",
    icon: "h4",
    shortcut: "####",
    keywords: ["h4", "heading", "heading4", "見出し", "見出し4", "小見出し"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("heading", { level: 4 }),
    run: (editor) => {
      editor.chain().focus().toggleHeading({ level: 4 }).run();
    },
  },
  {
    id: "bulletList",
    label: "箇条書きリスト",
    description: "シンプルな箇条書きを作成します",
    group: "basic",
    icon: "bulletList",
    shortcut: "-",
    keywords: ["bullet", "list", "ul", "箇条書き", "リスト"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("bulletList"),
    run: (editor) => {
      editor.chain().focus().toggleBulletList().run();
    },
  },
  {
    id: "orderedList",
    label: "番号付きリスト",
    description: "順番付きのリストを作成します",
    group: "basic",
    icon: "orderedList",
    shortcut: "1.",
    keywords: ["ordered", "number", "list", "ol", "番号", "番号付き", "リスト"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("orderedList"),
    run: (editor) => {
      editor.chain().focus().toggleOrderedList().run();
    },
  },
  {
    id: "taskList",
    label: "ToDoリスト",
    description: "チェックボックス付きタスク管理",
    group: "basic",
    icon: "taskList",
    shortcut: "[]",
    keywords: ["todo", "task", "check", "checkbox", "チェック", "タスク", "チェックリスト"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("taskList"),
    run: (editor) => {
      editor.chain().focus().toggleTaskList().run();
    },
  },
  {
    id: "blockquote",
    label: "引用",
    description: "テキストを引用ブロックにします",
    group: "basic",
    icon: "quote",
    shortcut: ">",
    keywords: ["quote", "blockquote", "引用"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("blockquote"),
    run: (editor) => {
      editor.chain().focus().toggleBlockquote().run();
    },
  },
  {
    id: "codeBlock",
    label: "コードブロック",
    description: "シンタックス付きのコードスニペット",
    group: "basic",
    icon: "codeBlock",
    shortcut: "```",
    keywords: ["code", "codeblock", "pre", "snippet", "コード", "コードブロック"],
    turnIntoSupported: true,
    isActive: (editor) => editor.isActive("codeBlock"),
    run: (editor) => {
      editor.chain().focus().toggleCodeBlock().run();
    },
  },
  {
    id: "divider",
    label: "区切り線",
    description: "ブロックを視覚的に区切ります",
    group: "basic",
    icon: "divider",
    shortcut: "---",
    keywords: ["divider", "hr", "line", "separator", "区切り", "区切り線", "線"],
    run: (editor) => {
      editor.chain().focus().setHorizontalRule().run();
    },
  },
  {
    id: "image",
    label: "画像",
    description: "R2へアップロードまたはURLから挿入",
    group: "media",
    icon: "image",
    keywords: ["image", "img", "photo", "upload", "r2", "画像", "写真", "アップロード"],
    run: (_editor, helpers) => {
      helpers.openImageDialog();
    },
  },
  {
    id: "table",
    label: "テーブル（表）",
    description: "3×3のシンプルな表を挿入します",
    group: "media",
    icon: "table",
    keywords: ["table", "grid", "表", "テーブル"],
    run: (editor) => {
      editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    },
  },
];

export const TURN_INTO_COMMANDS = SLASH_COMMANDS.filter((item) => item.turnIntoSupported);

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter((item) => {
    if (item.label.toLowerCase().includes(normalized)) return true;
    if (item.description.toLowerCase().includes(normalized)) return true;
    return item.keywords.some((kw) => kw.toLowerCase().includes(normalized));
  });
}

export function getActiveBlockLabel(editor: Editor | undefined): string {
  if (!editor) return "テキスト";
  if (editor.isActive("heading", { level: 2 })) return "見出し 2";
  if (editor.isActive("heading", { level: 3 })) return "見出し 3";
  if (editor.isActive("heading", { level: 4 })) return "見出し 4";
  if (editor.isActive("taskList")) return "ToDo";
  if (editor.isActive("bulletList")) return "箇条書き";
  if (editor.isActive("orderedList")) return "番号リスト";
  if (editor.isActive("blockquote")) return "引用";
  if (editor.isActive("codeBlock")) return "コード";
  return "テキスト";
}
