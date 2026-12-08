<script setup lang="ts">
import {
  Bold,
  Code,
  FileCode2,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Undo2,
  Upload,
} from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { onMounted, onUnmounted, ref, useId } from "vue";
import { attachLightDismissFallback } from "@/lib/dialogFallback";
import { listUploadedImages, uploadImageToR2 } from "@/lib/editorApi";
import type { UploadedImageInfo } from "@/types/editor";

const props = defineProps<{
  editor: Editor | undefined;
  controlsId: string;
  slug: string;
}>();

const emit = defineEmits<{
  announce: [message: string];
}>();

const toolbarRef = ref<HTMLElement>();
const linkDialogRef = ref<HTMLDialogElement>();
const linkDialogTitleId = useId();
const linkUrlInput = ref("");
const linkKind = ref<"link" | "image">("link");
const linkAltInput = ref("");
const fileInputRef = ref<HTMLInputElement>();
const uploadingImage = ref(false);
const uploadError = ref<string | null>(null);
const recentImages = ref<UploadedImageInfo[]>([]);
const loadingImages = ref(false);

let cleanupFallback: (() => void) | null = null;
let cleanupDialogDismiss: (() => void) | null = null;

function installFocusgroupFallback(bar: HTMLElement) {
  if ("focusGroup" in HTMLElement.prototype) return;
  const getItems = () => Array.from(bar.querySelectorAll<HTMLButtonElement>("button"));
  const items = getItems();
  items.forEach((button, index) => {
    button.tabIndex = index === 0 ? 0 : -1;
  });

  const onFocusIn = (event: FocusEvent) => {
    const currentItems = getItems();
    const target = event.target as HTMLButtonElement | null;
    if (!target || !currentItems.includes(target)) return;
    currentItems.forEach((button) => {
      button.tabIndex = button === target ? 0 : -1;
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const currentItems = getItems();
    const currentIndex = currentItems.findIndex((item) => item === document.activeElement);
    if (currentIndex === -1) return;
    const rtl = getComputedStyle(bar).direction === "rtl";
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + (rtl ? -1 : 1) + currentItems.length) % currentItems.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex + (rtl ? 1 : -1) + currentItems.length) % currentItems.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = currentItems.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    currentItems.forEach((button, idx) => {
      button.tabIndex = idx === nextIndex ? 0 : -1;
    });
    currentItems[nextIndex]?.focus();
  };

  bar.addEventListener("focusin", onFocusIn);
  bar.addEventListener("keydown", onKeyDown);
  cleanupFallback = () => {
    bar.removeEventListener("focusin", onFocusIn);
    bar.removeEventListener("keydown", onKeyDown);
  };
}

onMounted(() => {
  if (toolbarRef.value) {
    installFocusgroupFallback(toolbarRef.value);
  }
  cleanupDialogDismiss = attachLightDismissFallback(linkDialogRef.value);
});

onUnmounted(() => {
  cleanupFallback?.();
  cleanupDialogDismiss?.();
});

function runToggle(action: () => void) {
  if (!props.editor) return;
  action();
}

async function loadRecentImages() {
  loadingImages.value = true;
  try {
    recentImages.value = await listUploadedImages(props.slug || undefined);
  } catch {
    recentImages.value = [];
  } finally {
    loadingImages.value = false;
  }
}

function openMediaDialog(kind: "link" | "image") {
  if (!props.editor) return;
  linkKind.value = kind;
  linkAltInput.value = "";
  uploadError.value = null;
  if (kind === "link") {
    linkUrlInput.value = (props.editor.getAttributes("link").href as string | undefined) ?? "";
  } else {
    linkUrlInput.value = "";
    void loadRecentImages();
  }
  linkDialogRef.value?.showModal();
}

function closeMediaDialog() {
  linkDialogRef.value?.close();
}

