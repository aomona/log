<script setup lang="ts">
import { Link } from "@void/vue";
import { useId } from "vue";

const avatarPath = import.meta.env.DEV ? "/public" : "";
const searchId = useId();
</script>

<template>
  <header class="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 py-2">
    <div class="shrink-0">
      <Link
        href="/"
        aria-label="log. ホーム"
        class="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-2xl leading-none tracking-tight select-none focus-visible:outline-2 focus-visible:outline-offset-4"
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
    <div role="search" class="min-w-0">
      <label :for="searchId" lang="en" class="sr-only">Search</label>
      <input
        :id="searchId"
        name="q"
        type="search"
        lang="en"
        enterkeyhint="search"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        placeholder="Search"
        class="min-h-8 w-36 min-w-0 rounded-full border border-zinc-500 bg-transparent px-3 py-1 text-base caret-current placeholder:text-zinc-600 focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-52 sm:text-sm [@media(pointer:coarse)]:min-h-11 [&::-webkit-search-cancel-button]:ms-1.5 dark:border-zinc-500 dark:placeholder:text-zinc-400"
      />
    </div>
  </header>
</template>
