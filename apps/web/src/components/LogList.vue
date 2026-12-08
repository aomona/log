<script setup lang="ts">
import pages from "@void/md/pages";
import { Link } from "@void/vue";
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from "vue";
import ArticleCard from "@/components/ArticleCard.vue";
import ArticleTimeline from "@/components/ArticleTimeline.vue";
import {
  buildSearchIndex,
  matchesArticle,
  type SearchIndexEntry,
  searchQuery,
  setSearchQuery,
  syncSearchFromUrl,
  toggleTagFilter,
} from "@/lib/articleSearch";
import {
  DUMMY_ARTICLE_COUNT,
  DUMMY_ARTICLE_THRESHOLD,
  fetchDummyArticles,
  type DummyArticleItem,
} from "@/lib/dummyArticles";
import { calculateMinutesToRead } from "@log/shared/lib/calculateMinutesToRead";
import { getMarkdownSource } from "@/lib/markdown";

interface ArticleItem {
  title: string;
  minutesToRead: number;
  date: string;
  location: string;
  tags?: [string?, string?];
  href: string;
  body?: string;
  isDummy?: boolean;
}

const searchIndexByHref = new Map<string, SearchIndexEntry>();
const realArticles: ArticleItem[] = [...pages]
  .sort((a, b) => new Date(a.frontmatter.date).getTime() - new Date(b.frontmatter.date).getTime())
  .map((page) => {
    const source = getMarkdownSource(page.path);
    const article: ArticleItem = {
      title: page.title,
      minutesToRead: calculateMinutesToRead(source),
      date: new Date(page.frontmatter.date).toISOString().slice(0, 10),
      location: page.frontmatter.location,
      tags: page.frontmatter.tags,
      href: page.path.replace(/\.md$/, ""),
    };
    searchIndexByHref.set(article.href, buildSearchIndex(article, source));
    return article;
  });

const canUseDummyArticles = realArticles.length < DUMMY_ARTICLE_THRESHOLD;
const dummyArticles = ref<DummyArticleItem[]>([]);
const dummyVisible = ref(false);
const dummyLoading = ref(false);
const dummyError = ref<string | null>(null);
const previewArticle = ref<DummyArticleItem | null>(null);
const previewDialogRef = ref<HTMLDialogElement>();
const previewTitleId = useId();

const allArticles = computed<ArticleItem[]>(() => {
  if (!dummyVisible.value || !dummyArticles.value.length) return realArticles;
  return [...realArticles, ...dummyArticles.value].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
});

const zIndexByHref = computed(() => {
  const map = new Map<string, number>();
  const list = allArticles.value;
  list.forEach((article, index) => {
    map.set(article.href, list.length - index);
  });
  return map;
});

interface ExitingCard {
  id: number;
  article: ArticleItem;
  offset: number;
  depth: number;
  past: number;
  rear: number;
  leaving: boolean;
  opacity: number;
  zIndex: number;
  delay: number;
}

// The reference advances one card per 160px at 55% scroll sensitivity.
const scrollPerCard = 290;
const rearCards = 3;
const filteredArticles = computed(() =>
  allArticles.value.filter((article) => {
    const entry = searchIndexByHref.get(article.href);
    return entry ? matchesArticle(entry, searchQuery.value) : true;
  }),
);
const newestIndex = computed(() => Math.max(0, filteredArticles.value.length - 1));
const initialCard = Math.max(0, Math.max(0, realArticles.length - 1) - rearCards);
const scrollDistance = computed(() => newestIndex.value * scrollPerCard);
const cardHelpId = useId();
const scrollport = ref<HTMLElement>();
const stage = ref<HTMLElement>();
const progress = ref(initialCard);
const active = computed(() => Math.max(0, Math.min(newestIndex.value, Math.round(progress.value))));
const trail = ref(0);
const spread = ref(0);
const liveAnnouncement = ref("");
const isReflowing = ref(false);
const exitingCards = ref<ExitingCard[]>([]);
const enteringHrefs = ref(new Set<string>());
let frame = 0;
let settleTimer = 0;
let announceTimer = 0;
let reflowTimer = 0;
let exitTimer = 0;
let exitId = 0;
let lastFrame = 0;
let spreadSpeed = 0;
let reducedMotion: MediaQueryList | undefined;
let target = initialCard;
let pendingCardFocus: number | undefined;
let lastAnnounced = initialCard;
let suppressScroll = false;
let mounted = false;

function formatJapaneseDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
}

function cardOpacity(index: number, currentProgress: number) {
  return Math.max(
    0,
    Math.min(1, index - currentProgress + 2, currentProgress + rearCards + 1 - index),
  );
}

function announceSettled() {
  window.clearTimeout(announceTimer);
  const index = active.value;
  if (index === lastAnnounced) return;
  const article = filteredArticles.value[index];
  if (!article) return;
  lastAnnounced = index;
  const position = newestIndex.value - index + 1;
  liveAnnouncement.value = `全${filteredArticles.value.length}件中${position}件目: ${formatJapaneseDate(article.date)} ${article.title}`;
}

function scheduleAnnounce(delay = 250) {
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(announceSettled, delay);
}

function measureProgress() {
  const distance = scrollport.value?.scrollTop ?? 0;
  return newestIndex.value - Math.max(0, Math.min(distance, scrollDistance.value)) / scrollPerCard;
}

function stopReflow() {
  window.clearTimeout(reflowTimer);
  isReflowing.value = false;
  if (enteringHrefs.value.size) enteringHrefs.value = new Set();
}

function animate(time: number) {
  frame = 0;
  const elapsed = lastFrame ? Math.max(1, Math.min(time - lastFrame, 100)) : 16;
  const previous = progress.value;
  const delta = target - previous;
  const aligned = Math.abs(delta) <= 0.001;

  if (reducedMotion?.matches || (aligned && spread.value <= 0.002)) {
    progress.value = target;
    trail.value = 0;
    spread.value = 0;
    spreadSpeed = 0;
    lastFrame = 0;
    scheduleAnnounce();
    return;
  }

  progress.value = aligned ? target : previous + delta * (1 - Math.exp(-elapsed / 90));
  const speed = aligned ? 0 : ((progress.value - previous) * 1000) / elapsed;
  spreadSpeed += (Math.abs(speed) - spreadSpeed) * (1 - Math.exp(-elapsed / 110));
  const strength = Math.max(0, Math.min(1, (spreadSpeed - 4.5) / 10));
  const desiredSpread = strength * strength * (3 - 2 * strength);
  spread.value += (desiredSpread - spread.value) * (1 - Math.exp(-elapsed / 110));
  trail.value = Math.max(-10, Math.min(10, speed * 0.42));
  lastFrame = time;
  frame = requestAnimationFrame(animate);
}

function onScroll() {
  if (suppressScroll) return;
  if (isReflowing.value) stopReflow();
  target = measureProgress();
  if (!frame && target !== progress.value) frame = requestAnimationFrame(animate);

  window.clearTimeout(settleTimer);
  const nearest = Math.round(target);
  if (!reducedMotion?.matches && Math.abs(target - nearest) > 0.01) {
    settleTimer = window.setTimeout(() => scrollToCard(nearest), 220);
  } else if (!("onscrollend" in window)) {
    scheduleAnnounce();
  }
}

function onScrollEnd() {
  if (suppressScroll) return;
  if (Math.abs(target - progress.value) <= 0.01) scheduleAnnounce(120);
}

function onReducedMotionChange() {
  if (!reducedMotion?.matches) return;
  cancelAnimationFrame(frame);
  frame = 0;
  window.clearTimeout(settleTimer);
  window.clearTimeout(exitTimer);
  stopReflow();
  exitingCards.value = [];
  progress.value = target;
  trail.value = 0;
  spread.value = 0;
  spreadSpeed = 0;
  lastFrame = 0;
  scheduleAnnounce(120);
}

function onTimelineWheel(event: WheelEvent) {
  const viewport = scrollport.value;
  if (!viewport || event.ctrlKey || !event.deltaY) return;
  event.preventDefault();
  const unit =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? viewport.clientHeight
        : 1;
  viewport.scrollBy({ top: event.deltaY * unit, behavior: "instant" });
}

