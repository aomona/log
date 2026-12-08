<script setup lang="ts">
import { ExternalLink, LogOut } from "@lucide/vue";
import type { EditorConfigStatus, EditorUser } from "@/types/editor";

defineProps<{
  user: EditorUser | null;
  config: EditorConfigStatus;
  loggingOut?: boolean;
}>();

const emit = defineEmits<{
  logout: [];
}>();
</script>

<template>
  <header class="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 py-2">
    <div class="flex min-w-0 items-center gap-3">
      <a
        href="/"
        aria-label="editor.log. ホーム"
        class="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-2xl leading-none select-none focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        <span class="text-zinc-500 dark:text-zinc-400">editor.</span>
        <span>log.</span>
        <picture class="size-7 shrink-0">
          <source srcset="/avatar.avif" type="image/avif" />
          <img
            src="/avatar.jpg"
            alt=""
            width="28"
            height="28"
            class="size-full rounded-full object-cover"
          />
        </picture>
      </a>
      <a
        :href="config.blogUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="hidden min-h-8 items-center gap-1 rounded-full border border-zinc-400/70 px-2.5 py-0.5 text-xs text-zinc-600 transition-colors hover:border-zinc-700 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 sm:inline-flex dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-400 dark:hover:text-zinc-50"
      >
        <span>log.aomona.me</span>
        <ExternalLink class="size-3" aria-hidden="true" />
      </a>
    </div>

    <div v-if="user" class="flex shrink-0 items-center gap-2.5">
      <a
        :href="user.htmlUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="hidden items-center gap-2 rounded-full border border-zinc-300 px-2.5 py-1 text-xs text-zinc-700 hover:border-zinc-500 focus-visible:outline-2 focus-visible:outline-offset-2 sm:inline-flex dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
      >
        <img
          :src="user.avatarUrl"
          alt=""
          width="18"
          height="18"
          class="size-4.5 rounded-full object-cover"
        />
        <span class="tabular-nums">@{{ user.login }}</span>
      </a>
      <button
        type="button"
        :disabled="loggingOut"
        class="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-zinc-500 px-3 py-1 text-xs text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-800"
        @click="emit('logout')"
      >
        <LogOut class="size-3.5" aria-hidden="true" />
        <span>サインアウト</span>
      </button>
    </div>
  </header>
</template>
