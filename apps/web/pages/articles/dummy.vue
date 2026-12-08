<script setup lang="ts">
import { useNavigation, useRouter } from "@void/vue";
import { computed, onMounted, ref, watch } from "vue";
import { articleTitleTransitionName } from "@/lib/articleTitleTransition";
import {
  DUMMY_ARTICLE_BASE_PATH,
  fetchDummyArticleById,
  getCachedDummyArticle,
  type DummyArticleItem,
} from "@/lib/dummyArticles";

const router = useRouter();
const navigation = useNavigation();

function parseArticleId(search: string): number {
  const raw = new URLSearchParams(search).get("id");
  const parsed = raw ? Number.parseInt(raw, 10) : 1;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

const requestedId = computed(() => {
  const navLocation = navigation.location;
  if (navLocation && navLocation.pathname === DUMMY_ARTICLE_BASE_PATH) {
    return parseArticleId(navLocation.search);
  }
  if (router.path === DUMMY_ARTICLE_BASE_PATH && router.url.search) {
    return parseArticleId(router.url.search);
  }
  if (typeof window !== "undefined" && window.location.pathname === DUMMY_ARTICLE_BASE_PATH) {
    return parseArticleId(window.location.search);
  }
  return 1;
});

const initialArticle =
  typeof window !== "undefined" ? (getCachedDummyArticle(requestedId.value) ?? null) : null;
const article = ref<DummyArticleItem | null>(initialArticle);
const loading = ref(!initialArticle);
const errorText = ref<string | null>(null);
let loadSeq = 0;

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

async function loadDummyArticle(id = requestedId.value) {
  if (typeof window === "undefined") return;
  const seq = ++loadSeq;

  const cached = getCachedDummyArticle(id);
  if (cached) {
    article.value = cached;
    loading.value = false;
    errorText.value = null;
    return;
  }

  loading.value = true;
  errorText.value = null;
  try {
    const loaded = await fetchDummyArticleById(id);
    if (seq !== loadSeq) return;
    article.value = loaded;
  } catch (error) {
    if (seq !== loadSeq) return;
    errorText.value =
      error instanceof Error ? error.message : "ダミー記事の読み込みに失敗しました。";
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
    }
  }
}

watch(requestedId, (id) => {
  if (article.value?.id !== id) {
    void loadDummyArticle(id);
  }
});

onMounted(() => {
  if (!article.value || article.value.id !== requestedId.value) {
    void loadDummyArticle(requestedId.value);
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
