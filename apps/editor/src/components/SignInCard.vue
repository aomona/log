<script setup lang="ts">
import { AlertCircle, Lock, Sparkles } from "@lucide/vue";
import { computed } from "vue";
import type { EditorConfigStatus } from "@/types/editor";

const props = defineProps<{
  config: EditorConfigStatus;
  authError: string | null;
}>();

const errorMessage = computed(() => {
  switch (props.authError) {
    case "forbidden":
      return `許可されたGitHubアカウント（@${props.config.allowedUser}）のみサインインできます。`;
    case "denied":
      return "GitHubでの認証がキャンセルされました。";
    case "state":
      return "認証の有効期限が切れました。もう一度サインインしてください。";
    case "exchange":
      return "GitHubトークンの取得に失敗しました。OAuth設定を確認してください。";
    case "config":
      return "サーバーのGitHub OAuth設定またはセッションシークレットが未設定です。";
    default:
      return props.authError ? "サインインに失敗しました。" : null;
  }
});

const readyToSignIn = computed(
  () => props.config.oauthConfigured && props.config.sessionSecretConfigured,
);
</script>

<template>
  <section class="mx-auto my-8 w-full max-w-xl">
    <div
      class="flex flex-col gap-6 rounded-xl border border-black/45 bg-white p-6 [corner-shape:superellipse(2)] sm:p-8 dark:border-white/42 dark:bg-zinc-950"
    >
      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <Lock class="size-3.5" aria-hidden="true" />
          <span class="tabular-nums">{{ config.repoFullName }}</span>
        </div>
        <h1 class="text-2xl font-medium text-balance">記事エディターにサインイン</h1>
        <p class="text-sm leading-relaxed text-pretty text-zinc-600 dark:text-zinc-300">
          GitHubアカウントで認証すると、記事ごとのブランチ作成・AIコミットメッセージ付きの下書き保存・Pull
          Request作成ができます。
        </p>
      </div>

      <div
        v-if="errorMessage"
        role="alert"
        class="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-50/70 p-3.5 text-sm text-red-800 dark:border-red-400/35 dark:bg-red-950/40 dark:text-red-200"
      >
        <AlertCircle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{{ errorMessage }}</span>
      </div>

      <div class="flex flex-col gap-3">
        <a
          v-if="readyToSignIn"
          href="/api/auth/login"
          class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-zinc-900 bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          <svg class="size-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.04c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.66-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.25 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.49 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.22.7.83.58A12 12 0 0 0 12 .5Z"
            />
          </svg>
          <span>GitHubでサインイン（@{{ config.allowedUser }}）</span>
        </a>

        <div
          v-else
          class="flex flex-col gap-2.5 rounded-lg border border-zinc-300 bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
        >
          <p class="font-medium text-zinc-900 dark:text-zinc-100">
            初回セットアップが必要です（editor/.env または void secret put）
          </p>
          <ul class="list-disc space-y-1 pl-4 font-mono text-[0.75rem]">
            <li :class="config.oauthConfigured ? 'line-through opacity-60' : ''">
              GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET
            </li>
            <li :class="config.sessionSecretConfigured ? 'line-through opacity-60' : ''">
              EDITOR_SESSION_SECRET
            </li>
            <li :class="config.llmConfigured ? 'line-through opacity-60' : ''">
              LLM_PROVIDER / LLM_API_KEY / LLM_MODEL（任意・AIコミットメッセージ用）
            </li>
          </ul>
          <p class="text-zinc-600 dark:text-zinc-400">
            Callback URL:
            <code class="rounded bg-zinc-200/70 px-1 py-0.5 dark:bg-zinc-800">
              {{ config.editorOrigin }}/api/auth/callback
            </code>
          </p>
        </div>
      </div>

      <dl
        class="grid grid-cols-1 gap-3 border-t border-zinc-200 pt-4 text-xs text-zinc-600 sm:grid-cols-2 dark:border-zinc-800 dark:text-zinc-400"
      >
        <div class="flex flex-col gap-0.5">
          <dt class="font-medium text-zinc-800 dark:text-zinc-200">許可ユーザー</dt>
          <dd class="tabular-nums">@{{ config.allowedUser }}</dd>
        </div>
        <div class="flex flex-col gap-0.5">
          <dt class="inline-flex items-center gap-1 font-medium text-zinc-800 dark:text-zinc-200">
            <Sparkles class="size-3" aria-hidden="true" />
            <span>コミット生成LLM</span>
          </dt>
          <dd class="truncate tabular-nums">
            {{
              config.llmConfigured
                ? `${config.llmProvider} / ${config.llmModel}`
                : "未設定（ルールベースにフォールバック）"
            }}
          </dd>
        </div>
      </dl>
    </div>
  </section>
</template>