function scrollToCard(index: number, instant = false) {
  window.clearTimeout(settleTimer);
  if (isReflowing.value) stopReflow();
  const next = Math.max(0, Math.min(filteredArticles.value.length - 1, index));
  scrollport.value?.scrollTo({
    top: (newestIndex.value - next) * scrollPerCard,
    behavior: instant || reducedMotion?.matches ? "instant" : "smooth",
  });
}

function selectCard(index: number, instant = false) {
  pendingCardFocus = index;
  const activeLink = stage.value?.querySelector("[data-active-card] h2 :is(a, button)");
  if (document.activeElement !== activeLink || Math.abs(index - active.value) > 1) {
    stage.value?.focus({ preventScroll: true });
  }
  scrollToCard(index, instant);
}

function onKey(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey
  ) {
    return;
  }
  const current = pendingCardFocus ?? active.value;
  const maxIndex = newestIndex.value;
  const next = {
    ArrowDown: current - 1,
    ArrowRight: current + 1,
    ArrowUp: current + 1,
    ArrowLeft: current - 1,
    PageUp: Math.min(maxIndex, current + rearCards),
    PageDown: Math.max(0, current - rearCards),
    Home: maxIndex,
    End: 0,
  }[event.key];
  if (next === undefined || next === current || next < 0 || next > maxIndex) return;
  event.preventDefault();
  selectCard(next, true);
}

function onFocusOut(event: FocusEvent) {
  if (!stage.value?.contains(event.relatedTarget as Node | null)) pendingCardFocus = undefined;
}

function onSelectTag(tag: string) {
  toggleTagFilter(tag);
}

function clearSearch() {
  setSearchQuery("");
}

async function toggleDummyArticles() {
  if (!canUseDummyArticles || dummyLoading.value) return;
  dummyError.value = null;

  if (dummyVisible.value) {
    dummyVisible.value = false;
    closeDummyPreview();
    liveAnnouncement.value = "ダミー記事を非表示にしました";
    return;
  }

  if (dummyArticles.value.length > 0) {
    dummyVisible.value = true;
    liveAnnouncement.value = `ダミー記事を${dummyArticles.value.length}件表示しました`;
    return;
  }

  dummyLoading.value = true;
  try {
    const fetched = await fetchDummyArticles();
    for (const item of fetched) {
      searchIndexByHref.set(item.href, buildSearchIndex(item, item.body));
    }
    dummyArticles.value = fetched;
    dummyVisible.value = true;
    liveAnnouncement.value = `ダミー記事を${fetched.length}件読み込みました`;
  } catch (error) {
    dummyError.value =
      error instanceof Error ? error.message : "ダミー記事の読み込みに失敗しました。";
    liveAnnouncement.value = dummyError.value;
  } finally {
    dummyLoading.value = false;
  }
}

function openDummyPreview(article: ArticleItem) {
  if (!article.isDummy) return;
  previewArticle.value = article as DummyArticleItem;
  nextTick(() => {
    previewDialogRef.value?.showModal();
  });
}

function closeDummyPreview() {
  previewDialogRef.value?.close();
}

function onPreviewDialogClick(event: MouseEvent) {
  const dialog = previewDialogRef.value;
  if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
  const rect = dialog.getBoundingClientRect();
  const inside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (!inside) {
    dialog.close();
  }
}

function syncScrollPosition(nextIndex: number) {
  suppressScroll = true;
  nextTick(() => {
    if (scrollport.value) {
      scrollport.value.scrollTop = (newestIndex.value - nextIndex) * scrollPerCard;
    }
    requestAnimationFrame(() => {
      suppressScroll = false;
    });
  });
}