async function handleImageFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !props.editor) return;

  uploadingImage.value = true;
  uploadError.value = null;
  try {
    const uploaded = await uploadImageToR2(file, {
      slug: props.slug || undefined,
      alt: linkAltInput.value.trim() || undefined,
    });
    props.editor
      .chain()
      .focus()
      .setImage({ src: uploaded.url, alt: uploaded.alt || undefined })
      .run();
    emit("announce", "画像をR2へアップロードして挿入しました");
    closeMediaDialog();
  } catch (error) {
    uploadError.value =
      error instanceof Error ? error.message : "画像のアップロードに失敗しました。";
  } finally {
    uploadingImage.value = false;
  }
}

function insertUploadedImage(image: UploadedImageInfo) {
  if (!props.editor) return;
  props.editor
    .chain()
    .focus()
    .setImage({ src: image.url, alt: image.alt || linkAltInput.value.trim() || undefined })
    .run();
  emit("announce", "画像を挿入しました");
  closeMediaDialog();
}

function submitMediaDialog() {
  const editor = props.editor;
  if (!editor) return;
  const trimmed = linkUrlInput.value.trim();

  if (linkKind.value === "link") {
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      emit("announce", "リンクを解除しました");
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
      emit("announce", "リンクを設定しました");
    }
  } else if (trimmed) {
    editor
      .chain()
      .focus()
      .setImage({ src: trimmed, alt: linkAltInput.value.trim() || undefined })
      .run();
    emit("announce", "画像を挿入しました");
  }
  closeMediaDialog();
}

function insertTable() {
  if (!props.editor) return;
  props.editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  emit("announce", "表を挿入しました");
}

function insertHorizontalRule() {
  if (!props.editor) return;
  props.editor.chain().focus().setHorizontalRule().run();
  emit("announce", "区切り線を挿入しました");
}

function runUndo() {
  if (!props.editor || !props.editor.can().undo()) return;
  props.editor.chain().focus().undo().run();
  emit("announce", "元に戻しました");
}

function runRedo() {
  if (!props.editor || !props.editor.can().redo()) return;
  props.editor.chain().focus().redo().run();
  emit("announce", "やり直しました");
}
</script>

