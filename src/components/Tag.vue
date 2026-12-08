<script setup lang="ts">
const props = defineProps<{
  clickable?: boolean;
  active?: boolean;
  ariaLabel?: string;
}>();

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();
</script>

<template>
  <button
    v-if="props.clickable"
    type="button"
    :aria-pressed="props.active ? 'true' : 'false'"
    :aria-label="props.ariaLabel"
    :class="[
      'relative z-1 flex min-h-8 min-w-0 cursor-pointer items-center justify-center rounded-full border px-2 py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 forced-colors:focus-visible:outline-[Highlight] dark:focus-visible:outline-sky-300',
      props.active
        ? 'border-zinc-950 bg-zinc-950 font-semibold text-white hover:bg-zinc-800 forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200'
        : 'border-current bg-white hover:bg-zinc-200 forced-colors:border-[CanvasText] dark:bg-zinc-950 dark:hover:bg-zinc-700',
    ]"
    @click="emit('click', $event)"
  >
    <span class="min-w-0 truncate">
      <span v-if="props.active" aria-hidden="true">#</span>
      <slot />
    </span>
  </button>
  <span
    v-else
    :class="[
      'flex min-h-8 min-w-0 items-center justify-center rounded-full border px-2 py-1 text-sm',
      props.active
        ? 'border-zinc-950 bg-zinc-950 font-semibold text-white forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
        : 'border-current bg-white forced-colors:border-[CanvasText] dark:bg-zinc-950',
    ]"
  >
    <span class="min-w-0 truncate">
      <span v-if="props.active" aria-hidden="true">#</span>
      <slot />
    </span>
  </span>
</template>
