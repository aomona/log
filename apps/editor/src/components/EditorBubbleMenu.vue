<script setup lang="ts">
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  FileCode2,
  Heading2,
  Heading3,
  Heading4,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Strikethrough,
  Trash2,
  Type,
  Unlink,
} from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { computed, nextTick, ref, watch, type Component } from "vue";
import {
  getActiveBlockLabel,
  TURN_INTO_COMMANDS,
  type BlockIconName,
  type SlashCommandItem,
} from "@/lib/notionCommands";

const props = defineProps<{
  editor: Editor | undefined;
  open: boolean;
  position: { top: number; left: number };
}>();

const emit = defineEmits<{
  announce: [message: string];
}>();

const showTurnInto = ref(false);
const editingLink = ref(false);
const linkUrl = ref("");
const linkInputRef = ref<HTMLInputElement>();

const ICON_MAP: Partial<Record<BlockIconName, Component>> = {
  text: Type,
  h2: Heading2,
  h3: Heading3,
  h4: Heading4,
  bulletList: List,
  orderedList: ListOrdered,
  taskList: ListChecks,
  quote: Quote,
  codeBlock: FileCode2,
};

const activeBlockLabel = computed(() => getActiveBlockLabel(props.editor));

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      showTurnInto.value = false;
      editingLink.value = false;
    }
  },
);

function toggleTurnInto() {
  editingLink.value = false;
  showTurnInto.value = !showTurnInto.value;
}

function applyTurnInto(item: SlashCommandItem) {
  if (!props.editor) return;
  item.run(props.editor, { openImageDialog: () => {} });
  showTurnInto.value = false;
  emit("announce", `ブロックを「${item.label}」に変更しました`);
}

async function openLinkEditor() {
  if (!props.editor) return;
  showTurnInto.value = false;
  linkUrl.value = (props.editor.getAttributes("link").href as string | undefined) ?? "";
  editingLink.value = true;
  await nextTick();
  linkInputRef.value?.focus();
  linkInputRef.value?.select();
}

function applyLink() {
  if (!props.editor) return;
  const trimmed = linkUrl.value.trim();
  if (!trimmed) {
    props.editor.chain().focus().extendMarkRange("link").unsetLink().run();
    emit("announce", "リンクを解除しました");
  } else {
    props.editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
    emit("announce", "リンクを設定しました");
  }
  editingLink.value = false;
}

function removeLink() {
  if (!props.editor) return;
  props.editor.chain().focus().extendMarkRange("link").unsetLink().run();
  editingLink.value = false;
  emit("announce", "リンクを解除しました");
}