<template>
  <div
    ref="toolbarRef"
    role="toolbar"
    focusgroup="toolbar wrap"
    aria-label="書式ツールバー"
    :aria-controls="controlsId"
    class="flex flex-wrap items-center gap-1 rounded-xl border border-zinc-300 bg-zinc-50/75 p-1.5 dark:border-zinc-800 dark:bg-zinc-900/60"
  >
    <div role="group" aria-label="見出し" class="flex items-center gap-0.5">
      <button
        type="button"
        class="toolbar-btn"
        aria-label="見出し2"
        title="見出し2"
        :aria-pressed="editor?.isActive('heading', { level: 2 }) ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleHeading({ level: 2 }).run())"
      >
        <Heading2 class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="見出し3"
        title="見出し3"
        :aria-pressed="editor?.isActive('heading', { level: 3 }) ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleHeading({ level: 3 }).run())"
      >
        <Heading3 class="size-4" aria-hidden="true" />
      </button>
    </div>

    <span role="separator" aria-orientation="vertical" class="toolbar-sep"></span>

    <div role="group" aria-label="文字装飾" class="flex items-center gap-0.5">
      <button
        type="button"
        class="toolbar-btn"
        aria-label="太字"
        title="太字"
        :aria-pressed="editor?.isActive('bold') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleBold().run())"
      >
        <Bold class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="斜体"
        title="斜体"
        :aria-pressed="editor?.isActive('italic') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleItalic().run())"
      >
        <Italic class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="取り消し線"
        title="取り消し線"
        :aria-pressed="editor?.isActive('strike') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleStrike().run())"
      >
        <Strikethrough class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="インラインコード"
        title="インラインコード"
        :aria-pressed="editor?.isActive('code') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleCode().run())"
      >
        <Code class="size-4" aria-hidden="true" />
      </button>
    </div>

    <span role="separator" aria-orientation="vertical" class="toolbar-sep"></span>

    <div role="group" aria-label="リストとブロック" class="flex items-center gap-0.5">
      <button
        type="button"
        class="toolbar-btn"
        aria-label="箇条書きリスト"
        title="箇条書きリスト"
        :aria-pressed="editor?.isActive('bulletList') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleBulletList().run())"
      >
        <List class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="番号付きリスト"
        title="番号付きリスト"
        :aria-pressed="editor?.isActive('orderedList') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleOrderedList().run())"
      >
        <ListOrdered class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="チェックリスト"
        title="チェックリスト"
        :aria-pressed="editor?.isActive('taskList') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleTaskList().run())"
      >
        <ListChecks class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="引用"
        title="引用"
        :aria-pressed="editor?.isActive('blockquote') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleBlockquote().run())"
      >
        <Quote class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="コードブロック"
        title="コードブロック"
        :aria-pressed="editor?.isActive('codeBlock') ? 'true' : 'false'"
        @click="runToggle(() => editor?.chain().focus().toggleCodeBlock().run())"
      >
        <FileCode2 class="size-4" aria-hidden="true" />
      </button>
    </div>

    <span role="separator" aria-orientation="vertical" class="toolbar-sep"></span>

    <div role="group" aria-label="挿入" class="flex items-center gap-0.5">
      <button
        type="button"
        class="toolbar-btn"
        aria-label="リンクを挿入"
        title="リンクを挿入"
        @click="openMediaDialog('link')"
      >
        <Link2 class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="画像を挿入"
        title="画像を挿入"
        @click="openMediaDialog('image')"
      >
        <ImageIcon class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="表を挿入"
        title="表を挿入"
        @click="insertTable"
      >
        <TableIcon class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="区切り線を挿入"
        title="区切り線を挿入"
        @click="insertHorizontalRule"
      >
        <Minus class="size-4" aria-hidden="true" />
      </button>
    </div>

    <span role="separator" aria-orientation="vertical" class="toolbar-sep"></span>

    <div role="group" aria-label="履歴" class="flex items-center gap-0.5">
      <button
        type="button"
        class="toolbar-btn"
        aria-label="元に戻す"
        title="元に戻す"
        :aria-disabled="!editor?.can().undo() ? 'true' : undefined"
        @click="runUndo"
      >
        <Undo2 class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="toolbar-btn"
        aria-label="やり直す"
        title="やり直す"
        :aria-disabled="!editor?.can().redo() ? 'true' : undefined"
        @click="runRedo"
      >
        <Redo2 class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>

  <dialog
    ref="linkDialogRef"
    :aria-labelledby="linkDialogTitleId"
    closedby="any"
    class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-black/45 bg-white p-5 text-zinc-950 [corner-shape:superellipse(2)] dark:border-white/42 dark:bg-zinc-950 dark:text-zinc-100"
  >
    <h1 :id="linkDialogTitleId" class="mb-3 text-lg font-medium">
      {{ linkKind === "link" ? "リンクを設定" : "画像をアップロード / 挿入" }}
    </h1>

    <div v-if="linkKind === 'image'" class="mb-4 flex flex-col gap-3">
      <input
        ref="fileInputRef"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
        class="sr-only"
        @change="handleImageFileSelected"
      />
      <button
        type="button"
        :disabled="uploadingImage"
        class="flex min-h-20 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-zinc-400 bg-zinc-50/70 px-4 py-4 text-xs text-zinc-700 hover:border-zinc-700 hover:bg-zinc-100/80 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-300 dark:hover:border-zinc-400 dark:hover:bg-zinc-900"
        @click="fileInputRef?.click()"
      >
        <Upload class="size-4" aria-hidden="true" />
        <span class="font-medium">
          {{ uploadingImage ? "R2 へアップロード中…" : "画像ファイルを選んで R2 へアップロード" }}
        </span>
        <span class="text-[0.7rem] text-zinc-500 dark:text-zinc-400">
          PNG / JPEG / WebP / AVIF / GIF（10MBまで）—
          本文への貼り付け・ドラッグ&amp;ドロップにも対応
        </span>
      </button>

      <p v-if="uploadError" role="alert" class="text-xs text-red-600 dark:text-red-400">
        {{ uploadError }}
      </p>

      <div v-if="recentImages.length" class="flex flex-col gap-1.5">
        <p class="text-[0.7rem] font-medium text-zinc-500 dark:text-zinc-400">
          この記事でアップロード済みの画像（クリックで挿入）
        </p>
        <div class="grid max-h-36 grid-cols-4 gap-2 overflow-y-auto p-0.5">
          <button
            v-for="img in recentImages"
            :key="img.key"
            type="button"
            :title="img.alt || img.key"
            class="group relative aspect-square cursor-pointer overflow-hidden rounded-lg border border-zinc-300 bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:bg-zinc-900"
            @click="insertUploadedImage(img)"
          >
            <img
              :src="img.url"
              :alt="img.alt"
              loading="lazy"
              class="size-full object-cover transition-transform group-hover:scale-105"
            />
          </button>
        </div>
      </div>
      <p v-else-if="loadingImages" class="text-[0.7rem] text-zinc-500 dark:text-zinc-400">
        アップロード済み画像を確認中…
      </p>

      <div class="border-t border-zinc-200 pt-2 dark:border-zinc-800">
        <p class="text-[0.7rem] text-zinc-500 dark:text-zinc-400">または画像 URL を直接指定</p>
      </div>
    </div>

    <form class="flex flex-col gap-3" @submit.prevent="submitMediaDialog">
      <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-300">
        <span>URL</span>
        <input
          v-model="linkUrlInput"
          type="url"
          :autofocus="linkKind === 'link'"
          :placeholder="
            linkKind === 'link' ? 'https://example.com' : 'https://editor.log.aomona.me/images/...'
          "
          class="min-h-10 rounded-lg border border-zinc-400 bg-transparent px-3 text-sm text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-100"
        />
      </label>
      <label
        v-if="linkKind === 'image'"
        class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-300"
      >
        <span>代替テキスト（alt）</span>
        <input
          v-model="linkAltInput"
          type="text"
          placeholder="画像の説明（アップロード時のaltにも使用）"
          class="min-h-10 rounded-lg border border-zinc-400 bg-transparent px-3 text-sm text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-100"
        />
      </label>
      <div class="mt-2 flex justify-end gap-2">
        <button
          type="button"
          class="min-h-9 cursor-pointer rounded-full border border-zinc-400 px-4 text-sm text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
          @click="closeMediaDialog"
        >
          キャンセル
        </button>
        <button
          type="submit"
          class="min-h-9 cursor-pointer rounded-full border border-zinc-900 bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          適用
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.toolbar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 2rem;
  min-block-size: 2rem;
  border-radius: 0.5rem;
  border: 1px solid transparent;
  color: inherit;
  cursor: pointer;
}

