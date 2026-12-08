<script setup lang="ts">
import { FilePlus2, GitBranch, GitPullRequest, RefreshCw, Search } from "@lucide/vue";
import { computed, ref } from "vue";
import type { LocalDraftRecord } from "@/lib/localDraftStore";
import type { ArticleSummary } from "@/types/editor";

const props = defineProps<{
  articles: ArticleSummary[];
  localDrafts: LocalDraftRecord[];
  activeSlug: string | null;
  loading: boolean;
}>();

const emit = defineEmits<{
  select: [slug: string];
  createNew: [];
  refresh: [];
}>();

const filterText = ref("");

const normalizedFilter = computed(() => filterText.value.trim().toLowerCase());

const remoteSlugs = computed(() => new Set(props.articles.map((item) => item.slug)));

const localOnlyDrafts = computed(() =>
  props.localDrafts.filter((draft) => {
    if (remoteSlugs.value.has(draft.slug)) return false;
    if (!normalizedFilter.value) return true;
    return draft.slug.toLowerCase().includes(normalizedFilter.value);
  }),
);

const filteredRemote = computed(() =>
  props.articles.filter((item) => {
    if (!normalizedFilter.value) return true;
    return (
      item.slug.toLowerCase().includes(normalizedFilter.value) ||
      item.title.toLowerCase().includes(normalizedFilter.value)
    );
  }),
);

const draftBranches = computed(() => filteredRemote.value.filter((item) => item.hasDraftBranch));
const publishedOnly = computed(() => filteredRemote.value.filter((item) => !item.hasDraftBranch));

function hasLocalEdits(slug: string): boolean {
  const local = props.localDrafts.find((item) => item.slug === slug);
  if (!local) return false;
  return local.remoteMarkdown === null || local.markdown !== local.remoteMarkdown;
}
</script>

<template>
  <aside
    aria-label="記事一覧"
    class="flex flex-col gap-3 rounded-xl border border-black/45 bg-white p-4 [corner-shape:superellipse(2)] dark:border-white/42 dark:bg-zinc-950"
  >
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-medium text-zinc-900 dark:text-zinc-100">記事一覧</h2>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="loading"
          aria-label="一覧を再読み込み"
          title="一覧を再読み込み"
          class="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-zinc-400 text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          @click="emit('refresh')"
        >
          <RefreshCw class="size-3.5" :class="{ 'animate-spin': loading }" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-zinc-900 bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          @click="emit('createNew')"
        >
          <FilePlus2 class="size-3.5" aria-hidden="true" />
          <span>新規</span>
        </button>
      </div>
    </div>

    <div class="relative">
      <Search
        class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-zinc-400"
        aria-hidden="true"
      />
      <label class="sr-only" for="article-filter-input">記事を絞り込み</label>
      <input
        id="article-filter-input"
        v-model="filterText"
        type="search"
        placeholder="スラッグで絞り込み"
        class="min-h-8 w-full rounded-full border border-zinc-400 bg-transparent py-1 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-500 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-400"
      />
    </div>

    <div v-if="loading && !articles.length" class="space-y-2 py-2" aria-busy="true">
      <div class="h-10 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-900"></div>
      <div class="h-10 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-900"></div>
      <div class="h-10 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-900"></div>
    </div>

    <div v-else class="flex max-h-[65dvh] flex-col gap-4 overflow-y-auto pr-0.5">
      <div v-if="localOnlyDrafts.length" class="flex flex-col gap-1">
        <p class="px-1 text-[0.7rem] font-medium text-zinc-500 dark:text-zinc-400">
          ローカル下書き（未コミット）
        </p>
        <ul class="flex flex-col gap-1">
          <li v-for="draft in localOnlyDrafts" :key="draft.slug">
            <button
              type="button"
              :aria-current="activeSlug === draft.slug ? 'page' : undefined"
              :class="[
                'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                activeSlug === draft.slug
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-900',
              ]"
              @click="emit('select', draft.slug)"
            >
              <span class="truncate font-mono">{{ draft.slug }}</span>
              <span
                class="shrink-0 rounded-full border border-current/30 px-1.5 py-0.5 text-[0.65rem]"
              >
                local
              </span>
            </button>
          </li>
        </ul>
      </div>

      <div v-if="draftBranches.length" class="flex flex-col gap-1">
        <p class="px-1 text-[0.7rem] font-medium text-zinc-500 dark:text-zinc-400">
          作業中ブランチ（article/*）
        </p>
        <ul class="flex flex-col gap-1">
          <li v-for="item in draftBranches" :key="item.slug">
            <button
              type="button"
              :aria-current="activeSlug === item.slug ? 'page' : undefined"
              :class="[
                'flex w-full cursor-pointer flex-col gap-1 rounded-lg px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                activeSlug === item.slug
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-900',
              ]"
              @click="emit('select', item.slug)"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex min-w-0 items-center gap-1.5 font-mono">
                  <GitBranch class="size-3 shrink-0 opacity-70" aria-hidden="true" />
                  <span class="truncate">{{ item.slug }}</span>
                </span>
                <span
                  v-if="hasLocalEdits(item.slug)"
                  class="size-2 shrink-0 rounded-full bg-emerald-500"
                  title="ローカル未コミット変更あり"
                ></span>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[0.65rem] opacity-75">
                <span v-if="item.pr" class="inline-flex items-center gap-1 tabular-nums">
                  <GitPullRequest class="size-2.5" aria-hidden="true" />
                  <span>{{ item.pr.draft ? "Draft PR" : "PR" }} #{{ item.pr.number }}</span>
                </span>
                <span v-else>PR未作成</span>
              </div>
            </button>
          </li>
        </ul>
      </div>

      <div v-if="publishedOnly.length" class="flex flex-col gap-1">
        <p class="px-1 text-[0.7rem] font-medium text-zinc-500 dark:text-zinc-400">
          公開済み記事（main）
        </p>
        <ul class="flex flex-col gap-1">
          <li v-for="item in publishedOnly" :key="item.slug">
            <button
              type="button"
              :aria-current="activeSlug === item.slug ? 'page' : undefined"
              :class="[
                'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                activeSlug === item.slug
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-900',
              ]"
              @click="emit('select', item.slug)"
            >
              <span class="truncate font-mono">{{ item.slug }}</span>
              <span
                v-if="hasLocalEdits(item.slug)"
                class="size-2 shrink-0 rounded-full bg-emerald-500"
                title="ローカル未コミット変更あり"
              ></span>
            </button>
          </li>
        </ul>
      </div>

      <p
        v-if="!localOnlyDrafts.length && !draftBranches.length && !publishedOnly.length"
        class="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400"
      >
        該当する記事はありません。「新規」から作成できます。
      </p>
    </div>
  </aside>
</template>
