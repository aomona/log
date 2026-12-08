<script setup lang="ts">
import { GripVertical, Image as ImageIcon, Plus, SlidersHorizontal, Upload } from "@lucide/vue";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/vue-3";
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from "vue";
import BlockHandleMenu from "@/components/BlockHandleMenu.vue";
import EditorBubbleMenu from "@/components/EditorBubbleMenu.vue";
import ImageInsertDialog from "@/components/ImageInsertDialog.vue";
import PageProperties from "@/components/PageProperties.vue";
import SlashCommandMenu from "@/components/SlashCommandMenu.vue";
import { uploadImageToR2 } from "@/lib/editorApi";
import { editorHtmlToMarkdown, markdownToEditorHtml } from "@/lib/markdownSync";
import { filterSlashCommands, type SlashCommandItem } from "@/lib/notionCommands";
import type { ArticleFrontmatterData } from "@/types/editor";

interface TopLevelBlockInfo {
  index: number;
  pos: number;
  endPos: number;
  size: number;
  top: number;
  height: number;
}

const props = defineProps<{
  slug: string;
  frontmatter: ArticleFrontmatterData;
  bodyMarkdown: string;
  mode: "visual" | "markdown";
  fullWidth: boolean;
  showProperties: boolean;
}>();

const emit = defineEmits<{
  "update:frontmatter": [value: ArticleFrontmatterData];
  "update:bodyMarkdown": [value: string];
  "update:showProperties": [value: boolean];
}>();

const mounted = ref(false);
const surfaceId = useId();
const announcement = ref("");
const uploadingCount = ref(0);
const uploadError = ref<string | null>(null);

const titleTextareaRef = ref<HTMLTextAreaElement>();
const markdownTextareaRef = ref<HTMLTextAreaElement>();
const markdownFileInputRef = ref<HTMLInputElement>();
const imageDialogRef = ref<InstanceType<typeof ImageInsertDialog>>();
const editorWrapperRef = ref<HTMLElement>();

// Slash Command state
const slashOpen = ref(false);
const slashQuery = ref("");
const slashSelectedIndex = ref(0);
const slashPosition = ref({ top: 0, left: 0 });
const slashRange = ref<{ from: number; to: number } | null>(null);

const filteredSlashItems = computed(() => filterSlashCommands(slashQuery.value));

// Bubble Menu state
const bubbleOpen = ref(false);
const bubblePosition = ref({ top: 0, left: 0 });

// Block Gutter Handle & Drag state
const hoveredBlock = ref<TopLevelBlockInfo | null>(null);
const blockMenuOpen = ref(false);
const blockMenuPosition = ref({ top: 0, left: 0 });
const activeMenuBlock = ref<TopLevelBlockInfo | null>(null);
const dragSourceBlock = ref<TopLevelBlockInfo | null>(null);
const dropIndicator = ref<{ targetIndex: number; before: boolean; top: number } | null>(null);
const topLevelBlockCount = ref(0);

let internalSync = false;
let lastSyncedMarkdown = props.bodyMarkdown;
let hideGutterTimer = 0;

function autoResizeTitle() {
  const el = titleTextareaRef.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function closeSlashMenu() {
  slashOpen.value = false;
  slashQuery.value = "";
  slashRange.value = null;
  slashSelectedIndex.value = 0;
}

function updateSlashMenuFromSelection() {
  const activeEditor = editor.value;
  if (!activeEditor || props.mode !== "visual") {
    closeSlashMenu();
    return;
  }

  const { state, view } = activeEditor;
  const { selection } = state;

  if (!selection.empty || activeEditor.isActive("codeBlock") || !activeEditor.isFocused) {
    if (slashRange.value !== null) {
      closeSlashMenu();
    }
    return;
  }

  const { $from } = selection;
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, "\n", "\0");
  const match = textBefore.match(/(?:^|\s)\/([^\s/]*)$/);

  if (!match) {
    if (slashRange.value !== null) {
      closeSlashMenu();
    }
    return;
  }

  const query = match[1] ?? "";
  const slashLength = query.length + 1;
  const from = selection.from - slashLength;
  const to = selection.from;

  slashRange.value = { from, to };
  if (slashQuery.value !== query) {
    slashQuery.value = query;
    slashSelectedIndex.value = 0;
  }

  try {
    const coords = view.coordsAtPos(selection.from);
    const menuWidth = 288;
    const menuHeight = 320;
    const flipUp = coords.bottom + menuHeight + 12 > window.innerHeight;
    slashPosition.value = {
      left: clamp(coords.left, 12, window.innerWidth - menuWidth - 12),
      top: flipUp
        ? Math.max(12, coords.top - menuHeight - 8)
        : Math.min(window.innerHeight - menuHeight - 12, coords.bottom + 8),
    };
    slashOpen.value = true;
    bubbleOpen.value = false;
  } catch {
    closeSlashMenu();
  }
}

