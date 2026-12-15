<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";

const props = defineProps<{
  articles: { href: string; title: string; date: string }[];
  active: number;
  progress: number;
}>();

const emit = defineEmits<{
  select: [index: number, instant?: boolean];
}>();

const timelineHelpId = useId();
const activeMonth = computed(() => props.articles[props.active]?.date.slice(0, 7));

const ticks = computed(() =>
  props.articles
    .map((article, index) => {
      const older = props.articles[index - 1]?.date;
      const year = article.date.slice(0, 4);
      const month = article.date.slice(0, 7);
      const monthNumber = Number(month.slice(5));
      const dayNumber = Number(article.date.slice(8));
      const monthLabel = `${monthNumber}月`;
      const dayLabel = `${monthLabel}${dayNumber}日`;
      const isYearStart = year !== older?.slice(0, 4);
      const isMonthStart = month !== older?.slice(0, 7);

      return {
        ...article,
        index,
        month,
        yearLabel: isYearStart ? `${year}年` : "",
        monthLabel: isMonthStart ? monthLabel : "",
        dayLabel,
        compactLabel: isYearStart ? year : isMonthStart ? monthLabel : "",
        compactActiveLabel: isYearStart
          ? `${year.slice(2)}/${monthNumber}/${dayNumber}`
          : `${monthNumber}/${dayNumber}`,
        fullDateLabel: `${year}年${dayLabel}`,
      };
    })
    .reverse(),
);

const rail = ref<HTMLElement>();
const listRef = ref<{ $el: HTMLOListElement }>();
const list = computed(() => listRef.value?.$el);
let drag: { id: number; start: number; y: number; row: number } | undefined;
let edgeFrame = 0;
let edgeTime = 0;

function onBeforeLeave(el: Element) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const item = el as HTMLElement;
  item.style.top = `${item.offsetTop}px`;
  item.style.left = "0";
  item.style.right = "0";
}

function onLeaveCancelled(el: Element) {
  const item = el as HTMLElement;
  item.style.top = "";
  item.style.left = "";
  item.style.right = "";
}

function markerStyle(index: number) {
  const distance = (index - props.progress) / 3.2;
  const strength = Math.max(0, 1 - distance * distance) ** 2;
  return {
    width: `${4 + strength * 12}px`,
    height: `${4 + strength * 2.5}px`,
    opacity: 0.55 + 0.45 * strength,
  };
}

function followProgress() {
  const viewport = rail.value;
  if (!viewport || !list.value || drag || !ticks.value.length) return;
  const { clientHeight, scrollHeight, scrollTop } = viewport;
  if (scrollHeight <= clientHeight) return;

  const rowHeight = list.value.clientHeight / ticks.value.length;
  const markerY = (ticks.value.length - 0.5 - props.progress) * rowHeight;
  const inset = Math.min(3 * rowHeight, clientHeight / 4);
  const start = markerY - inset;
  const end = markerY - clientHeight + inset;
  if (scrollTop > start) viewport.scrollTop = start;
  else if (scrollTop < end) viewport.scrollTop = end;
}

function seekAtPointer() {
  if (!drag || !rail.value || !list.value) return;
  const viewport = rail.value.getBoundingClientRect();
  const bounds = list.value.getBoundingClientRect();
  const y = Math.max(viewport.top, Math.min(viewport.bottom - 1, drag.y));
  const distance = (y - bounds.top) / bounds.height;
  const row = Math.max(
    0,
    Math.min(ticks.value.length - 1, Math.floor(distance * ticks.value.length)),
  );
  if (row === drag.row) return;
  drag.row = row;
  emit("select", ticks.value[row].index, true);
}

function scrollAtEdge(time: number) {
  edgeFrame = 0;
  const viewport = rail.value;
  if (!drag || !viewport) return;

  const bounds = viewport.getBoundingClientRect();
  const edge = Math.min(32, bounds.height / 4);
  const above = Math.max(0, bounds.top + edge - drag.y);
  const below = Math.max(0, drag.y - (bounds.bottom - edge));
  const direction = Math.sign(below - above);
  const limit = viewport.scrollHeight - viewport.clientHeight;
  if (!direction || (direction < 0 ? viewport.scrollTop <= 0 : viewport.scrollTop >= limit)) {
    return;
  }

  const strength = Math.min(1, Math.max(above, below) / edge);
  const elapsed = Math.min(32, time - edgeTime);
  edgeTime = time;
  viewport.scrollTop += direction * (0.08 + strength * 0.28) * elapsed;
  seekAtPointer();
  edgeFrame = requestAnimationFrame(scrollAtEdge);
}

function onPointerDown(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return;
  drag = { id: event.pointerId, start: event.clientY, y: event.clientY, row: -1 };
}

function onPointerMove(event: PointerEvent) {
  if (!list.value || drag?.id !== event.pointerId || !event.buttons) return;
  if (drag.row === -1) {
    if (Math.abs(event.clientY - drag.start) < 4) return;
    list.value.setPointerCapture(event.pointerId);
  }

  drag.y = event.clientY;
  seekAtPointer();
  if (!edgeFrame) {
    edgeTime = performance.now();
    edgeFrame = requestAnimationFrame(scrollAtEdge);
  }
}

function onPointerEnd(event: PointerEvent) {
  if (drag?.id !== event.pointerId) return;
  if (event.type === "lostpointercapture" && event.target !== list.value) return;
  drag = undefined;
  cancelAnimationFrame(edgeFrame);
  edgeFrame = 0;
}