@media (pointer: coarse) {
  .toolbar-btn {
    min-inline-size: 2.75rem;
    min-block-size: 2.75rem;
  }
}

@media (hover: hover) {
  .toolbar-btn:hover:not([aria-disabled="true"]) {
    background-color: rgb(228 228 231 / 0.8);
  }

  @media (prefers-color-scheme: dark) {
    .toolbar-btn:hover:not([aria-disabled="true"]) {
      background-color: rgb(39 39 42 / 0.9);
    }
  }
}

.toolbar-btn:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

.toolbar-btn[aria-pressed="true"] {
  background-color: rgb(24 24 27);
  border-color: rgb(24 24 27);
  color: rgb(255 255 255);
}

@media (prefers-color-scheme: dark) {
  .toolbar-btn[aria-pressed="true"] {
    background-color: rgb(244 244 245);
    border-color: rgb(244 244 245);
    color: rgb(9 9 11);
  }
}

.toolbar-btn[aria-disabled="true"] {
  opacity: 0.35;
  cursor: not-allowed;
}

.toolbar-sep {
  display: inline-block;
  align-self: stretch;
  margin-inline: 0.25rem;
  border-inline-start: 1px solid rgb(212 212 216);
}

@media (prefers-color-scheme: dark) {
  .toolbar-sep {
    border-inline-start-color: rgb(63 63 70);
  }
}

@media (forced-colors: active) {
  .toolbar-btn[aria-pressed="true"] {
    background-color: Highlight;
    border-color: Highlight;
    color: HighlightText;
  }
}
</style>