watch(filteredArticles, (nextList, prevList) => {
  if (!mounted) return;
  const prevProgress = progress.value;
  const prevNewest = Math.max(0, prevList.length - 1);
  const prevActive = Math.max(0, Math.min(prevNewest, Math.round(prevProgress)));
  const prevRear = Math.min(rearCards, Math.max(0, prevNewest - prevProgress));
  const nextHrefs = new Set(nextList.map((article) => article.href));
  const prevVisibleHrefs = new Set<string>();
  const newExits: ExitingCard[] = [];

  for (let i = 0; i < prevList.length; i++) {
    if (i < prevActive - 1 || i > prevActive + rearCards) continue;
    const article = prevList[i];
    prevVisibleHrefs.add(article.href);
    if (!reducedMotion?.matches && !nextHrefs.has(article.href)) {
      const offset = i - prevProgress;
      newExits.push({
        id: ++exitId,
        article,
        offset,
        depth: Math.max(0, Math.min(1, offset / rearCards)),
        past: Math.max(0, prevProgress - i),
        rear: prevRear,
        leaving: i < prevProgress,
        opacity: cardOpacity(i, prevProgress),
        zIndex: zIndexByHref.value.get(article.href) ?? 0,
        delay: Math.max(0, Math.round(offset)) * 28,
      });
    }
  }

  const preservedActiveHref = prevList[prevActive]?.href;
  const preservedIndex = preservedActiveHref
    ? nextList.findIndex((article) => article.href === preservedActiveHref)
    : -1;
  const newNewest = Math.max(0, nextList.length - 1);
  const nextIndex =
    preservedIndex !== -1
      ? preservedIndex
      : nextList.length === 0
        ? 0
        : reducedMotion?.matches
          ? newNewest
          : Math.max(0, newNewest - Math.min(rearCards, newNewest));

  cancelAnimationFrame(frame);
  frame = 0;
  window.clearTimeout(settleTimer);
  trail.value = 0;
  spread.value = 0;
  spreadSpeed = 0;
  lastFrame = 0;
  pendingCardFocus = undefined;

  if (!reducedMotion?.matches) {
    const keptExits = exitingCards.value.filter((ghost) => !nextHrefs.has(ghost.article.href));
    exitingCards.value = [...keptExits, ...newExits];
    window.clearTimeout(exitTimer);
    if (exitingCards.value.length) {
      exitTimer = window.setTimeout(() => {
        exitingCards.value = [];
      }, 420);
    }

    const entering = new Set<string>();
    for (let i = 0; i < nextList.length; i++) {
      if (i < nextIndex - 1 || i > nextIndex + rearCards) continue;
      if (!prevVisibleHrefs.has(nextList[i].href)) entering.add(nextList[i].href);
    }
    enteringHrefs.value = entering;
    isReflowing.value = true;
    window.clearTimeout(reflowTimer);
    reflowTimer = window.setTimeout(stopReflow, 460);
  } else {
    exitingCards.value = [];
    stopReflow();
  }

  progress.value = target = nextIndex;
  lastAnnounced = nextIndex;
  syncScrollPosition(nextIndex);

  window.clearTimeout(announceTimer);
  const trimmed = searchQuery.value.trim();
  announceTimer = window.setTimeout(() => {
    if (!trimmed) {
      liveAnnouncement.value = `全${allArticles.value.length}件の記事を表示しています`;
    } else if (nextList.length === 0) {
      liveAnnouncement.value = `「${trimmed}」に一致する記事はありません`;
    } else {
      liveAnnouncement.value = `「${trimmed}」で絞り込み: ${nextList.length}件の記事`;
    }
  }, 260);
});

watch(active, async (index) => {
  const group = stage.value;
  if (!group) return;
  const focused = document.activeElement;
  const focusedCard = group.querySelector("[data-active-card] h2 :is(a, button)");
  if (
    !((focused === group && pendingCardFocus === index) || (focusedCard && focused === focusedCard))
  ) {
    return;
  }
  pendingCardFocus = undefined;
  await nextTick();
  if (
    index === active.value &&
    (document.activeElement === focused || document.activeElement === document.body)
  ) {
    group
      .querySelector<HTMLElement>("[data-active-card] h2 :is(a, button)")
      ?.focus({ preventScroll: true });
  }
});