function updateBubbleMenuPosition() {
  const activeEditor = editor.value;
  if (!activeEditor || props.mode !== "visual" || slashOpen.value || blockMenuOpen.value) {
    bubbleOpen.value = false;
    return;
  }

  const { state, view } = activeEditor;
  const { selection } = state;

  if (selection.empty || selection instanceof NodeSelection || activeEditor.isActive("codeBlock")) {
    bubbleOpen.value = false;
    return;
  }

  const text = state.doc.textBetween(selection.from, selection.to, " ").trim();
  if (!text) {
    bubbleOpen.value = false;
    return;
  }

  try {
    const start = view.coordsAtPos(selection.from);
    const end = view.coordsAtPos(selection.to);
    const centerX = (start.left + end.right) / 2;
    const preferredTop = start.top - 48;
    const top = preferredTop < 56 ? end.bottom + 8 : preferredTop;

    bubblePosition.value = {
      left: clamp(centerX, 170, window.innerWidth - 170),
      top: clamp(top, 12, window.innerHeight - 60),
    };
    bubbleOpen.value = true;
  } catch {
    bubbleOpen.value = false;
  }
}

function executeSlashCommand(item: SlashCommandItem) {
  const activeEditor = editor.value;
  if (!activeEditor) return;

  const range = slashRange.value;
  closeSlashMenu();

  if (range) {
    activeEditor.chain().focus().deleteRange(range).run();
  }

  item.run(activeEditor, {
    openImageDialog: () => {
      imageDialogRef.value?.open();
    },
  });
  announcement.value = `「${item.label}」を挿入しました`;
}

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
      announcement.value = "画像をR2へアップロードして挿入しました";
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
    insertMarkdownSnippet(snippets.join("\n\n"));
    announcement.value = "画像をR2へアップロードしてMarkdownに挿入しました";
  } catch (error) {
    uploadError.value =
      error instanceof Error ? error.message : "画像のアップロードに失敗しました。";
  } finally {
    uploadingCount.value = Math.max(0, uploadingCount.value - files.length);
  }
}

function insertMarkdownSnippet(insertion: string) {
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
}

function handleDialogImageInsert(payload: { url: string; alt?: string }) {
  if (props.mode === "markdown") {
    const escapedAlt = (payload.alt || "").replace(/[[\]]/g, "");
    insertMarkdownSnippet(`![${escapedAlt}](${payload.url})`);
    announcement.value = "画像をMarkdownに挿入しました";
    return;
  }

  editor.value?.chain().focus().setImage({ src: payload.url, alt: payload.alt }).run();
  announcement.value = "画像を挿入しました";
}

function collectTopLevelBlocks(): TopLevelBlockInfo[] {
  const activeEditor = editor.value;
  const wrapper = editorWrapperRef.value;
  if (!activeEditor || !wrapper) return [];

  const wrapperRect = wrapper.getBoundingClientRect();
  const blocks: TopLevelBlockInfo[] = [];
  let offset = 0;

  activeEditor.state.doc.forEach((node, pos, index) => {
    offset = pos;
    const dom = activeEditor.view.nodeDOM(pos);
    if (dom instanceof HTMLElement) {
      const rect = dom.getBoundingClientRect();
      blocks.push({
        index,
        pos: offset,
        endPos: offset + node.nodeSize,
        size: node.nodeSize,
        top: rect.top - wrapperRect.top,
        height: rect.height,
      });
    }
  });

  topLevelBlockCount.value = activeEditor.state.doc.childCount;
  return blocks;
}

