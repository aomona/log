<script setup lang="ts">
import Header from "@/components/Header.vue";
</script>

<template>
  <div class="site-shell container mx-auto max-w-8xl p-4 sm:px-6 lg:px-8">
    <div class="site-content max-w-6xl mx-auto gap-8 flex flex-col">
      <Header />
      <main class="site-main">
        <slot />
      </main>
    </div>
  </div>
</template>

<style>
@import "tailwindcss";
@source not "../build";

:root {
  color-scheme: light dark;
}

body {
  @apply bg-white text-black dark:bg-zinc-950 dark:text-zinc-100;
}

.site-shell:has(.journal-list) {
  min-height: 100dvh;
}

.site-shell:has(.journal-list) .site-content {
  min-height: 100%;
}

.site-shell:has(.journal-list) .site-main {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
}

@media (min-height: 26em) {
  .site-shell:has(.journal-list) {
    height: 100dvh;
    overflow: clip;
  }

  .site-shell:has(.journal-list) .site-content {
    height: 100%;
  }
}

@media (max-height: 37.5em) {
  .site-shell:has(.journal-list) .site-content {
    gap: 0.75rem;
  }
}

::selection {
  background: #49e673;
  color: #871f6f;
}
</style>
