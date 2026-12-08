<script setup lang="ts">
import { Link } from "@void/vue";
import { isTagSelected } from "@/lib/articleSearch";
import { articleTitleTransitionName } from "@/lib/articleTitleTransition";
import Tag from "./Tag.vue";

const props = withDefaults(
  defineProps<{
    title: string;
    minutesToRead: number;
    date: string;
    location: string;
    href: string;
    tags?: [string?, string?];
    describedBy?: string;
    interactiveTags?: boolean;
    isDummy?: boolean;
  }>(),
  {
    interactiveTags: true,
    isDummy: false,
  },
);

const emit = defineEmits<{
  selectTag: [tag: string];
  openDummy: [];
}>();
</script>

<template>
  <article
    :class="[
      'relative isolate grid min-h-[var(--sheet-height,13.5rem)] grid-cols-3 grid-rows-[auto_auto_auto] content-between gap-x-3 gap-y-4 rounded-xl p-4 [corner-shape:superellipse(2)] sm:gap-y-6',
      'before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-[inherit]',
      'before:scale-98 before:bg-zinc-100 before:opacity-0 dark:before:bg-zinc-800',
      'motion-safe:before:transition-[scale,opacity] motion-safe:before:duration-500 motion-safe:before:ease-[cubic-bezier(0.22,1,0.36,1)]',
      'hover:cursor-pointer group-hover/card:before:scale-100 group-hover/card:before:opacity-100',
      'group-focus-within/card:before:scale-100 group-focus-within/card:before:opacity-100',
    ]"
  >
    <header class="col-span-full row-start-1 flex min-w-0 items-center justify-between gap-3">
      <h2 class="min-w-0 flex-1 text-xl leading-snug font-medium sm:text-[1.375rem]">
        <button
          v-if="props.isDummy"
          type="button"
          :aria-describedby="props.describedBy"
          class="inline-block max-w-full cursor-pointer text-left align-top before:absolute before:inset-0 before:z-0 before:content-[''] focus-visible:outline-none focus-visible:before:rounded-[inherit] focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-sky-700 forced-colors:focus-visible:before:outline-[Highlight] dark:focus-visible:before:outline-sky-300"
          @click="emit('openDummy')"
        >
          <span class="block max-w-full truncate">
            {{ props.title }}
          </span>
        </button>
        <Link
          v-else
          :href="props.href"
          prefetch
          :aria-describedby="props.describedBy"
          class="inline-block max-w-full align-top before:absolute before:inset-0 before:z-0 before:content-[''] focus-visible:outline-none focus-visible:before:rounded-[inherit] focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-sky-700 forced-colors:focus-visible:before:outline-[Highlight] dark:focus-visible:before:outline-sky-300"
        >
          <span
            :style="{ viewTransitionName: articleTitleTransitionName(props.href) }"
            class="block max-w-full truncate"
          >
            {{ props.title }}
          </span>
        </Link>
      </h2>
      <span
        lang="en"
        class="shrink-0 text-right text-sm whitespace-nowrap tabular-nums text-zinc-600 dark:text-zinc-300"
      >
        {{ props.minutesToRead }} min
        <span class="sr-only sm:not-sr-only">&nbsp;to read</span>
      </span>
    </header>
    <time
      :datetime="props.date"
      class="col-span-2 col-start-1 row-start-2 flex items-center text-sm whitespace-nowrap text-zinc-600 dark:text-zinc-300"
    >
      {{ props.date }}
    </time>
    <span
      class="col-start-3 row-start-2 flex items-center justify-end text-sm text-zinc-600 dark:text-zinc-300"
    >
      {{ props.location }}
    </span>
    <Tag
      v-if="props.tags?.[1]"
      :clickable="props.interactiveTags"
      :active="isTagSelected(props.tags[1])"
      :aria-label="`${props.tags[1]} タグで絞り込み`"
      class="col-start-2 row-start-3 w-full"
      @click="emit('selectTag', props.tags[1])"
    >
      {{ props.tags[1] }}
    </Tag>
    <Tag
      v-if="props.tags?.[0]"
      :clickable="props.interactiveTags"
      :active="isTagSelected(props.tags[0])"
      :aria-label="`${props.tags[0]} タグで絞り込み`"
      class="col-start-3 row-start-3 w-full"
      @click="emit('selectTag', props.tags[0])"
    >
      {{ props.tags[0] }}
    </Tag>
  </article>
</template>
