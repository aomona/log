<script setup lang="ts">
import {
  ExternalLink,
  FileText,
  GitBranch,
  GitPullRequest,
  LogOut,
  PanelLeftClose,
  RefreshCw,
  Search,
  SquarePen,
} from "@lucide/vue";
import { computed, ref } from "vue";
import type { LocalDraftRecord } from "@/lib/localDraftStore";
import type { ArticleSummary, EditorConfigStatus, EditorUser } from "@/types/editor";

const props = defineProps<{
  articles: ArticleSummary[];
  localDrafts: LocalDraftRecord[];
  activeSlug: string | null;
  loading: boolean;
  user: EditorUser | null;
  config: EditorConfigStatus;
  loggingOut?: boolean;
  isDrawer?: boolean;
}>();

const emit = defineEmits<{
  select: [slug: string];
  createNew: [];
  refresh: [];
  collapse: [];
  logout: [];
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
    aria-label="ワークスペースと記事一覧"
    class="notion-sidebar flex h-full w-full flex-col justify-between bg-[#f7f7f5] text-zinc-800 select-none dark:bg-[#161618] dark:text-zinc-200"
  >
    <!-- Workspace Header -->
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex h-11 shrink-0 items-center justify-between gap-2 px-3">
        <a
          href="/"
          aria-label="editor.log. ホーム"
          class="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-sm font-semibold tracking-tight text-zinc-900 transition-colors hover:bg-zinc-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-zinc-100 dark:hover:bg-zinc-800/80"
        >
          <picture class="size-5 shrink-0">
            <source srcset="/avatar.avif" type="image/avif" />
            <img
              src="/avatar.jpg"
              alt=""
              width="20"
              height="20"
              class="size-full rounded-sm object-cover"
            />
          </picture>
          <span class="truncate">
            <span class="font-normal text-zinc-500 dark:text-zinc-400">editor.</span>
            log.
          </span>
        </a>

        <div class="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            :disabled="loading"
            aria-label="記事一覧を再読み込み"
            title="一覧を再読み込み"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            @click="emit('refresh')"
          >
            <RefreshCw class="size-3.5" :class="{ 'animate-spin': loading }" aria-hidden="true" />
          </button>
          <button
            type="button"
            :autofocus="isDrawer ? true : undefined"
            aria-label="サイドバーを閉じる"
            title="サイドバーを閉じる (Cmd/Ctrl + \)"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            @click="emit('collapse')"
          >
            <PanelLeftClose class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <!-- Quick Actions & Filter -->
      <div class="flex shrink-0 flex-col gap-1 px-2 pt-1 pb-2">
        <div class="relative">
          <Search
            class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <label class="sr-only" for="article-filter-input">記事を検索</label>
          <input
            id="article-filter-input"
            v-model="filterText"
            type="search"
            placeholder="記事を検索…"
            class="h-8 w-full rounded-md bg-zinc-200/55 py-1 pr-2.5 pl-8 text-xs text-zinc-900 placeholder:text-zinc-500 transition-colors focus:bg-white focus:ring-1 focus:ring-zinc-300 focus:outline-none dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-zinc-900 dark:focus:ring-zinc-700"
          />
        </div>

        <button
          type="button"
          class="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-50"
          @click="emit('createNew')"
        >
          <SquarePen class="size-3.5 shrink-0 opacity-75" aria-hidden="true" />
          <span>新規ページを作成</span>
        </button>
      </div>

      <!-- Page Tree -->
      <nav aria-label="記事ページ" class="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <div v-if="loading && !articles.length" class="space-y-1.5 px-1 py-2" aria-busy="true">
          <div class="h-7 animate-pulse rounded-md bg-zinc-200/70 dark:bg-zinc-800/70"></div>
          <div class="h-7 animate-pulse rounded-md bg-zinc-200/70 dark:bg-zinc-800/70"></div>
          <div class="h-7 animate-pulse rounded-md bg-zinc-200/70 dark:bg-zinc-800/70"></div>
        </div>

        <div v-else class="flex flex-col gap-4">
          <!-- Local-only drafts -->
          <div v-if="localOnlyDrafts.length" class="flex flex-col gap-0.5">
            <p class="px-2 py-1 text-[0.6875rem] font-medium text-zinc-500 dark:text-zinc-400">
              ローカル下書き
            </p>
            <ul class="flex flex-col gap-0.5">
              <li v-for="draft in localOnlyDrafts" :key="draft.slug">
                <button
                  type="button"
                  :aria-current="activeSlug === draft.slug ? 'page' : undefined"
                  :class="[
                    'sidebar-page-item',
                    activeSlug === draft.slug ? 'sidebar-page-item--active' : '',
                  ]"
                  @click="emit('select', draft.slug)"
                >
                  <FileText class="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
                  <span class="min-w-0 flex-1 truncate font-mono text-xs">{{ draft.slug }}</span>
                  <span
                    class="shrink-0 rounded bg-zinc-200/80 px-1.5 py-0.5 text-[0.625rem] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                  >
                    local
                  </span>
                </button>
              </li>
            </ul>
          </div>

          <!-- Active draft branches -->
          <div v-if="draftBranches.length" class="flex flex-col gap-0.5">
            <p class="px-2 py-1 text-[0.6875rem] font-medium text-zinc-500 dark:text-zinc-400">
              作業中ブランチ
            </p>
            <ul class="flex flex-col gap-0.5">
              <li v-for="item in draftBranches" :key="item.slug">
                <button
                  type="button"
                  :aria-current="activeSlug === item.slug ? 'page' : undefined"
                  :class="[
                    'sidebar-page-item items-start py-1.5',
                    activeSlug === item.slug ? 'sidebar-page-item--active' : '',
                  ]"
                  @click="emit('select', item.slug)"
                >
                  <GitBranch class="mt-0.5 size-3.5 shrink-0 opacity-60" aria-hidden="true" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-xs font-medium">
                      {{ item.title || item.slug }}
                    </span>
                    <span
                      class="mt-0.5 flex items-center gap-1.5 truncate text-[0.65rem] text-zinc-500 dark:text-zinc-400"
                    >
                      <span class="truncate font-mono">{{ item.slug }}</span>
                      <span
                        v-if="item.pr"
                        class="inline-flex shrink-0 items-center gap-0.5 tabular-nums"
                      >
                        <GitPullRequest class="size-2.5" aria-hidden="true" />
                        #{{ item.pr.number }}
                      </span>
                    </span>
                  </span>
                  <span
                    v-if="hasLocalEdits(item.slug)"
                    class="mt-1.5 size-1.5 shrink-0 rounded-full bg-emerald-500"
                    title="未コミットのローカル変更あり"
                  ></span>
                </button>
              </li>
            </ul>
          </div>

          <!-- Published articles on main -->
          <div v-if="publishedOnly.length" class="flex flex-col gap-0.5">
            <p class="px-2 py-1 text-[0.6875rem] font-medium text-zinc-500 dark:text-zinc-400">
              公開済み
            </p>
            <ul class="flex flex-col gap-0.5">
              <li v-for="item in publishedOnly" :key="item.slug">
                <button
                  type="button"
                  :aria-current="activeSlug === item.slug ? 'page' : undefined"
                  :class="[
                    'sidebar-page-item',
                    activeSlug === item.slug ? 'sidebar-page-item--active' : '',
                  ]"
                  @click="emit('select', item.slug)"
                >
                  <FileText class="size-3.5 shrink-0 opacity-55" aria-hidden="true" />
                  <span class="min-w-0 flex-1 truncate text-xs">
                    {{ item.title || item.slug }}
                  </span>
                  <span
                    v-if="hasLocalEdits(item.slug)"
                    class="size-1.5 shrink-0 rounded-full bg-emerald-500"
                    title="未コミットのローカル変更あり"
                  ></span>
                </button>
              </li>
            </ul>
          </div>

          <p
            v-if="!localOnlyDrafts.length && !draftBranches.length && !publishedOnly.length"
            class="px-2 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400"
          >
            該当するページはありません
          </p>
        </div>
      </nav>
    </div>

    <!-- Sidebar Footer -->
    <div
      class="flex shrink-0 flex-col gap-1 border-t border-zinc-200/80 px-2 py-2 dark:border-zinc-800/80"
    >
      <a
        :href="config.blogUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="flex h-7 items-center justify-between gap-2 rounded-md px-2 text-xs text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100"
      >
        <span class="truncate">log.aomona.me を開く</span>
        <ExternalLink class="size-3 shrink-0 opacity-65" aria-hidden="true" />
      </a>

      <div v-if="user" class="flex items-center justify-between gap-1 px-1 pt-0.5">
        <a
          :href="user.htmlUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-xs text-zinc-700 hover:bg-zinc-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-zinc-300 dark:hover:bg-zinc-800/80"
        >
          <img
            :src="user.avatarUrl"
            alt=""
            width="18"
            height="18"
            class="size-4.5 shrink-0 rounded-full object-cover"
          />
          <span class="truncate tabular-nums">@{{ user.login }}</span>
        </a>
        <button
          type="button"
          :disabled="loggingOut"
          aria-label="サインアウト"
          title="サインアウト"
          class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          @click="emit('logout')"
        >
          <LogOut class="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar-page-item {
  display: flex;
  width: 100%;
  cursor: pointer;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0.375rem 0.5rem;
  text-align: left;
  color: rgb(63 63 70);
  transition:
    background-color 100ms ease,
    color 100ms ease;
}

@media (prefers-color-scheme: dark) {
  .sidebar-page-item {
    color: rgb(212 212 216);
  }
}

.sidebar-page-item:hover {
  background-color: rgb(228 228 231 / 0.65);
  color: rgb(9 9 11);
}

@media (prefers-color-scheme: dark) {
  .sidebar-page-item:hover {
    background-color: rgb(39 39 42 / 0.85);
    color: rgb(250 250 250);
  }
}

.sidebar-page-item--active {
  background-color: rgb(228 228 231 / 0.9);
  color: rgb(9 9 11);
  font-weight: 500;
}

@media (prefers-color-scheme: dark) {
  .sidebar-page-item--active {
    background-color: rgb(39 39 42);
    color: rgb(250 250 250);
  }
}

.sidebar-page-item:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
</style>