function onEditorMouseMove(event: MouseEvent) {
  if (props.mode !== "visual" || blockMenuOpen.value || dragSourceBlock.value) return;
  const wrapper = editorWrapperRef.value;
  if (!wrapper) return;

  window.clearTimeout(hideGutterTimer);
  const wrapperRect = wrapper.getBoundingClientRect();
  const y = event.clientY - wrapperRect.top;
  const blocks = collectTopLevelBlocks();

  const match =
    blocks.find((block) => y >= block.top - 6 && y <= block.top + block.height + 6) ?? null;
  if (match) {
    hoveredBlock.value = match;
  }
}

function onEditorMouseLeave() {
  if (blockMenuOpen.value || dragSourceBlock.value) return;
  hideGutterTimer = window.setTimeout(() => {
    hoveredBlock.value = null;
  }, 140);
}

function keepGutterVisible() {
  window.clearTimeout(hideGutterTimer);
}

function openSlashFromGutter() {
  const activeEditor = editor.value;
  const block = hoveredBlock.value;
  if (!activeEditor || !block) return;

  const node = activeEditor.state.doc.nodeAt(block.pos);
  const isEmptyParagraph = node && node.type.name === "paragraph" && node.content.size === 0;

  if (isEmptyParagraph) {
    activeEditor
      .chain()
      .focus()
      .setTextSelection(block.pos + 1)
      .run();
  } else {
    activeEditor
      .chain()
      .focus()
      .insertContentAt(block.endPos, { type: "paragraph" })
      .setTextSelection(block.endPos + 1)
      .run();
  }

  nextTick(() => {
    const currentEditor = editor.value;
    if (!currentEditor) return;
    try {
      const coords = currentEditor.view.coordsAtPos(currentEditor.state.selection.from);
      const menuWidth = 288;
      const menuHeight = 320;
      const flipUp = coords.bottom + menuHeight + 12 > window.innerHeight;
      slashRange.value = null;
      slashQuery.value = "";
      slashSelectedIndex.value = 0;
      slashPosition.value = {
        left: clamp(coords.left, 12, window.innerWidth - menuWidth - 12),
        top: flipUp
          ? Math.max(12, coords.top - menuHeight - 8)
          : Math.min(window.innerHeight - menuHeight - 12, coords.bottom + 8),
      };
      slashOpen.value = true;
      bubbleOpen.value = false;
    } catch {
      // Ignore if coordinates unavailable
    }
  });
}

function openBlockHandleMenu(event: MouseEvent) {
  const block = hoveredBlock.value;
  if (!block) return;

  activeMenuBlock.value = block;
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const menuWidth = 224;
  const menuHeight = 340;
  const flipUp = rect.bottom + menuHeight + 12 > window.innerHeight;

  blockMenuPosition.value = {
    left: clamp(rect.left, 12, window.innerWidth - menuWidth - 12),
    top: flipUp
      ? Math.max(12, rect.top - menuHeight - 4)
      : Math.min(window.innerHeight - menuHeight - 12, rect.bottom + 4),
  };
  blockMenuOpen.value = true;
  bubbleOpen.value = false;
  closeSlashMenu();
}

function closeBlockHandleMenu() {
  blockMenuOpen.value = false;
  activeMenuBlock.value = null;
}

function moveBlock(fromIndex: number, toIndex: number) {
  const activeEditor = editor.value;
  if (!activeEditor || fromIndex === toIndex) return;

  const { state, view } = activeEditor;
  const count = state.doc.childCount;
  if (fromIndex < 0 || fromIndex >= count || toIndex < 0 || toIndex > count) return;

  let sourcePos = 0;
  for (let i = 0; i < fromIndex; i++) {
    sourcePos += state.doc.child(i).nodeSize;
  }
  const sourceNode = state.doc.child(fromIndex);
  const sourceEnd = sourcePos + sourceNode.nodeSize;

  let targetPos = 0;
  const clampedTarget = clamp(toIndex, 0, count);
  for (let i = 0; i < clampedTarget; i++) {
    targetPos += state.doc.child(i).nodeSize;
  }

  const tr = state.tr;
  if (targetPos > sourcePos) {
    tr.insert(targetPos, sourceNode);
    tr.delete(sourcePos, sourceEnd);
  } else {
    tr.delete(sourcePos, sourceEnd);
    tr.insert(targetPos, sourceNode);
  }

  view.dispatch(tr.scrollIntoView());
  activeEditor.commands.focus();
}

