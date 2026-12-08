<script setup lang="ts">
import { Upload } from "@lucide/vue";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/vue-3";
import { onMounted, ref, useId, watch } from "vue";
import EditorToolbar from "@/components/EditorToolbar.vue";
import { uploadImageToR2 } from "@/lib/editorApi";
import { editorHtmlToMarkdown, markdownToEditorHtml } from "@/lib/markdownSync";

const props = defineProps<{
  slug: string;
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
const uploadingCount = ref(0);
const uploadError = ref<string | null>(null);
const markdownTextareaRef = ref<HTMLTextAreaElement>();
const markdownFileInputRef = ref<HTMLInputElement>();

let internalSync = false;
let lastSyncedMarkdown = props.bodyMarkdown;

function extractImageFiles(dataTransfer: DataTransfer | null): File[] {
  if (!dataTransfer) return [];
  const files: File[] = [];
  for (const file of Array.from(dataTransfer.files)) {
    if (file.type.startsWith("image/")) {
      files.push(file);
    }
  }
  return files;
}

async function uploadAndInsertIntoVisual(files: File[]) {
  const activeEditor = editor.value;
  if (!activeEditor || files.length === 0) return;

  uploadError.value = null;
  uploadingCount.value += files.length;
  try {
    for (const file of files) {
      const uploaded = await uploadImageToR2(file, { slug: props.slug || undefined });
      activeEditor
        .chain()
        .focus()
        .setImage({ src: uploaded.url, alt: uploaded.alt || undefined })
        .run();
      toolbarAnnouncement.value = "画像をR2へアップロードして挿入しました";
    }
  } catch (error) {
    uploadError.value =
      error instanceof Error ? error.message : "画像のアップロードに失敗しました。";
  } finally {
    uploadingCount.value = Math.max(0, uploadingCount.value - files.length);
  }
}

async function uploadAndInsertIntoMarkdown(files: File[]) {
  if (files.length === 0) return;

  uploadError.value = null;
  uploadingCount.value += files.length;
  try {
    const snippets: string[] = [];
    for (const file of files) {
      const uploaded = await uploadImageToR2(file, { slug: props.slug || undefined });
      const escapedAlt = uploaded.alt.replace(/[[\]]/g, "");
      snippets.push(`![${escapedAlt}](${uploaded.url})`);
    }
    const insertion = snippets.join("\n\n");
    const textarea = markdownTextareaRef.value;
    const current = props.bodyMarkdown;
    if (textarea) {
      const start = textarea.selectionStart ?? current.length;
      const end = textarea.selectionEnd ?? current.length;
      const prefix = start > 0 && current[start - 1] !== "\n" ? "\n\n" : "";
      const suffix = end < current.length && current[end] !== "\n" ? "\n\n" : "";
      const next = `${current.slice(0, start)}${prefix}${insertion}${suffix}${current.slice(end)}`;
      emit("update:bodyMarkdown", next);
    } else {
      emit("update:bodyMarkdown", current ? `${current}\n\n${insertion}` : insertion);
    }
    toolbarAnnouncement.value = "画像をR2へアップロードしてMarkdownに挿入しました";
  } catch (error) {
    uploadError.value =
      error instanceof Error ? error.message : "画像のアップロードに失敗しました。";
  } finally {
    uploadingCount.value = Math.max(0, uploadingCount.value - files.length);
  }
}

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
      placeholder:
        "ここから本文を書き始めてください…（画像の貼り付け・ドロップでR2へアップロード）",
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
  editorProps: {
    handleDrop(_view, event) {
      const files = extractImageFiles(event.dataTransfer);
      if (files.length === 0) return false;
      event.preventDefault();
      void uploadAndInsertIntoVisual(files);
      return true;
    },
    handlePaste(_view, event) {
      const files = extractImageFiles(event.clipboardData);
      if (files.length === 0) return false;
      event.preventDefault();
      void uploadAndInsertIntoVisual(files);
      return true;
    },
  },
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

function onMarkdownPaste(event: ClipboardEvent) {
  const files = extractImageFiles(event.clipboardData);
  if (files.length === 0) return;
  event.preventDefault();
  void uploadAndInsertIntoMarkdown(files);
}

function onMarkdownDrop(event: DragEvent) {
  const files = extractImageFiles(event.dataTransfer);
  if (files.length === 0) return;
  event.preventDefault();
  void uploadAndInsertIntoMarkdown(files);
}

function onMarkdownFilePicked(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = "";
  if (files.length > 0) {
    void uploadAndInsertIntoMarkdown(files);
  }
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
      :slug="slug"
      @announce="onAnnounce"
    />
    <p role="status" aria-live="polite" class="sr-only">{{ toolbarAnnouncement }}</p>

    <div
      v-if="uploadingCount > 0"
      role="status"
      aria-live="polite"
      class="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
    >
      <Upload class="size-3.5 animate-pulse" aria-hidden="true" />
      <span>画像を Cloudflare R2 へアップロード中…</span>
    </div>

    <div
      v-if="uploadError"
      role="alert"
      class="flex items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-50/70 px-3 py-2 text-xs text-red-800 dark:border-red-400/35 dark:bg-red-950/40 dark:text-red-200"
    >
      <span>{{ uploadError }}</span>
      <button
        type="button"
        class="cursor-pointer underline underline-offset-4"
        @click="uploadError = null"
      >
        閉じる
      </button>
    </div>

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
      <div
        class="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400"
      >
        <span>Markdownソース（画像の貼り付け・ドロップでR2へアップロード可能）</span>
        <div class="flex items-center gap-3">
          <input
            ref="markdownFileInputRef"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
            multiple
            class="sr-only"
            @change="onMarkdownFilePicked"
          />
          <button
            type="button"
            :disabled="uploadingCount > 0"
            class="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-zinc-400 px-2.5 py-0.5 text-xs text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            @click="markdownFileInputRef?.click()"
          >
            <Upload class="size-3" aria-hidden="true" />
            <span>画像をR2へアップロード</span>
          </button>
          <span class="tabular-nums">{{ bodyMarkdown.length }} 文字</span>
        </div>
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
        ref="markdownTextareaRef"
        :value="bodyMarkdown"
        rows="22"
        spellcheck="false"
        placeholder="## 見出し&#10;&#10;本文をMarkdownで記述します…"
        class="min-h-112 w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50/70 p-4 font-mono text-sm leading-7 text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-100"
        @input="onRawMarkdownInput"
        @paste="onMarkdownPaste"
        @drop="onMarkdownDrop"
      ></textarea>
    </div>
  </div>
</template>
