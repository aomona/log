<template>
  <div class="site-shell container mx-auto max-w-8xl p-4 sm:px-6 lg:px-8">
    <div class="site-content mx-auto flex max-w-6xl flex-col gap-6">
      <slot />
    </div>
  </div>
</template>

<style>
@import "tailwindcss";
@import "@log/shared/styles/site-theme.css";
@import "@/styles/editor.css";
</style>