function duplicateActiveBlock() {
  const activeEditor = editor.value;
  const block = activeMenuBlock.value;
  closeBlockHandleMenu();
  if (!activeEditor || !block) return;

  const { state, view } = activeEditor;
  const node = state.doc.nodeAt(block.pos);
  if (!node) return;
  const tr = state.tr.insert(block.endPos, node.copy(node.content));
  view.dispatch(tr.scrollIntoView());
  activeEditor.commands.focus();
  announcement.value = "ブロックを複製しました";
}

function deleteActiveBlock() {
  const activeEditor = editor.value;
  const block = activeMenuBlock.value;
  closeBlockHandleMenu();
  if (!activeEditor || !block) return;

  const { state, view } = activeEditor;
  if (state.doc.childCount <= 1) {
    activeEditor.chain().focus().clearContent().run();
  } else {
    const tr = state.tr.delete(block.pos, block.endPos);
    view.dispatch(tr.scrollIntoView());
    activeEditor.commands.focus();
  }
  hoveredBlock.value = null;
  announcement.value = "ブロックを削除しました";
}

function moveActiveBlockUp() {
  const block = activeMenuBlock.value;
  closeBlockHandleMenu();
  if (!block || block.index <= 0) return;
  moveBlock(block.index, block.index - 1);
  announcement.value = "ブロックを上へ移動しました";
}

function moveActiveBlockDown() {
  const block = activeMenuBlock.value;
  closeBlockHandleMenu();
  if (!block || block.index >= topLevelBlockCount.value - 1) return;
  moveBlock(block.index, block.index + 2);
  announcement.value = "ブロックを下へ移動しました";
}

function turnActiveBlockInto(item: SlashCommandItem) {
  const activeEditor = editor.value;
  const block = activeMenuBlock.value;
  closeBlockHandleMenu();
  if (!activeEditor || !block) return;

  const { state, view } = activeEditor;
  const targetPos = Math.min(block.pos + 1, state.doc.content.size);
  const tr = state.tr.setSelection(TextSelection.near(state.doc.resolve(targetPos)));
  view.dispatch(tr);

  item.run(activeEditor, {
    openImageDialog: () => imageDialogRef.value?.open(),
  });
  announcement.value = `ブロックを「${item.label}」に変更しました`;
}

// Drag-and-drop block reordering
function onBlockDragStart(event: DragEvent) {
  const block = hoveredBlock.value;
  if (!block || !event.dataTransfer) return;
  dragSourceBlock.value = block;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("application/x-log-editor-block", String(block.index));
  closeBlockHandleMenu();
  closeSlashMenu();
  bubbleOpen.value = false;
}

function onEditorDragOver(event: DragEvent) {
  if (!dragSourceBlock.value) return;
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "move";
  }

  const wrapper = editorWrapperRef.value;
  if (!wrapper) return;
  const wrapperRect = wrapper.getBoundingClientRect();
  const y = event.clientY - wrapperRect.top;
  const blocks = collectTopLevelBlocks();
  if (blocks.length === 0) return;

  for (const block of blocks) {
    const mid = block.top + block.height / 2;
    if (y < mid) {
      dropIndicator.value = {
        targetIndex: block.index,
        before: true,
        top: Math.max(0, block.top - 2),
      };
      return;
    }
  }

  const last = blocks[blocks.length - 1]!;
  dropIndicator.value = {
    targetIndex: last.index + 1,
    before: false,
    top: last.top + last.height + 2,
  };
}

