<script setup lang="ts">
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/vue-3";
import { onMounted, ref, useId, watch } from "vue";
import EditorToolbar from "@/components/EditorToolbar.vue";
import { editorHtmlToMarkdown, markdownToEditorHtml } from "@/lib/markdownSync";

const props = defineProps<{
  title: string;
  bodyMarkdown: string;
  mode: "visual" | "markdown";
}>();

const emit = defineEmits<{
  "update:title": [value: string];
  "update:bodyMarkdown": [value: string];
}>();

const mounted = ref(false);
const surfaceId = useId();
const toolbarAnnouncement = ref("");
let internalSync = false;
let lastSyncedMarkdown = props.bodyMarkdown;

const editor = useEditor({
  content: markdownToEditorHtml(props.bodyMarkdown),
  extensions: [
    StarterKit.configure({
      heading: { levels: [2, 3, 4, 5, 6] },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: "noopener noreferrer",
        },
      },
    }),
    Image.configure({
      HTMLAttributes: {
        loading: "lazy",
      },
    }),
    Placeholder.configure({
      placeholder: "ここから本文を書き始めてください…",
    }),
    Table.configure({
      resizable: false,
    }),
    TableRow,
    TableHeader,
    TableCell,
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
  ],
  onUpdate({ editor: activeEditor }) {
    if (internalSync) return;
    const nextMarkdown = editorHtmlToMarkdown(activeEditor.getHTML());
    lastSyncedMarkdown = nextMarkdown;
    emit("update:bodyMarkdown", nextMarkdown);
  },
});

watch(
  () => props.bodyMarkdown,
  (nextMarkdown) => {
    const activeEditor = editor.value;
    if (!activeEditor) return;
    if (nextMarkdown === lastSyncedMarkdown) return;
    internalSync = true;
    lastSyncedMarkdown = nextMarkdown;
    activeEditor.commands.setContent(markdownToEditorHtml(nextMarkdown), { emitUpdate: false });
    internalSync = false;
  },
);

watch(
  () => props.mode,
  (nextMode) => {
    const activeEditor = editor.value;
    if (!activeEditor) return;
    if (nextMode === "visual") {
      internalSync = true;
      lastSyncedMarkdown = props.bodyMarkdown;
      activeEditor.commands.setContent(markdownToEditorHtml(props.bodyMarkdown), {
        emitUpdate: false,
      });
      internalSync = false;
    }
  },
);

onMounted(() => {
  mounted.value = true;
});

function onRawMarkdownInput(event: Event) {
  const value = (event.target as HTMLTextAreaElement).value;
  emit("update:bodyMarkdown", value);
}

function onTitleInput(event: Event) {
  emit("update:title", (event.target as HTMLInputElement).value);
}

function onAnnounce(message: string) {
  toolbarAnnouncement.value = message;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <EditorToolbar
      v-if="mode === 'visual' && mounted"
      :editor="editor"
      :controls-id="surfaceId"
      @announce="onAnnounce"
    />
    <p role="status" aria-live="polite" class="sr-only">{{ toolbarAnnouncement }}</p>

    <div
      v-if="mode === 'visual'"
      class="rounded-xl border border-black/45 bg-white p-5 [corner-shape:superellipse(2)] sm:p-8 dark:border-white/42 dark:bg-zinc-950"
    >
      <article :id="surfaceId" class="void-md editor-surface w-full">
        <label class="sr-only" for="article-title-visual">記事タイトル</label>
        <input
          id="article-title-visual"
          :value="title"
          type="text"
          placeholder="記事タイトル"
          class="mb-4 block w-full border-0 bg-transparent p-0 text-[2em] leading-[1.3] font-semibold text-inherit placeholder:text-zinc-400 focus:outline-none dark:placeholder:text-zinc-600"
          @input="onTitleInput"
        />
        <EditorContent v-if="mounted && editor" :editor="editor" />
        <div
          v-else
          class="min-h-88 animate-pulse rounded-lg bg-zinc-100/80 dark:bg-zinc-900/60"
          aria-hidden="true"
        ></div>
      </article>
    </div>

    <div
      v-else
      class="flex flex-col gap-3 rounded-xl border border-black/45 bg-white p-4 [corner-shape:superellipse(2)] sm:p-6 dark:border-white/42 dark:bg-zinc-950"
    >
      <div class="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span>Markdownソース（Void拡張記法 `::: tip`, `[[toc]]`, 脚注もそのまま記述可能）</span>
        <span class="tabular-nums">{{ bodyMarkdown.length }} 文字</span>
      </div>
      <label class="sr-only" for="article-title-markdown">記事タイトル</label>
      <input
        id="article-title-markdown"
        :value="title"
        type="text"
        placeholder="記事タイトル"
        class="border-b border-zinc-200 bg-transparent pb-2 text-xl font-semibold text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-200"
        @input="onTitleInput"
      />
      <label class="sr-only" for="article-raw-markdown">Markdown本文</label>
      <textarea
        id="article-raw-markdown"
        :value="bodyMarkdown"
        rows="22"
        spellcheck="false"
        placeholder="## 見出し&#10;&#10;本文をMarkdownで記述します…"
        class="min-h-112 w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50/70 p-4 font-mono text-sm leading-7 text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-100"
        @input="onRawMarkdownInput"
      ></textarea>
    </div>
  </div>
</template>