onMounted(() => {
  reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  reducedMotion.addEventListener("change", onReducedMotionChange);
  syncSearchFromUrl();
  const maxIndex = newestIndex.value;
  const startCard = reducedMotion.matches
    ? maxIndex
    : Math.max(0, maxIndex - Math.min(rearCards, maxIndex));
  if (scrollport.value) scrollport.value.scrollTop = (maxIndex - startCard) * scrollPerCard;
  progress.value = target = measureProgress();
  lastAnnounced = Math.round(progress.value);
  mounted = true;
  window.addEventListener("resize", onScroll);
});

onUnmounted(() => {
  reducedMotion?.removeEventListener("change", onReducedMotionChange);
  window.removeEventListener("resize", onScroll);
  cancelAnimationFrame(frame);
  window.clearTimeout(settleTimer);
  window.clearTimeout(announceTimer);
  window.clearTimeout(reflowTimer);
  window.clearTimeout(exitTimer);
});
</script>

<template>
  <section class="journal-list relative -mr-3 flex min-h-0 flex-1 sm:mr-0">
    <h1 class="sr-only">記事一覧</h1>
    <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {{ liveAnnouncement }}
    </p>
    <div
      ref="scrollport"
      class="scrollport min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain [container-type:size] [scrollbar-width:none]"
      @scroll.passive="onScroll"
      @scrollend="onScrollEnd"
    >
      <div
        v-if="filteredArticles.length || exitingCards.length"
        class="journal relative"
        :style="{ '--scroll-distance': `${scrollDistance}px` }"
      >
        <div
          ref="stage"
          role="group"
          tabindex="-1"
          aria-label="記事カード"
          class="stage sticky isolate overflow-clip focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-700 forced-colors:focus-visible:outline-[Highlight] dark:focus-visible:outline-sky-300"
          @keydown="onKey"
          @focusout="onFocusOut"
        >
          <p :id="cardHelpId" class="sr-only">
            上下の矢印キーで記事を選び、Enterで開きます。PageUpとPageDownでまとめて移動、Homeで最新、Endで最古の記事へ移動できます。
          </p>
          <svg class="pointer-events-none absolute size-0" aria-hidden="true">
            <defs>
              <filter id="journal-motion-trail" x="-5%" y="-5%" width="110%" height="110%">
                <feGaussianBlur in="SourceGraphic" stdDeviation="0.55" />
                <feComponentTransfer result="ghost">
                  <feFuncA type="linear" slope="0.24" />
                </feComponentTransfer>
                <feOffset in="ghost" :dx="-trail" :dy="-trail * 0.7" result="far" />
                <feOffset in="ghost" :dx="-trail * 0.44" :dy="-trail * 0.31" result="near" />
                <feMerge>
                  <feMergeNode in="far" />
                  <feMergeNode in="near" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
          </svg>
          <div
            v-if="!filteredArticles.length"
            class="empty-state absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-4 text-center"
          >
            <p class="text-sm text-zinc-600 dark:text-zinc-300">
              「{{ searchQuery.trim() }}」に一致する記事はありません
            </p>
            <button
              type="button"
              class="min-h-9 cursor-pointer rounded-full border border-zinc-500 px-4 py-1 text-sm text-zinc-900 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 forced-colors:border-[ButtonText] forced-colors:focus-visible:outline-[Highlight] dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-300"
              @click="clearSearch"
            >
              絞り込みを解除
            </button>
          </div>
          <ul
            role="list"
            class="absolute inset-0 motion-reduce:filter-none!"
            :style="{
              '--rear': Math.min(rearCards, Math.max(0, newestIndex - progress)),
              '--spread': spread,
              filter: Math.abs(trail) > 0.18 ? 'url(#journal-motion-trail)' : undefined,
            }"
          >
            <li
              v-for="ghost in exitingCards"
              :key="`exit:${ghost.id}`"
              aria-hidden="true"
              inert
              class="sheet sheet--exiting pointer-events-none absolute left-1/2 rounded-xl border border-black/45 bg-white [corner-shape:superellipse(2)] forced-colors:border-[CanvasText] dark:border-white/42 dark:bg-zinc-950"
              :class="{ 'sheet--leaving': ghost.leaving }"
              :style="{
                '--offset': ghost.offset,
                '--depth': ghost.depth,
                '--past': ghost.past,
                '--rear': ghost.rear,
                '--exit-opacity': ghost.opacity,
                '--exit-delay': `${ghost.delay}ms`,
                zIndex: ghost.zIndex,
              }"
            >
              <ArticleCard v-bind="ghost.article" :interactive-tags="false" />
            </li>
            <li
              v-for="(article, index) in filteredArticles"
              :key="article.href"
              class="sheet group/card absolute left-1/2 rounded-xl border border-black/45 bg-white [corner-shape:superellipse(2)] forced-colors:border-[CanvasText] dark:border-white/42 dark:bg-zinc-950"
              :class="{
                'sheet--leaving': index < progress,
                'sheet--reflow': isReflowing && !enteringHrefs.has(article.href),
                'sheet--entering': enteringHrefs.has(article.href),
                'hover:border-black/75 focus-within:border-black/75 dark:hover:border-white/75 dark:focus-within:border-white/75':
                  index !== active,
                'motion-reduce:invisible': index !== active,
              }"
              :style="{
                '--offset': index - progress,
                '--depth': Math.max(0, Math.min(1, (index - progress) / rearCards)),
                '--past': Math.max(0, progress - index),
                '--target-opacity': cardOpacity(index, progress),
                opacity: cardOpacity(index, progress),
                zIndex: zIndexByHref.get(article.href) ?? 0,
              }"
              :inert="index < active - 1 || index > active + rearCards"
            >
              <div :inert="index !== active" :data-active-card="index === active ? '' : undefined">
                <ArticleCard
                  v-bind="article"
                  :described-by="index === active ? cardHelpId : undefined"
                  @select-tag="onSelectTag"
                  @open-dummy="openDummyPreview(article)"
                />
              </div>
              <button
                v-if="article.isDummy && index > active && index <= active + rearCards"
                type="button"
                tabindex="-1"
                class="absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-700 forced-colors:focus-visible:outline-[Highlight] dark:focus-visible:outline-sky-300"
                :aria-label="article.title"
                @click="openDummyPreview(article)"
              ></button>
              <Link
                v-else-if="index > active && index <= active + rearCards"
                :href="article.href"
                prefetch="hover"
                tabindex="-1"
                class="absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-700 forced-colors:focus-visible:outline-[Highlight] dark:focus-visible:outline-sky-300"
                :aria-label="article.title"
              />
              <button
                v-else-if="index === active - 1"
                type="button"
                tabindex="-1"
                class="absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-700 forced-colors:focus-visible:outline-[Highlight] dark:focus-visible:outline-sky-300"
                :aria-label="`${article.title}を手前に移動`"
                @click="selectCard(index)"
              ></button>
            </li>
          </ul>
        </div>
      </div>
      <div v-else class="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
        <p class="text-sm text-zinc-600 dark:text-zinc-300">
          {{
            allArticles.length
              ? `「${searchQuery.trim()}」に一致する記事はありません`
              : "記事はまだありません"
          }}
        </p>
        <div class="flex flex-wrap items-center justify-center gap-2">
          <button
            v-if="allArticles.length && searchQuery.trim()"
            type="button"
            class="min-h-9 cursor-pointer rounded-full border border-zinc-500 px-4 py-1 text-sm text-zinc-900 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 forced-colors:border-[ButtonText] forced-colors:focus-visible:outline-[Highlight] dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-300"
            @click="clearSearch"
          >
            絞り込みを解除
          </button>
          <button
            v-if="canUseDummyArticles && !dummyVisible"
            type="button"
            :disabled="dummyLoading"
            class="min-h-9 cursor-pointer rounded-full border border-zinc-500 px-4 py-1 text-sm text-zinc-900 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-wait disabled:opacity-60 forced-colors:border-[ButtonText] forced-colors:focus-visible:outline-[Highlight] dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-300"
            @click="toggleDummyArticles"
          >
            {{ dummyLoading ? "読み込み中…" : `ダミー記事を${DUMMY_ARTICLE_COUNT}件表示` }}
          </button>
        </div>
        <p v-if="dummyError" role="alert" class="text-xs text-red-600 dark:text-red-400">
          {{ dummyError }}
        </p>
      </div>
    </div>
    <div
      v-if="canUseDummyArticles && (filteredArticles.length || dummyVisible)"
      class="pointer-events-none absolute right-0 bottom-2 left-0 z-20 flex flex-col items-center gap-1.5 sm:items-start sm:pl-2"
    >
      <p
        v-if="dummyError"
        role="alert"
        class="pointer-events-auto rounded-full border border-red-400/50 bg-white/95 px-3 py-1 text-xs text-red-700 backdrop-blur-sm dark:border-red-500/40 dark:bg-zinc-950/95 dark:text-red-300"
      >
        {{ dummyError }}
      </p>
      <button
        type="button"
        :disabled="dummyLoading"
        :aria-pressed="dummyVisible ? 'true' : 'false'"
        class="pointer-events-auto min-h-8 cursor-pointer rounded-full border border-zinc-400/80 bg-white/90 px-3.5 py-1 text-xs text-zinc-700 backdrop-blur-sm transition-colors hover:border-zinc-700 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-wait disabled:opacity-60 [@media(pointer:coarse)]:min-h-11 forced-colors:border-[ButtonText] forced-colors:focus-visible:outline-[Highlight] dark:border-zinc-700 dark:bg-zinc-950/90 dark:text-zinc-300 dark:hover:border-zinc-400 dark:hover:text-zinc-50 dark:focus-visible:outline-sky-300"
        @click="toggleDummyArticles"
      >
        {{
          dummyLoading
            ? "ダミー記事を読み込み中…"
            : dummyVisible
              ? "ダミー記事を隠す"
              : `ダミー記事を${DUMMY_ARTICLE_COUNT}件表示`
        }}
      </button>
    </div>
    <ArticleTimeline
      v-if="filteredArticles.length || exitingCards.length"
      :articles="filteredArticles"
      :active="active"
      :progress="progress"
      @select="scrollToCard"
      @wheel="onTimelineWheel"
    />
    <dialog
      ref="previewDialogRef"
      :aria-labelledby="previewTitleId"
      closedby="any"
      class="dummy-preview-dialog m-auto w-[min(38rem,calc(100vw-2rem))] rounded-xl border border-black/45 bg-white p-6 text-zinc-950 [corner-shape:superellipse(2)] dark:border-white/42 dark:bg-zinc-950 dark:text-zinc-100"
      @click="onPreviewDialogClick"
    >
      <template v-if="previewArticle">
        <div
          class="mb-3 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400"
        >
          <span class="tabular-nums">
            {{ previewArticle.date }} · {{ previewArticle.minutesToRead }} min to read
          </span>
          <span
            class="rounded-full border border-zinc-300 px-2 py-0.5 text-[0.7rem] dark:border-zinc-700"
          >
            Dummy API Preview
          </span>
        </div>
        <h2 :id="previewTitleId" class="text-xl leading-snug font-medium">
          {{ previewArticle.title }}
        </h2>
        <p class="mt-4 text-sm leading-7 whitespace-pre-line text-zinc-700 dark:text-zinc-300">
          {{ previewArticle.body }}
        </p>
        <div
          v-if="previewArticle.tags.some(Boolean)"
          class="mt-4 flex flex-wrap gap-1.5 text-xs text-zinc-600 dark:text-zinc-400"
        >
          <span
            v-for="tag in previewArticle.tags.filter(Boolean)"
            :key="tag"
            class="rounded-full border border-zinc-300 px-2.5 py-0.5 dark:border-zinc-700"
          >
            #{{ tag }}
          </span>
        </div>
        <div class="mt-6 flex justify-end">
          <button
            type="button"
            class="min-h-9 cursor-pointer rounded-full border border-zinc-500 px-4 py-1 text-sm text-zinc-900 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-sky-300"
            @click="closeDummyPreview"
          >
            閉じる
          </button>
        </div>
      </template>
    </dialog>
  </section>