function onEditorDrop(event: DragEvent) {
  if (!dragSourceBlock.value) return;
  event.preventDefault();
  const source = dragSourceBlock.value;
  const indicator = dropIndicator.value;
  dragSourceBlock.value = null;
  dropIndicator.value = null;

  if (!indicator) return;
  const targetIndex = indicator.targetIndex;
  if (targetIndex === source.index || targetIndex === source.index + 1) return;
  moveBlock(source.index, targetIndex);
  announcement.value = "ブロックの順序を変更しました";
}

function onBlockDragEnd() {
  dragSourceBlock.value = null;
  dropIndicator.value = null;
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
      includeChildren: true,
      showOnlyCurrent: true,
      placeholder: ({ node }) => {
        if (node.type.name === "heading") {
          const level = Number(node.attrs.level || 2);
          return `見出し ${level}`;
        }
        if (node.type.name === "codeBlock") {
          return "コードを入力…";
        }
        return "「/」でコマンドを入力、またはそのまま書き始める…";
      },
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
    handleKeyDown(_view, event) {
      if (event.isComposing) return false;

      if (slashOpen.value) {
        const items = filteredSlashItems.value;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          if (items.length > 0) {
            slashSelectedIndex.value = (slashSelectedIndex.value + 1) % items.length;
          }
          return true;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          if (items.length > 0) {
            slashSelectedIndex.value = (slashSelectedIndex.value - 1 + items.length) % items.length;
          }
          return true;
        }
        if (event.key === "Enter") {
          const chosen = items[slashSelectedIndex.value];
          if (chosen) {
            event.preventDefault();
            executeSlashCommand(chosen);
            return true;
          }
          closeSlashMenu();
          return false;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          closeSlashMenu();
          return true;
        }
      }

      return false;
    },
    handleDrop(_view, event) {
      if (dragSourceBlock.value) return false;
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
    updateSlashMenuFromSelection();
  },
  onSelectionUpdate() {
    updateSlashMenuFromSelection();
    updateBubbleMenuPosition();
  },
  onBlur({ event }) {
    const related = event.relatedTarget as HTMLElement | null;
    if (related?.closest(".notion-bubble-menu") || related?.closest(".notion-floating-menu")) {
      return;
    }
    window.setTimeout(() => {
      if (!editor.value?.isFocused) {
        const activeEl = document.activeElement as HTMLElement | null;
        if (
          activeEl?.closest(".notion-bubble-menu") ||
          activeEl?.closest(".notion-floating-menu")
        ) {
          return;
        }
        bubbleOpen.value = false;
        closeSlashMenu();
      }
    }, 120);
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
    closeSlashMenu();
    bubbleOpen.value = false;
    closeBlockHandleMenu();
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
    void nextTick(autoResizeTitle);
  },
);

watch(
  () => props.frontmatter.title,
  () => {
    void nextTick(autoResizeTitle);
  },
);

function onViewportChange() {
  if (bubbleOpen.value) {
    updateBubbleMenuPosition();
  }
  if (slashOpen.value) {
    updateSlashMenuFromSelection();
  }
}

onMounted(() => {
  mounted.value = true;
  void nextTick(autoResizeTitle);
  window.addEventListener("scroll", onViewportChange, true);
  window.addEventListener("resize", onViewportChange);
});

onUnmounted(() => {
  window.clearTimeout(hideGutterTimer);
  window.removeEventListener("scroll", onViewportChange, true);
  window.removeEventListener("resize", onViewportChange);
});

function onTitleInput(event: Event) {
  const value = (event.target as HTMLTextAreaElement).value.replace(/\r?\n/g, " ");
  emit("update:frontmatter", {
    ...props.frontmatter,
    title: value,
  });
  void nextTick(autoResizeTitle);
}

function onTitleKeyDown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    if (props.mode === "visual") {
      editor.value?.chain().focus("start").run();
    } else {
      markdownTextareaRef.value?.focus();
    }
  } else if (event.key === "ArrowDown") {
    const el = event.target as HTMLTextAreaElement;
    if (el.selectionStart === el.value.length && el.selectionEnd === el.value.length) {
      event.preventDefault();
      if (props.mode === "visual") {
        editor.value?.chain().focus("start").run();
      } else {
        markdownTextareaRef.value?.focus();
      }
    }
  }
}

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

function onAnnounce(message: string) {
  announcement.value = message;
}
</script>

