<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { articleTitleTransitionName } from "@/lib/articleTitleTransition";
import {
  DUMMY_ARTICLE_BASE_PATH,
  fetchDummyArticleById,
  getCachedDummyArticle,
  type DummyArticleItem,
} from "@/lib/dummyArticles";

function readRequestedId(): number {
  if (typeof window === "undefined") return 1;
  const raw = new URLSearchParams(window.location.search).get("id");
  const parsed = raw ? Number.parseInt(raw, 10) : 1;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

const requestedId = ref(readRequestedId());
const initialArticle =
  typeof window !== "undefined" ? (getCachedDummyArticle(requestedId.value) ?? null) : null;
const article = ref<DummyArticleItem | null>(initialArticle);
const loading = ref(!initialArticle);
const errorText = ref<string | null>(null);

const transitionHref = computed(() => `${DUMMY_ARTICLE_BASE_PATH}?id=${requestedId.value}`);

const paragraphs = computed(() => {
  const body = article.value?.body ?? "";
  return body
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
});

watch(
  article,
  (value) => {
    if (typeof document !== "undefined" && value?.title) {
      document.title = `${value.title} | log.`;
    }
  },
  { immediate: true },
);

async function loadDummyArticle() {
  if (typeof window === "undefined") return;
  const id = readRequestedId();
  requestedId.value = id;

  const cached = getCachedDummyArticle(id);
  if (cached) {
    article.value = cached;
    loading.value = false;
    return;
  }

  loading.value = true;
  errorText.value = null;
  try {
    article.value = await fetchDummyArticleById(id);
  } catch (error) {
    errorText.value =
      error instanceof Error ? error.message : "ダミー記事の読み込みに失敗しました。";
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  if (!article.value) {
    void loadDummyArticle();
  }
});
</script>

<template>
  <template v-if="article">
    <h1 :style="{ viewTransitionName: articleTitleTransitionName(transitionHref) }">
      {{ article.title }}
    </h1>
    <p v-for="(paragraph, idx) in paragraphs" :key="idx">
      {{ paragraph }}
    </p>
  </template>

  <template v-else-if="loading">
    <h1 aria-busy="true">Loading…</h1>
  </template>

  <template v-else>
    <h1>記事を読み込めませんでした</h1>
    <p v-if="errorText" role="alert">{{ errorText }}</p>
  </template>
</template>
