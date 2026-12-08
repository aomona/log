<script setup lang="ts">
import { AlignLeft, Calendar, MapPin, Plus, Tag, X } from "@lucide/vue";
import { computed, ref } from "vue";
import type { ArticleFrontmatterData } from "@/types/editor";

const props = defineProps<{
  frontmatter: ArticleFrontmatterData;
}>();

const emit = defineEmits<{
  "update:frontmatter": [value: ArticleFrontmatterData];
}>();

const tagDraft = ref("");
const tagInputRef = ref<HTMLInputElement>();

const activeTags = computed(() =>
  props.frontmatter.tags.filter((tag): tag is string => Boolean(tag && tag.trim())),
);

const canAddTag = computed(() => activeTags.value.length < 2);

function updateField<K extends keyof ArticleFrontmatterData>(
  key: K,
  value: ArticleFrontmatterData[K],
) {
  emit("update:frontmatter", {
    ...props.frontmatter,
    [key]: value,
  });
}

function addTag() {
  const clean = tagDraft.value.trim();
  if (!clean || !canAddTag.value) {
    tagDraft.value = "";
    return;
  }
  const existing = activeTags.value;
  if (existing.includes(clean)) {
    tagDraft.value = "";
    return;
  }
  const next: [string?, string?] = [existing[0] ?? clean, existing[0] ? clean : undefined];
  updateField("tags", next);
  tagDraft.value = "";
}

function removeTag(index: number) {
  const nextList = activeTags.value.filter((_, idx) => idx !== index);
  const next: [string?, string?] = [nextList[0], nextList[1]];
  updateField("tags", next);
}

function onTagKeyDown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    addTag();
  } else if (event.key === "Backspace" && !tagDraft.value && activeTags.value.length > 0) {
    removeTag(activeTags.value.length - 1);
  }
}
</script>

<template>
  <section aria-label="ページプロパティ" class="notion-properties">
    <div class="notion-prop-row">
      <label for="prop-date" class="notion-prop-label">
        <Calendar class="size-3.5 shrink-0 opacity-65" aria-hidden="true" />
        <span>日付</span>
      </label>
      <div class="notion-prop-value">
        <input
          id="prop-date"
          type="date"
          :value="frontmatter.date"
          class="notion-prop-input w-auto tabular-nums"
          @input="updateField('date', ($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>

    <div class="notion-prop-row">
      <label for="prop-location" class="notion-prop-label">
        <MapPin class="size-3.5 shrink-0 opacity-65" aria-hidden="true" />
        <span>場所</span>
      </label>
      <div class="notion-prop-value">
        <input
          id="prop-location"
          type="text"
          :value="frontmatter.location"
          placeholder="空"
          class="notion-prop-input"
          @input="updateField('location', ($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>

    <div class="notion-prop-row">
      <label for="prop-tag-input" class="notion-prop-label">
        <Tag class="size-3.5 shrink-0 opacity-65" aria-hidden="true" />
        <span>タグ</span>
      </label>
      <div class="notion-prop-value flex flex-wrap items-center gap-1.5 px-2 py-1">
        <span
          v-for="(tag, idx) in activeTags"
          :key="`${tag}-${idx}`"
          class="inline-flex items-center gap-1 rounded-md bg-zinc-200/75 px-2 py-0.5 text-xs text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
        >
          <span>{{ tag }}</span>
          <button
            type="button"
            :aria-label="`タグ ${tag} を削除`"
            class="inline-flex size-3.5 cursor-pointer items-center justify-center rounded-sm text-zinc-500 hover:bg-zinc-300/70 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
            @click="removeTag(idx)"
          >
            <X class="size-2.5" aria-hidden="true" />
          </button>
        </span>

        <div v-if="canAddTag" class="inline-flex min-w-20 flex-1 items-center gap-1">
          <Plus
            v-if="activeTags.length > 0"
            class="size-3 shrink-0 text-zinc-400"
            aria-hidden="true"
          />
          <input
            id="prop-tag-input"
            ref="tagInputRef"
            v-model="tagDraft"
            type="text"
            :placeholder="activeTags.length === 0 ? 'タグを追加（最大2つ）' : 'もう1つ追加…'"
            class="w-full min-w-24 bg-transparent text-[0.8125rem] text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-600"
            @keydown="onTagKeyDown"
            @blur="addTag"
          />
        </div>
      </div>
    </div>

    <div class="notion-prop-row">
      <label for="prop-description" class="notion-prop-label">
        <AlignLeft class="size-3.5 shrink-0 opacity-65" aria-hidden="true" />
        <span>概要</span>
      </label>
      <div class="notion-prop-value">
        <input
          id="prop-description"
          type="text"
          :value="frontmatter.description"
          placeholder="記事の短い説明を追加（OGP・一覧用）"
          class="notion-prop-input"
          @input="updateField('description', ($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.notion-properties {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  font-size: 0.8125rem;
}

.notion-prop-row {
  display: grid;
  grid-template-columns: 7.25rem minmax(0, 1fr);
  align-items: center;
  gap: 0.25rem;
  min-block-size: 2rem;
}

@media (max-width: 480px) {
  .notion-prop-row {
    grid-template-columns: 5.5rem minmax(0, 1fr);
  }
}

.notion-prop-label {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3125rem 0.5rem;
  border-radius: 0.375rem;
  color: rgb(113 113 122);
  user-select: none;
  cursor: pointer;
}

@media (prefers-color-scheme: dark) {
  .notion-prop-label {
    color: rgb(161 161 170);
  }
}

.notion-prop-value {
  min-width: 0;
  border-radius: 0.375rem;
  transition: background-color 120ms ease;
}

.notion-prop-value:hover,
.notion-prop-value:focus-within {
  background-color: rgb(244 244 245 / 0.85);
}

@media (prefers-color-scheme: dark) {
  .notion-prop-value:hover,
  .notion-prop-value:focus-within {
    background-color: rgb(39 39 42 / 0.65);
  }
}

.notion-prop-input {
  width: 100%;
  min-block-size: 1.875rem;
  padding: 0.25rem 0.5rem;
  border: 0;
  border-radius: 0.375rem;
  background: transparent;
  font-size: 0.8125rem;
  color: inherit;
}

.notion-prop-input::placeholder {
  color: rgb(161 161 170);
}

@media (prefers-color-scheme: dark) {
  .notion-prop-input::placeholder {
    color: rgb(82 82 91);
  }
}

.notion-prop-input:focus {
  outline: none;
}

.notion-prop-input:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
</style>