<template>
  <div
    :class="[
      'mx-auto w-full px-6 pt-8 pb-36 transition-[max-width] duration-200 sm:px-14 sm:pt-12',
      fullWidth ? 'max-w-[66rem]' : 'max-w-[49rem]',
    ]"
  >
    <p role="status" aria-live="polite" class="sr-only">{{ announcement }}</p>

    <!-- Upload progress / error inline feedback -->
    <div
      v-if="uploadingCount > 0"
      role="status"
      aria-live="polite"
      class="mb-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
    >
      <Upload class="size-3.5 animate-pulse" aria-hidden="true" />
      <span>画像を Cloudflare R2 へアップロード中…</span>
    </div>

    <div
      v-if="uploadError"
      role="alert"
      class="mb-4 flex items-center justify-between gap-2 rounded-lg border border-red-500/35 bg-red-50/70 px-3 py-2 text-xs text-red-800 dark:border-red-400/30 dark:bg-red-950/40 dark:text-red-200"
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

    <!-- Subtle Notion Page Hover Controls -->
    <div
      class="group mb-2 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400 dark:text-zinc-500"
    >
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 opacity-75 transition-opacity hover:bg-zinc-100 hover:text-zinc-700 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:hover:bg-zinc-900 dark:hover:text-zinc-300"
        @click="emit('update:showProperties', !showProperties)"
      >
        <SlidersHorizontal class="size-3.5" aria-hidden="true" />
        <span>{{ showProperties ? "プロパティを隠す" : "プロパティを表示" }}</span>
      </button>
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 opacity-75 transition-opacity hover:bg-zinc-100 hover:text-zinc-700 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:hover:bg-zinc-900 dark:hover:text-zinc-300"
        @click="imageDialogRef?.open()"
      >
        <ImageIcon class="size-3.5" aria-hidden="true" />
        <span>画像を挿入</span>
      </button>
      <span
        class="ml-auto hidden font-mono text-[0.7rem] text-zinc-400 sm:inline dark:text-zinc-600"
      >
        {{ slug }}.md
      </span>
    </div>

    <!-- Borderless Notion Page Title -->
    <label class="sr-only" for="notion-page-title">記事タイトル</label>
    <textarea
      id="notion-page-title"
      ref="titleTextareaRef"
      :value="frontmatter.title"
      rows="1"
      placeholder="無題の記事"
      class="mb-4 block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[2rem] leading-[1.22] font-bold tracking-[-0.025em] text-zinc-950 placeholder:text-zinc-300 focus:outline-none sm:text-[2.375rem] dark:text-zinc-50 dark:placeholder:text-zinc-700"
      @input="onTitleInput"
      @keydown="onTitleKeyDown"
    ></textarea>

    <!-- Inline Notion Page Properties -->
    <div v-if="showProperties" class="mb-6">
      <PageProperties
        :frontmatter="frontmatter"
        @update:frontmatter="emit('update:frontmatter', $event)"
      />
    </div>

    <hr aria-hidden="true" class="mb-7 border-zinc-200/80 dark:border-zinc-800/80" />

    <!-- Visual Notion-style Block Canvas -->
    <div
      v-if="mode === 'visual'"
      ref="editorWrapperRef"
      class="relative"
      @mousemove="onEditorMouseMove"
      @mouseleave="onEditorMouseLeave"
      @dragover="onEditorDragOver"
      @drop="onEditorDrop"
    >
      <!-- Block Gutter Controls (+ and ⋮⋮) -->
      <div
        v-if="mounted && hoveredBlock"
        class="notion-block-gutter pointer-events-auto absolute -left-11 z-20 hidden items-center gap-0.5 sm:flex"
        :style="{ top: `${hoveredBlock.top + 3}px` }"
        @mouseenter="keepGutterVisible"
        @mouseleave="onEditorMouseLeave"
      >
        <button
          type="button"
          aria-label="下にブロックを追加"
          title="クリックしてブロックを追加"
          class="inline-flex size-5 cursor-pointer items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-1 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          @click="openSlashFromGutter"
        >
          <Plus class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          draggable="true"
          aria-label="ブロックメニューを開く（ドラッグで並び替え）"
          title="ドラッグで移動 / クリックでメニュー"
          class="inline-flex size-5 cursor-grab items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-1 active:cursor-grabbing dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          @click="openBlockHandleMenu"
          @dragstart="onBlockDragStart"
          @dragend="onBlockDragEnd"
        >
          <GripVertical class="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <!-- Drag-and-drop insertion indicator -->
      <div
        v-if="dropIndicator"
        aria-hidden="true"
        class="pointer-events-none absolute right-0 left-0 z-30 h-0.5 rounded-full bg-zinc-900 dark:bg-zinc-100"
        :style="{ top: `${dropIndicator.top}px` }"
      ></div>

      <article :id="surfaceId" class="void-md editor-surface w-full">
        <EditorContent v-if="mounted && editor" :editor="editor" />
        <div
          v-else
          class="min-h-88 animate-pulse rounded-lg bg-zinc-100/70 dark:bg-zinc-900/50"
          aria-hidden="true"
        ></div>
      </article>

      <!-- Subtle bottom helper cue -->
      <div
        class="mt-10 flex flex-wrap items-center justify-between gap-2 text-[0.7rem] text-zinc-400 select-none dark:text-zinc-600"
      >
        <span>
          <kbd class="rounded border border-zinc-200 px-1 py-0.5 font-mono dark:border-zinc-800">
            /
          </kbd>
          でブロック挿入・テキスト選択で書式メニュー・画像貼り付けでR2アップロード
        </span>
        <span class="tabular-nums">{{ bodyMarkdown.length }} 文字</span>
      </div>
    </div>

    <!-- Raw Markdown Source Canvas -->
    <div v-else class="flex flex-col gap-3">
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
            class="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-0.5 text-xs text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
            @click="markdownFileInputRef?.click()"
          >
            <Upload class="size-3" aria-hidden="true" />
            <span>画像をアップロード</span>
          </button>
          <span class="tabular-nums">{{ bodyMarkdown.length }} 文字</span>
        </div>
      </div>

      <label class="sr-only" for="article-raw-markdown">Markdown本文</label>
      <textarea
        id="article-raw-markdown"
        ref="markdownTextareaRef"
        :value="bodyMarkdown"
        rows="26"
        spellcheck="false"
        placeholder="## 見出し&#10;&#10;本文をMarkdownで記述します…"
        class="min-h-[60dvh] w-full resize-y rounded-lg border border-zinc-200/80 bg-zinc-50/50 p-4 font-mono text-sm leading-7 text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-800/80 dark:bg-zinc-900/40 dark:text-zinc-100 dark:focus:border-zinc-600"
        @input="onRawMarkdownInput"
        @paste="onMarkdownPaste"
        @drop="onMarkdownDrop"
      ></textarea>
    </div>

    <!-- Floating Slash Command Palette -->
    <SlashCommandMenu
      :open="slashOpen"
      :items="filteredSlashItems"
      :selected-index="slashSelectedIndex"
      :query="slashQuery"
      :position="slashPosition"
      @select="executeSlashCommand"
      @hover="slashSelectedIndex = $event"
    />

    <!-- Floating Text Selection Bubble Menu -->
    <EditorBubbleMenu
      :editor="editor"
      :open="bubbleOpen"
      :position="bubblePosition"
      @announce="onAnnounce"
    />

    <!-- Block Handle (⋮⋮) Actions Menu -->
    <BlockHandleMenu
      :open="blockMenuOpen"
      :position="blockMenuPosition"
      :can-move-up="(activeMenuBlock?.index ?? 0) > 0"
      :can-move-down="(activeMenuBlock?.index ?? 0) < topLevelBlockCount - 1"
      @close="closeBlockHandleMenu"
      @duplicate="duplicateActiveBlock"
      @move-up="moveActiveBlockUp"
      @move-down="moveActiveBlockDown"
      @delete="deleteActiveBlock"
      @turn-into="turnActiveBlockInto"
    />

    <!-- R2 Image Upload & Gallery Dialog -->
    <ImageInsertDialog ref="imageDialogRef" :slug="slug" @insert="handleDialogImageInsert" />
  </div>
</template>
