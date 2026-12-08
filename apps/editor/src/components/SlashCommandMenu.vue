<script setup lang="ts">
import {
  FileCode2,
  Heading2,
  Heading3,
  Heading4,
  Image as ImageIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Table as TableIcon,
  Type,
} from "@lucide/vue";
import { computed, nextTick, ref, watch, type Component } from "vue";
import type { BlockIconName, SlashCommandItem } from "@/lib/notionCommands";

const props = defineProps<{
  open: boolean;
  items: SlashCommandItem[];
  selectedIndex: number;
  query: string;
  position: { top: number; left: number };
}>();

const emit = defineEmits<{
  select: [item: SlashCommandItem];
  hover: [index: number];
}>();

const listRef = ref<HTMLElement>();

const ICON_MAP: Record<BlockIconName, Component> = {
  text: Type,
  h2: Heading2,
  h3: Heading3,
  h4: Heading4,
  bulletList: List,
  orderedList: ListOrdered,
  taskList: ListChecks,
  quote: Quote,
  codeBlock: FileCode2,
  divider: Minus,
  table: TableIcon,
  image: ImageIcon,
};

const groupedItems = computed(() => {
  const basic: Array<{ item: SlashCommandItem; flatIndex: number }> = [];
  const media: Array<{ item: SlashCommandItem; flatIndex: number }> = [];
  props.items.forEach((item, flatIndex) => {
    if (item.group === "media") {
      media.push({ item, flatIndex });
    } else {
      basic.push({ item, flatIndex });
    }
  });
  return { basic, media };
});

watch(
  () => props.selectedIndex,
  async (idx) => {
    if (!props.open) return;
    await nextTick();
    const el = listRef.value?.querySelector<HTMLElement>(`[data-slash-index="${idx}"]`);
    el?.scrollIntoView({ block: "nearest" });
  },
);
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="listRef"
      role="listbox"
      aria-label="ブロックを挿入"
      class="notion-floating-menu fixed z-50 flex max-h-80 w-72 flex-col overflow-y-auto rounded-lg border border-zinc-200/90 bg-white/98 p-1.5 shadow-xl backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/98"
      :style="{ top: `${position.top}px`, left: `${position.left}px` }"
      @mousedown.prevent
    >
      <div
        v-if="query"
        class="mb-1 flex items-center justify-between px-2 py-1 text-[0.6875rem] text-zinc-500 dark:text-zinc-400"
      >
        <span>検索: /{{ query }}</span>
        <span class="tabular-nums">{{ items.length }}件</span>
      </div>

      <template v-if="items.length > 0">
        <div v-if="groupedItems.basic.length" class="flex flex-col gap-0.5">
          <p
            class="px-2 pt-1 pb-0.5 text-[0.6875rem] font-medium text-zinc-400 select-none dark:text-zinc-500"
          >
            基本ブロック
          </p>
          <button
            v-for="{ item, flatIndex } in groupedItems.basic"
            :key="item.id"
            type="button"
            role="option"
            :data-slash-index="flatIndex"
            :aria-selected="flatIndex === selectedIndex ? 'true' : 'false'"
            :class="[
              'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors',
              flatIndex === selectedIndex
                ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-700 hover:bg-zinc-100/80 dark:text-zinc-300 dark:hover:bg-zinc-800/70',
            ]"
            @mouseenter="emit('hover', flatIndex)"
            @click="emit('select', item)"
          >
            <span
              class="flex size-8 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-950 dark:text-zinc-300"
              aria-hidden="true"
            >
              <component :is="ICON_MAP[item.icon]" class="size-4" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-xs font-medium">{{ item.label }}</span>
              <span class="block truncate text-[0.6875rem] text-zinc-500 dark:text-zinc-400">
                {{ item.description }}
              </span>
            </span>
            <span
              v-if="item.shortcut"
              aria-hidden="true"
              class="shrink-0 font-mono text-[0.65rem] text-zinc-400 dark:text-zinc-500"
            >
              {{ item.shortcut }}
            </span>
          </button>
        </div>

        <div
          v-if="groupedItems.media.length"
          class="mt-1 flex flex-col gap-0.5 border-t border-zinc-100 pt-1 dark:border-zinc-800/80"
        >
          <p
            class="px-2 pt-1 pb-0.5 text-[0.6875rem] font-medium text-zinc-400 select-none dark:text-zinc-500"
          >
            メディア・高度なブロック
          </p>
          <button
            v-for="{ item, flatIndex } in groupedItems.media"
            :key="item.id"
            type="button"
            role="option"
            :data-slash-index="flatIndex"
            :aria-selected="flatIndex === selectedIndex ? 'true' : 'false'"
            :class="[
              'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors',
              flatIndex === selectedIndex
                ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-700 hover:bg-zinc-100/80 dark:text-zinc-300 dark:hover:bg-zinc-800/70',
            ]"
            @mouseenter="emit('hover', flatIndex)"
            @click="emit('select', item)"
          >
            <span
              class="flex size-8 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-950 dark:text-zinc-300"
              aria-hidden="true"
            >
              <component :is="ICON_MAP[item.icon]" class="size-4" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-xs font-medium">{{ item.label }}</span>
              <span class="block truncate text-[0.6875rem] text-zinc-500 dark:text-zinc-400">
                {{ item.description }}
              </span>
            </span>
          </button>
        </div>
      </template>

      <p v-else class="px-3 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
        一致するブロックがありません
      </p>
    </div>
  </Teleport>
</template>
