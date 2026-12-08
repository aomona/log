<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from "vue";
import { slugifyInput } from "@/lib/articleDocument";
import { attachLightDismissFallback } from "@/lib/dialogFallback";

const props = defineProps<{
  articlesDir: string;
}>();

const emit = defineEmits<{
  create: [payload: { slug: string; title: string }];
}>();

const dialogRef = ref<HTMLDialogElement>();
const titleId = useId();
const slugInput = ref("");
const titleInput = ref("");
const errorText = ref("");

const normalizedSlug = computed(() => slugifyInput(slugInput.value));
let cleanupDialogDismiss: (() => void) | null = null;

onMounted(() => {
  cleanupDialogDismiss = attachLightDismissFallback(dialogRef.value);
});

onUnmounted(() => {
  cleanupDialogDismiss?.();
});

function open() {
  slugInput.value = "";
  titleInput.value = "";
  errorText.value = "";
  dialogRef.value?.showModal();
}

function close() {
  dialogRef.value?.close();
}

function onSubmit() {
  const slug = normalizedSlug.value;
  if (!slug) {
    errorText.value = "半角英数字とハイフンでスラッグを入力してください（例: morning-coffee）";
    return;
  }
  emit("create", {
    slug,
    title: titleInput.value.trim(),
  });
  close();
}

defineExpose({ open, close });
</script>

<template>
  <dialog
    ref="dialogRef"
    :aria-labelledby="titleId"
    closedby="any"
    class="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-black/45 bg-white p-6 text-zinc-950 [corner-shape:superellipse(2)] dark:border-white/42 dark:bg-zinc-950 dark:text-zinc-100"
  >
    <h1 :id="titleId" class="text-lg font-medium">新しい記事を作成</h1>
    <p class="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
      下書き保存時に自動で
      <code class="font-mono">article/&lt;slug&gt;</code>
      ブランチが作成されます。
    </p>

    <form class="mt-4 flex flex-col gap-3.5" @submit.prevent="onSubmit">
      <label class="flex flex-col gap-1 text-xs text-zinc-700 dark:text-zinc-300">
        <span>スラッグ（ファイル名・ブランチ名）</span>
        <input
          v-model="slugInput"
          type="text"
          autofocus
          required
          autocomplete="off"
          placeholder="morning-coffee-notes"
          class="min-h-10 rounded-lg border border-zinc-400 bg-transparent px-3 font-mono text-sm text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-100"
        />
        <span
          v-if="normalizedSlug"
          class="font-mono text-[0.7rem] text-zinc-500 dark:text-zinc-400"
        >
          branch: article/{{ normalizedSlug }} / file: {{ props.articlesDir }}/{{
            normalizedSlug
          }}.md
        </span>
      </label>

      <label class="flex flex-col gap-1 text-xs text-zinc-700 dark:text-zinc-300">
        <span>記事タイトル（後から変更可能）</span>
        <input
          v-model="titleInput"
          type="text"
          placeholder="朝のコーヒーとノート"
          class="min-h-10 rounded-lg border border-zinc-400 bg-transparent px-3 text-sm text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-100"
        />
      </label>

      <p v-if="errorText" role="alert" class="text-xs text-red-600 dark:text-red-400">
        {{ errorText }}
      </p>

      <div class="mt-2 flex justify-end gap-2">
        <button
          type="button"
          class="min-h-9 cursor-pointer rounded-full border border-zinc-400 px-4 text-sm text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
          @click="close"
        >
          キャンセル
        </button>
        <button
          type="submit"
          class="min-h-9 cursor-pointer rounded-full border border-zinc-900 bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          作成して書き始める
        </button>
      </div>
    </form>
  </dialog>
</template>