function onPointerLeave(event: PointerEvent) {
  if (drag?.row === -1) onPointerEnd(event);
}

function onKey(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey
  )
    return;
  const index = Number((event.target as HTMLElement).dataset.index);
  if (!Number.isInteger(index)) return;
  const last = ticks.value.length - 1;
  const row = last - index;
  const next = {
    ArrowUp: Math.max(0, row - 1),
    ArrowDown: Math.min(last, row + 1),
    Home: 0,
    End: last,
  }[event.key];
  if (next === undefined || next === row) return;
  event.preventDefault();
  list.value
    ?.querySelector<HTMLButtonElement>(`button[data-index="${ticks.value[next].index}"]`)
    ?.focus();
  emit("select", ticks.value[next].index, true);
}

onMounted(followProgress);
onUnmounted(() => cancelAnimationFrame(edgeFrame));
watch([() => props.progress, () => props.articles.length], followProgress, { flush: "post" });
</script>

<template>
  <nav
    aria-label="記事の時系列"
    class="flex min-h-0 shrink-0 flex-col justify-center lg:absolute lg:inset-y-0 lg:right-0 xl:right-8"
  >
    <p :id="timelineHelpId" class="sr-only">
      上下の矢印キーで記事を選びます。Homeで最新、Endで最古の記事へ移動できます。
    </p>
    <div
      ref="rail"
      class="max-h-[min(100%,55dvh,26rem)] w-full overflow-x-hidden overflow-y-auto overscroll-y-contain [touch-action:pan-x_pinch-zoom] [scrollbar-width:none]"
    >
      <TransitionGroup
        ref="listRef"
        tag="ol"
        name="timeline-tick"
        class="relative select-none"
        @before-leave="onBeforeLeave"
        @leave-cancelled="onLeaveCancelled"
        @keydown="onKey"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointerleave="onPointerLeave"
        @pointercancel="onPointerEnd"
        @lostpointercapture="onPointerEnd"
      >
        <li v-for="tick in ticks" :key="tick.href">
          <button
            type="button"
            :data-index="tick.index"
            :tabindex="tick.index === props.active ? undefined : -1"
            :aria-current="tick.index === props.active ? 'true' : undefined"
            :aria-describedby="tick.index === props.active ? timelineHelpId : undefined"
            :aria-label="`${tick.fullDateLabel} ${tick.title}`"
            class="flex min-h-6 w-full cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left text-[0.6875rem] leading-none whitespace-nowrap tabular-nums text-zinc-600 hover:text-zinc-950 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-700 [@media(pointer:coarse)]:min-h-10 forced-colors:focus-visible:outline-[Highlight] dark:focus-visible:outline-sky-300 aria-current:font-semibold aria-current:text-zinc-950 sm:gap-2 sm:text-xs dark:text-zinc-300 dark:hover:text-white dark:aria-current:text-white"
            @click="emit('select', tick.index)"
          >
            <span aria-hidden="true" class="relative w-4 shrink-0">
              <span
                class="absolute top-1/2 right-0 -translate-y-1/2 rounded-full bg-zinc-950 forced-colors:border forced-colors:border-[CanvasText] forced-colors:bg-[CanvasText] dark:bg-white"
                :class="{
                  'forced-colors:border-[Highlight] forced-colors:bg-[Highlight]':
                    tick.index === props.active,
                }"
                :style="markerStyle(tick.index)"
              ></span>
            </span>
            <span
              v-if="tick.yearLabel || tick.monthLabel || tick.index === props.active"
              aria-hidden="true"
              :class="{
                'font-semibold text-zinc-900 dark:text-zinc-100':
                  tick.yearLabel || tick.month === activeMonth,
              }"
            >
              <span class="sm:hidden">
                {{ tick.index === props.active ? tick.compactActiveLabel : tick.compactLabel }}
              </span>
              <span class="hidden sm:inline">
                {{
                  tick.yearLabel + (tick.index === props.active ? tick.dayLabel : tick.monthLabel)
                }}
              </span>
            </span>
          </button>
        </li>
      </TransitionGroup>
    </div>
    <div
      aria-hidden="true"
      class="pointer-events-none invisible flex h-0 items-center gap-1 overflow-hidden px-1 text-[0.6875rem] leading-none font-semibold whitespace-nowrap tabular-nums select-none after:content-['88/88/88'] sm:gap-2 sm:text-xs sm:after:content-['8888年88月88日']"
    >
      <span class="w-4 shrink-0"></span>
    </div>
  </nav>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .timeline-tick-move {
    transition: transform 360ms cubic-bezier(0.22, 1, 0.36, 1) 45ms;
  }

  .timeline-tick-enter-active {
    transition:
      opacity 280ms ease-out 70ms,
      translate 320ms cubic-bezier(0.22, 1, 0.36, 1) 70ms;
  }

  .timeline-tick-leave-active {
    position: absolute;
    pointer-events: none;
    transition:
      opacity 220ms cubic-bezier(0.32, 0, 0.2, 1),
      translate 240ms cubic-bezier(0.32, 0, 0.2, 1);
  }

  .timeline-tick-enter-from {
    opacity: 0;
    translate: -0.5rem 0;
  }

  .timeline-tick-leave-to {
    opacity: 0;
    translate: 1rem 0;
  }
}
</style>