</template>

<style scoped>
@media (max-height: 26em) {
  .scrollport {
    min-height: 18rem;
  }
}

.journal {
  --stage-height: 100cqh;
  --gutter-start: 0.25rem;
  --gutter-end: 0.25rem;
  --arc-width: clamp(8px, 3cqw, 36px);
  --sheet-width: min(
    688px,
    calc(100cqw - var(--arc-width) - var(--gutter-start) - var(--gutter-end))
  );
  --shift-x: max(
    0px,
    calc(var(--arc-width) + var(--gutter-start) - (100cqw - var(--sheet-width)) / 2)
  );
  --sheet-height: min(13.5rem, 99cqh);
  --gap: min(64px, max(0px, (var(--stage-height) - var(--sheet-height) - 1rem) / 3));
  --peek: min(calc(var(--stage-height) * 0.075), calc(var(--sheet-height) * 0.24));
  height: calc(var(--stage-height) + var(--scroll-distance));
}

@media (min-width: 40rem) {
  .journal {
    --gutter-start: 0.75rem;
    --gutter-end: 0.75rem;
    --arc-width: clamp(12px, 3.5cqw, 36px);
  }
}

.stage {
  top: 0;
  height: var(--stage-height);
}

.sheet {
  width: var(--sheet-width);
  --stack-top: calc(50% - var(--sheet-height) / 2 + var(--rear) * var(--gap) / 2);
  --spread-room: min(
    44px,
    max(0px, (var(--stage-height) - var(--sheet-height) - var(--rear) * var(--gap)) / 2 - 8px)
  );
  --sheet-x: calc(
    -50% + var(--shift-x) - sin(min(90deg, max(0, var(--offset)) * 18deg)) * var(--arc-width)
  );
  --sheet-y: calc(
    -1 * max(0, var(--offset)) * var(--gap) - var(--spread) * var(--spread-room) * var(--depth) *
      var(--depth)
  );
  top: var(--stack-top);
  translate: var(--sheet-x) var(--sheet-y);
}

