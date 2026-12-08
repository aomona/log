<script setup lang="ts">
import { ExternalLink, GitPullRequest } from "@lucide/vue";
import { ref, useId } from "vue";
import type { PullRequestInfo } from "@/types/editor";

const props = defineProps<{
  slug: string;
  articlesDir: string;
  branch: string;
  defaultBranch: string;
  existingPr: PullRequestInfo | null;
  submitting: boolean;
  errorMessage: string | null;
}>();

const emit = defineEmits<{
  submit: [payload: { title: string; body: string; draft: boolean }];
}>();

const dialogRef = ref<HTMLDialogElement>();
const headingId = useId();
const prTitle = ref("");
const prBody = ref("");
const isDraftPr = ref(true);

function open(defaults: { title: string; description: string }) {
  prTitle.value = props.existingPr?.title || `article: ${defaults.title || props.slug}`;
  prBody.value =
    props.existingPr?.body ||
    [
      `## 概要`,
      defaults.description || `${defaults.title || props.slug} の記事ドラフトです。`,
      "",
      `- ファイル: \`${props.articlesDir}/${props.slug}.md\``,
      `- ブランチ: \`${props.branch}\``,
    ].join("\n");
  isDraftPr.value = props.existingPr ? props.existingPr.draft : true;
  dialogRef.value?.showModal();
}

function close() {
  dialogRef.value?.close();
}

function onSubmit() {
  if (!prTitle.value.trim()) return;
  emit("submit", {
    title: prTitle.value.trim(),
    body: prBody.value,
    draft: isDraftPr.value,
  });
}

defineExpose({ open, close });
</script>

<template>
  <dialog
    ref="dialogRef"
    :aria-labelledby="headingId"
    closedby="closerequest"
    class="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl border border-zinc-200 bg-white p-6 text-zinc-950 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
  >
    <div class="flex items-center justify-between gap-2">
      <h1 :id="headingId" class="inline-flex items-center gap-2 text-lg font-medium">
        <GitPullRequest class="size-5" aria-hidden="true" />
        <span>{{ existingPr ? `PR #${existingPr.number} を更新` : "Pull Request を作成" }}</span>
      </h1>
      <a
        v-if="existingPr"
        :href="existingPr.url"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-1 text-xs underline underline-offset-4 hover:opacity-75"
      >
        <span>GitHubで開く</span>
        <ExternalLink class="size-3" aria-hidden="true" />
      </a>
    </div>

    <p class="mt-1 font-mono text-xs text-zinc-500 dark:text-zinc-400">
      {{ branch }} → {{ defaultBranch }}
    </p>

    <form
      class="mt-4 flex flex-col gap-3.5"
      toolname="submit_article_pr_form"
      tooldescription="Create or update a GitHub Pull Request for the currently active article branch."
      @submit.prevent="onSubmit"
    >
      <label class="flex flex-col gap-1 text-xs text-zinc-700 dark:text-zinc-300">
        <span>PR タイトル</span>
        <input
          v-model="prTitle"
          name="title"
          type="text"
          autofocus
          required
          toolparamdescription="Pull Request title."
          class="min-h-10 rounded-lg border border-zinc-400 bg-transparent px-3 text-sm text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-100"
        />
      </label>

      <label class="flex flex-col gap-1 text-xs text-zinc-700 dark:text-zinc-300">
        <span>説明（Markdown可）</span>
        <textarea
          v-model="prBody"
          name="body"
          rows="6"
          toolparamdescription="Pull Request description written in Markdown."
          class="rounded-lg border border-zinc-400 bg-transparent p-3 font-mono text-xs leading-relaxed text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-600 dark:text-zinc-100"
        ></textarea>
      </label>

      <label
        v-if="!existingPr"
        class="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300"
      >
        <input
          v-model="isDraftPr"
          name="draft"
          type="checkbox"
          toolparamdescription="Create the Pull Request as a draft PR."
          class="size-4 accent-zinc-900 dark:accent-zinc-100"
        />
        <span>Draft Pull Request として作成する</span>
      </label>

      <p v-if="errorMessage" role="alert" class="text-xs text-red-600 dark:text-red-400">
        {{ errorMessage }}
      </p>

      <div class="mt-2 flex justify-end gap-2">
        <button
          type="button"
          class="min-h-8 cursor-pointer rounded-md border border-zinc-300 px-3.5 text-xs text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          @click="close"
        >
          閉じる
        </button>
        <button
          type="submit"
          :disabled="submitting"
          class="min-h-8 cursor-pointer rounded-md bg-zinc-900 px-3.5 text-xs font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          {{ submitting ? "送信中…" : existingPr ? "PRを更新" : "PRを作成" }}
        </button>
      </div>
    </form>
  </dialog>
</template>
