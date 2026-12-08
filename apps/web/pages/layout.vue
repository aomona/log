<script setup lang="ts">
import { useRouter } from "@void/vue";
import { computed } from "vue";
import Header from "@/components/Header.vue";

const router = useRouter();
const isJournalList = computed(() => router.path === "/");
</script>

<template>
  <div
    class="site-shell container mx-auto max-w-8xl p-4 sm:px-6 lg:px-8"
    :class="{ 'site-shell--journal': isJournalList }"
  >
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
@import "@log/shared/styles/site-theme.css";
@source not "../build";

.site-shell:is(.site-shell--journal, :has(.journal-list)) {
  min-height: 100dvh;
}

.site-shell:is(.site-shell--journal, :has(.journal-list)) .site-content {
  min-height: 100%;
}

.site-shell:is(.site-shell--journal, :has(.journal-list)) .site-main {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
}

@media (min-height: 26em) {
  .site-shell:is(.site-shell--journal, :has(.journal-list)) {
    height: 100dvh;
    overflow: clip;
  }

  .site-shell:is(.site-shell--journal, :has(.journal-list)) .site-content {
    height: 100%;
  }
}

@media (max-height: 37.5em) {
  .site-shell:is(.site-shell--journal, :has(.journal-list)) .site-content {
    gap: 0.75rem;
  }
}
</style>
