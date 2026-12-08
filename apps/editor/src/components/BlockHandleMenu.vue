<script setup lang="ts">
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileCode2,
  Heading2,
  Heading3,
  Heading4,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Trash2,
  Type,
} from "@lucide/vue";
import { type Component } from "vue";
import {
  TURN_INTO_COMMANDS,
  type BlockIconName,
  type SlashCommandItem,
} from "@/lib/notionCommands";

defineProps<{
  open: boolean;
  position: { top: number; left: number };
  canMoveUp: boolean;
  canMoveDown: boolean;
}>();

const emit = defineEmits<{
  close: [];
  turnInto: [item: SlashCommandItem];
  duplicate: [];
  moveUp: [];
  moveDown: [];
  delete: [];
}>();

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
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-40" @mousedown="emit('close')"></div>
    <div
      v-if="open"
      role="menu"
      aria-label="ブロック操作"
      class="notion-floating-menu fixed z-50 flex w-56 flex-col gap-0.5 rounded-lg border border-zinc-200/90 bg-white/98 p-1.5 shadow-xl backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/98"
      :style="{ top: `${position.top}px`, left: `${position.left}px` }"
      @mousedown.prevent
    >
      <p
        class="px-2 py-1 text-[0.6875rem] font-medium text-zinc-400 select-none dark:text-zinc-500"
      >
        ブロック操作
      </p>
      <button type="button" role="menuitem" class="block-menu-item" @click="emit('duplicate')">
        <Copy class="size-3.5 opacity-70" aria-hidden="true" />
        <span>複製</span>
      </button>
      <button
        type="button"
        role="menuitem"
        :disabled="!canMoveUp"
        class="block-menu-item disabled:cursor-not-allowed disabled:opacity-35"
        @click="emit('moveUp')"
      >
        <ArrowUp class="size-3.5 opacity-70" aria-hidden="true" />
        <span>上へ移動</span>
      </button>
      <button
        type="button"
        role="menuitem"
        :disabled="!canMoveDown"
        class="block-menu-item disabled:cursor-not-allowed disabled:opacity-35"
        @click="emit('moveDown')"
      >
        <ArrowDown class="size-3.5 opacity-70" aria-hidden="true" />
        <span>下へ移動</span>
      </button>
      <button
        type="button"
        role="menuitem"
        class="block-menu-item text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
        @click="emit('delete')"
      >
        <Trash2 class="size-3.5" aria-hidden="true" />
        <span>削除</span>
      </button>

      <hr aria-hidden="true" class="my-1 border-zinc-200 dark:border-zinc-800" />

      <p
        class="px-2 py-0.5 text-[0.6875rem] font-medium text-zinc-400 select-none dark:text-zinc-500"
      >
        ブロックタイプを変更
      </p>
      <div class="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
        <button
          v-for="item in TURN_INTO_COMMANDS"
          :key="item.id"
          type="button"
          role="menuitem"
          class="block-menu-item"
          @click="emit('turnInto', item)"
        >
          <component :is="ICON_MAP[item.icon]" class="size-3.5 opacity-70" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.block-menu-item {
  display: flex;
  width: 100%;
  cursor: pointer;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0.375rem 0.5rem;
  text-align: left;
  font-size: 0.75rem;
  color: rgb(39 39 42);
  transition: background-color 100ms ease;
}

@media (prefers-color-scheme: dark) {
  .block-menu-item {
    color: rgb(228 228 231);
  }
}

.block-menu-item:hover:not(:disabled) {
  background-color: rgb(244 244 245);
}

@media (prefers-color-scheme: dark) {
  .block-menu-item:hover:not(:disabled) {
    background-color: rgb(39 39 42);
  }
}
</style>