function onLinkKeyDown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.preventDefault();
    editingLink.value = false;
    props.editor?.commands.focus();
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && editor"
      role="toolbar"
      aria-label="選択テキストの書式メニュー"
      class="notion-bubble-menu fixed z-50 flex -translate-x-1/2 flex-col items-start gap-1"
      :style="{ top: `${position.top}px`, left: `${position.left}px` }"
    >
      <!-- Inline Link Input Mode -->
      <form
        v-if="editingLink"
        class="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        @submit.prevent="applyLink"
      >
        <input
          ref="linkInputRef"
          v-model="linkUrl"
          type="url"
          placeholder="https://example.com"
          aria-label="リンクURL"
          class="h-7 w-56 rounded-md bg-zinc-50 px-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          @keydown="onLinkKeyDown"
        />
        <button
          type="submit"
          aria-label="リンクを適用"
          title="適用"
          class="bubble-btn bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          <Check class="size-3.5" aria-hidden="true" />
        </button>
        <button
          v-if="editor.isActive('link')"
          type="button"
          aria-label="リンクを解除"
          title="リンク解除"
          class="bubble-btn text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60"
          @click="removeLink"
        >
          <Unlink class="size-3.5" aria-hidden="true" />
        </button>
      </form>

      <!-- Main Formatting Bar -->
      <div
        v-else
        class="flex items-center gap-0.5 rounded-lg border border-zinc-200/90 bg-white/98 p-1 shadow-xl backdrop-blur-md dark:border-zinc-700/90 dark:bg-zinc-900/98"
        @mousedown.prevent
      >
        <button
          type="button"
          class="bubble-turn-btn"
          :aria-expanded="showTurnInto ? 'true' : 'false'"
          @click="toggleTurnInto"
        >
          <span>{{ activeBlockLabel }}</span>
          <ChevronDown class="size-3 opacity-60" aria-hidden="true" />
        </button>

        <span class="bubble-sep" aria-hidden="true"></span>

        <button
          type="button"
          class="bubble-btn"
          aria-label="太字"
          title="太字 (Cmd+B)"
          :aria-pressed="editor.isActive('bold') ? 'true' : 'false'"
          @click="editor.chain().focus().toggleBold().run()"
        >
          <Bold class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="bubble-btn"
          aria-label="斜体"
          title="斜体 (Cmd+I)"
          :aria-pressed="editor.isActive('italic') ? 'true' : 'false'"
          @click="editor.chain().focus().toggleItalic().run()"
        >
          <Italic class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="bubble-btn"
          aria-label="取り消し線"
          title="取り消し線"
          :aria-pressed="editor.isActive('strike') ? 'true' : 'false'"
          @click="editor.chain().focus().toggleStrike().run()"
        >
          <Strikethrough class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="bubble-btn"
          aria-label="インラインコード"
          title="インラインコード (Cmd+E)"
          :aria-pressed="editor.isActive('code') ? 'true' : 'false'"
          @click="editor.chain().focus().toggleCode().run()"
        >
          <Code class="size-3.5" aria-hidden="true" />
        </button>

        <span class="bubble-sep" aria-hidden="true"></span>

        <button
          type="button"
          class="bubble-btn gap-1 px-2"
          aria-label="リンクを設定"
          title="リンク"
          :aria-pressed="editor.isActive('link') ? 'true' : 'false'"
          @click="openLinkEditor"
        >
          <Link2 class="size-3.5" aria-hidden="true" />
          <span class="text-[0.7rem]">リンク</span>
        </button>

        <template v-if="editor.isActive('table')">
          <span class="bubble-sep" aria-hidden="true"></span>
          <button
            type="button"
            class="bubble-btn px-1.5 text-[0.6875rem]"
            title="下に行を追加"
            @click="editor.chain().focus().addRowAfter().run()"
          >
            +行
          </button>
          <button
            type="button"
            class="bubble-btn px-1.5 text-[0.6875rem]"
            title="右に列を追加"
            @click="editor.chain().focus().addColumnAfter().run()"
          >
            +列
          </button>
          <button
            type="button"
            class="bubble-btn text-red-600 dark:text-red-400"
            aria-label="表を削除"
            title="表を削除"
            @click="editor.chain().focus().deleteTable().run()"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
          </button>
        </template>
      </div>

      <!-- Turn Into Dropdown -->
      <div
        v-if="showTurnInto && !editingLink"
        class="flex w-48 flex-col gap-0.5 rounded-lg border border-zinc-200/90 bg-white/98 p-1 shadow-xl backdrop-blur-md dark:border-zinc-700/90 dark:bg-zinc-900/98"
        @mousedown.prevent
      >
        <p class="px-2 py-1 text-[0.6875rem] font-medium text-zinc-400 dark:text-zinc-500">
          ブロックタイプを変更
        </p>
        <button
          v-for="item in TURN_INTO_COMMANDS"
          :key="item.id"
          type="button"
          class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
          @click="applyTurnInto(item)"
        >
          <span class="inline-flex items-center gap-2">
            <component :is="ICON_MAP[item.icon]" class="size-3.5 opacity-70" aria-hidden="true" />
            <span>{{ item.label }}</span>
          </span>
          <Check
            v-if="item.isActive?.(editor)"
            class="size-3.5 text-zinc-900 dark:text-zinc-100"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.bubble-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 1.75rem;
  min-block-size: 1.75rem;
  border-radius: 0.375rem;
  color: rgb(39 39 42);
  cursor: pointer;
  transition:
    background-color 100ms ease,
    color 100ms ease;
}

@media (prefers-color-scheme: dark) {
  .bubble-btn {
    color: rgb(228 228 231);
  }
}

.bubble-btn:hover {
  background-color: rgb(244 244 245);
}

@media (prefers-color-scheme: dark) {
  .bubble-btn:hover {
    background-color: rgb(39 39 42);
  }
}

.bubble-btn[aria-pressed="true"] {
  background-color: rgb(24 24 27);
  color: rgb(255 255 255);
}

@media (prefers-color-scheme: dark) {
  .bubble-btn[aria-pressed="true"] {
    background-color: rgb(244 244 245);
    color: rgb(9 9 11);
  }
}

.bubble-turn-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  min-block-size: 1.75rem;
  padding-inline: 0.5rem;
  border-radius: 0.375rem;
  font-size: 0.75rem;
  font-weight: 500;
  color: rgb(39 39 42);
  cursor: pointer;
  white-space: nowrap;
}

@media (prefers-color-scheme: dark) {
  .bubble-turn-btn {
    color: rgb(228 228 231);
  }
}

.bubble-turn-btn:hover {
  background-color: rgb(244 244 245);
}

@media (prefers-color-scheme: dark) {
  .bubble-turn-btn:hover {
    background-color: rgb(39 39 42);
  }
}

.bubble-sep {
  display: inline-block;
  inline-size: 1px;
  block-size: 1.125rem;
  margin-inline: 0.1875rem;
  background-color: rgb(228 228 231);
}

@media (prefers-color-scheme: dark) {
  .bubble-sep {
    background-color: rgb(63 63 70);
  }
}
</style>