.sheet--leaving {
  --exit: min(1, var(--past));
  --eased-exit: calc(var(--exit) * var(--exit) * (3 - 2 * var(--exit)));
  --peek-travel: calc(
    (var(--stage-height) + var(--sheet-height) - var(--rear) * var(--gap)) / 2 - var(--peek)
  );
  --sheet-x: calc(-50% + var(--shift-x));
  --sheet-y: calc(
    var(--eased-exit) * var(--peek-travel) + max(0, var(--past) - 1) * (var(--peek) + 10px)
  );
}

@media (prefers-reduced-motion: no-preference) {
  .sheet--reflow {
    transition:
      translate 380ms cubic-bezier(0.22, 1, 0.36, 1) 45ms,
      top 380ms cubic-bezier(0.22, 1, 0.36, 1) 45ms,
      opacity 320ms ease-out 45ms;
  }

  .sheet--exiting {
    animation: sheet-filter-exit 280ms cubic-bezier(0.32, 0, 0.2, 1) var(--exit-delay, 0ms) both;
  }

  .sheet--entering {
    animation: sheet-filter-enter 360ms cubic-bezier(0.22, 1, 0.36, 1) 70ms both;
  }

  .empty-state {
    animation: empty-state-enter 260ms ease-out 120ms both;
  }
}

@keyframes sheet-filter-exit {
  from {
    opacity: var(--exit-opacity, 1);
    translate: var(--sheet-x) var(--sheet-y);
  }
  to {
    opacity: 0;
    translate: calc(var(--sheet-x) + min(7rem, 26cqw)) var(--sheet-y);
  }
}

@keyframes sheet-filter-enter {
  from {
    opacity: 0;
    translate: calc(var(--sheet-x) - min(3.5rem, 14cqw)) var(--sheet-y);
  }
  to {
    opacity: var(--target-opacity, 1);
    translate: var(--sheet-x) var(--sheet-y);
  }
}

@keyframes empty-state-enter {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .journal {
    --arc-width: 0px;
  }

  .sheet {
    top: calc(50% - var(--sheet-height) / 2);
    translate: -50% 0;
  }
}

.dummy-preview-dialog:modal {
  overscroll-behavior: contain;
}

.dummy-preview-dialog::backdrop {
  background: rgb(0 0 0 / 0.45);
  overflow: hidden;
  overscroll-behavior: contain;
}
</style>
