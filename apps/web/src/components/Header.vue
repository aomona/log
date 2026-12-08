<script setup lang="ts">
import { Link, useRouter } from "@void/vue";
import { onMounted, onUnmounted, ref, useId, watch } from "vue";
import { searchQuery, setSearchQuery, syncSearchFromUrl } from "@/lib/articleSearch";

const avatarPath = import.meta.env.DEV ? "/public" : "";
const searchId = useId();
const router = useRouter();
const inputValue = ref(searchQuery.value);
const isComposing = ref(false);
let inputTimer = 0;

function flushQuery(value: string) {
  window.clearTimeout(inputTimer);
  setSearchQuery(value);
}

function onInput(event: Event) {
  const value = (event.target as HTMLInputElement).value;
  inputValue.value = value;
  if (isComposing.value) return;
  if (router.path !== "/") return;

  window.clearTimeout(inputTimer);
  if (!value.trim()) {
    setSearchQuery("");
  } else {
    inputTimer = window.setTimeout(() => setSearchQuery(value), 80);
  }
}

function onCompositionStart() {
  isComposing.value = true;
}

function onCompositionEnd(event: CompositionEvent) {
  isComposing.value = false;
  const value = (event.target as HTMLInputElement).value;
  inputValue.value = value;
  if (router.path === "/") flushQuery(value);
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== "Enter") return;
  if (event.isComposing || event.keyCode === 229) {
    event.preventDefault();
  }
}

function onSubmit() {
  if (isComposing.value) return;
  const trimmed = inputValue.value.trim();
  if (router.path === "/") {
    flushQuery(inputValue.value);
    return;
  }
  setSearchQuery(trimmed, { syncUrl: false });
  void router.visit(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
}

function onHomeClick() {
  if (router.path === "/" && searchQuery.value) {
    inputValue.value = "";
    flushQuery("");
  }
}

watch(searchQuery, (value) => {
  if (!isComposing.value && value !== inputValue.value) {
    inputValue.value = value;
  }
});

onMounted(() => {
  syncSearchFromUrl();
  inputValue.value = searchQuery.value;
  window.addEventListener("popstate", syncSearchFromUrl);
});

onUnmounted(() => {
  window.clearTimeout(inputTimer);
  window.removeEventListener("popstate", syncSearchFromUrl);
});
</script>

<template>
  <header class="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 py-2">
    <div class="shrink-0">
      <Link
        href="/"
        aria-label="log. ホーム"
        class="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-2xl leading-none tracking-tight select-none focus-visible:outline-2 focus-visible:outline-offset-4"
        @click="onHomeClick"
      >
        <span>log.</span>
        <picture class="size-7 shrink-0">
          <source :srcset="`${avatarPath}/avatar.avif`" type="image/avif" />
          <img
            :src="`${avatarPath}/avatar.jpg`"
            alt=""
            width="28"
            height="28"
            class="size-full rounded-full object-cover"
          />
        </picture>
      </Link>
    </div>
    <form role="search" class="min-w-0" @submit.prevent="onSubmit">
      <label :for="searchId" lang="en" class="sr-only">Search</label>
      <input
        :id="searchId"
        :value="inputValue"
        name="q"
        type="search"
        lang="en"
        enterkeyhint="search"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        placeholder="Search"
        class="min-h-8 w-36 min-w-0 rounded-full border border-zinc-500 bg-transparent px-3 py-1 text-base caret-current placeholder:text-zinc-600 focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-52 sm:text-sm [@media(pointer:coarse)]:min-h-11 [&::-webkit-search-cancel-button]:ms-1.5 dark:border-zinc-500 dark:placeholder:text-zinc-400"
        @input="onInput"
        @compositionstart="onCompositionStart"
        @compositionend="onCompositionEnd"
        @keydown="onKeyDown"
      />
    </form>
  </header>
</template>
