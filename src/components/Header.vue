<script setup lang="ts">
import { Link } from "@void/vue";
</script>

<template>
  <header class="flex flex-row p-20 gap-48 justify-between items-center">
    <div class="relative flex shrink-0 justify-center items-center">
      <h1>
        <Link
          href="/"
          class="flex flex-row h-21 select-none before:absolute before:inset-0 before:content-[''] focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:-outline-offset-2"
        >
          <span class="text-7xl">log.</span>
          <picture class="size-21 shrink-0">
            <source srcset="/avatar.avif" type="image/avif" />
            <img src="/avatar.jpg" alt="aomona" class="rounded-full size-full object-cover" />
          </picture>
        </Link>
      </h1>
    </div>
    <input
      class="text-7xl min-w-0 max-w-xl field-sizing-content cursor-pointer caret-current rounded-full px-10 focus:cursor-auto"
      type="text"
      aria-label="Search"
      placeholder="Search"
    />
  </header>
</template>
