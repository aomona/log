<script setup lang="ts">
import {
  Check,
  Code2,
  ExternalLink,
  Eye,
  FilePlus2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  History,
  RotateCcw,
  Save,
  Sparkles,
} from "@lucide/vue";
import { calculateMinutesToRead } from "@log/shared/lib/calculateMinutesToRead";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import ArticleSidebar from "@/components/ArticleSidebar.vue";
import NewArticleDialog from "@/components/NewArticleDialog.vue";
import PrDialog from "@/components/PrDialog.vue";
import RichMarkdownEditor from "@/components/RichMarkdownEditor.vue";
import {
  createDefaultFrontmatter,
  parseArticleMarkdown,
  serializeArticleMarkdown,
} from "@/lib/articleDocument";
import {
  fetchArticleDetail,
  fetchArticlesList,
  generateDraftCommitMessage,
  saveArticleDraft,
  submitArticlePullRequest,
} from "@/lib/editorApi";
import {
  clearLocalDraft,
  listLocalDrafts,
  loadLocalDraft,
  saveLocalDraft,
  type LocalDraftRecord,
} from "@/lib/localDraftStore";
import type {
  ArticleFrontmatterData,
  ArticleSummary,
  CommitMessageResult,
  CommitSummary,
  EditorConfigStatus,
  PullRequestInfo,
} from "@/types/editor";

const props = defineProps<{
  config: EditorConfigStatus;
}>();

const articles = ref<ArticleSummary[]>([]);
const localDrafts = ref<LocalDraftRecord[]>([]);
const loadingList = ref(false);
const loadingArticle = ref(false);
const savingDraft = ref(false);
const generatingMessage = ref(false);
const submittingPr = ref(false);

const activeSlug = ref<string | null>(null);
const activeBranch = ref<string | null>(null);
const hasDraftBranch = ref(false);
const publishedOnDefault = ref(false);
const commits = ref<CommitSummary[]>([]);
const activePr = ref<PullRequestInfo | null>(null);
const remoteMarkdown = ref<string | null>(null);

const frontmatter = ref<ArticleFrontmatterData>(createDefaultFrontmatter());
const bodyMarkdown = ref("");
const editorMode = ref<"visual" | "markdown">("visual");

const CUSTOM_MODEL_OPTION = "__custom__";
const MODEL_STORAGE_KEY = "log-editor:llm-model";

const customCommitMessage = ref("");
const showCommitOptions = ref(false);
const selectedModelOption = ref(props.config.llmModel);
const customModelInput = ref("");
const lastCommitResult = ref<{
  commitMessage: CommitMessageResult;
  commitUrl: string;
  commitSha: string;
  createdBranch: boolean;
} | null>(null);
const statusBanner = ref<{ kind: "info" | "success" | "error"; text: string } | null>(null);
const prError = ref<string | null>(null);
const lastLocalSavedAt = ref<string | null>(null);

const newArticleDialogRef = ref<InstanceType<typeof NewArticleDialog>>();
const prDialogRef = ref<InstanceType<typeof PrDialog>>();

let localSaveTimer = 0;

const serializedMarkdown = computed(() =>
  serializeArticleMarkdown(frontmatter.value, bodyMarkdown.value),
);

const minutesToRead = computed(() => calculateMinutesToRead(serializedMarkdown.value));

const isDirtyComparedToRemote = computed(() => {
  if (!activeSlug.value) return false;
  if (remoteMarkdown.value === null) return true;
  return serializedMarkdown.value.trim() !== remoteMarkdown.value.trim();
});

const activeBranchDisplay = computed(() =>
  activeSlug.value ? `article/${activeSlug.value}` : props.config.defaultBranch,
);

const availableModels = computed(() =>
  props.config.llmAvailableModels.length
    ? props.config.llmAvailableModels
    : [props.config.llmModel],
);

const selectedLlmModel = computed(() => {
  if (selectedModelOption.value === CUSTOM_MODEL_OPTION) {
    return customModelInput.value.trim() || props.config.llmModel;
  }
  return selectedModelOption.value || props.config.llmModel;
});

watch([selectedModelOption, customModelInput], () => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MODEL_STORAGE_KEY, selectedLlmModel.value);
  } catch {
    // Ignore storage errors cleanly
  }
});

const tag0 = computed({
  get: () => frontmatter.value.tags[0] ?? "",
  set: (value: string) => {
    frontmatter.value = {
      ...frontmatter.value,
      tags: [value || undefined, frontmatter.value.tags[1]],
    };
  },
});

const tag1 = computed({
  get: () => frontmatter.value.tags[1] ?? "",
  set: (value: string) => {
    frontmatter.value = {
      ...frontmatter.value,
      tags: [frontmatter.value.tags[0], value || undefined],
    };
  },
});

function refreshLocalDrafts() {
  localDrafts.value = listLocalDrafts();
}

function scheduleLocalSave() {
  if (!activeSlug.value) return;
  window.clearTimeout(localSaveTimer);
  const slug = activeSlug.value;
  localSaveTimer = window.setTimeout(() => {
    const updatedAt = new Date().toISOString();
    saveLocalDraft({
      slug,
      markdown: serializedMarkdown.value,
      updatedAt,
      remoteMarkdown: remoteMarkdown.value,
    });
    lastLocalSavedAt.value = updatedAt;
    refreshLocalDrafts();
  }, 250);
}

watch([frontmatter, bodyMarkdown], scheduleLocalSave, { deep: true });

async function loadArticlesList() {
  loadingList.value = true;
  try {
    articles.value = await fetchArticlesList();
    refreshLocalDrafts();
  } catch (error) {
    statusBanner.value = {
      kind: "error",
      text: error instanceof Error ? error.message : "記事一覧の取得に失敗しました。",
    };
  } finally {
    loadingList.value = false;
  }
}

function applyMarkdownToEditor(rawMarkdown: string) {
  const parsed = parseArticleMarkdown(rawMarkdown);
  frontmatter.value = parsed.frontmatter;
  bodyMarkdown.value = parsed.body;
}

async function selectArticle(slug: string) {
  window.clearTimeout(localSaveTimer);
  activeSlug.value = slug;
  activeBranch.value = `article/${slug}`;
  customCommitMessage.value = "";
  lastCommitResult.value = null;
  statusBanner.value = null;
  prError.value = null;

  const localDraft = loadLocalDraft(slug);
  const isRemoteKnown = articles.value.some((item) => item.slug === slug);

  if (!isRemoteKnown && localDraft) {
    hasDraftBranch.value = false;
    publishedOnDefault.value = false;
    remoteMarkdown.value = null;
    commits.value = [];
    activePr.value = null;
    applyMarkdownToEditor(localDraft.markdown);
    lastLocalSavedAt.value = localDraft.updatedAt;
    return;
  }

  loadingArticle.value = true;
  try {
    const detail = await fetchArticleDetail(slug);
    hasDraftBranch.value = detail.hasDraftBranch;
    publishedOnDefault.value = detail.publishedOnDefault;
    activeBranch.value = detail.branch;
    commits.value = detail.commits;
    activePr.value = detail.pr;
    remoteMarkdown.value = detail.markdown;

    if (localDraft && localDraft.markdown.trim() !== detail.markdown.trim()) {
      applyMarkdownToEditor(localDraft.markdown);
      lastLocalSavedAt.value = localDraft.updatedAt;
      statusBanner.value = {
        kind: "info",
        text: "ブラウザに自動保存されていた未コミットの下書きを復元しました。",
      };
    } else {
      applyMarkdownToEditor(detail.markdown);
      lastLocalSavedAt.value = null;
    }
  } catch (error) {
    if (localDraft) {
      hasDraftBranch.value = false;
      publishedOnDefault.value = false;
      remoteMarkdown.value = null;
      commits.value = [];
      activePr.value = null;
      applyMarkdownToEditor(localDraft.markdown);
      lastLocalSavedAt.value = localDraft.updatedAt;
    } else {
      statusBanner.value = {
        kind: "error",
        text: error instanceof Error ? error.message : "記事の読み込みに失敗しました。",
      };
    }
  } finally {
    loadingArticle.value = false;
  }
}

function handleCreateNew(payload: { slug: string; title: string }) {
  window.clearTimeout(localSaveTimer);
  const existingRemote = articles.value.find((item) => item.slug === payload.slug);
  if (existingRemote) {
    void selectArticle(existingRemote.slug);
    return;
  }

  activeSlug.value = payload.slug;
  activeBranch.value = `article/${payload.slug}`;
  hasDraftBranch.value = false;
  publishedOnDefault.value = false;
  commits.value = [];
  activePr.value = null;
  remoteMarkdown.value = null;
  customCommitMessage.value = "";
  lastCommitResult.value = null;
  statusBanner.value = null;

  frontmatter.value = createDefaultFrontmatter(payload.title);
  bodyMarkdown.value = "";

  const now = new Date().toISOString();
  saveLocalDraft({
    slug: payload.slug,
    markdown: serializedMarkdown.value,
    updatedAt: now,
    remoteMarkdown: null,
  });
  lastLocalSavedAt.value = now;
  refreshLocalDrafts();
}

function revertToRemote() {
  if (!activeSlug.value || remoteMarkdown.value === null) return;
  applyMarkdownToEditor(remoteMarkdown.value);
  clearLocalDraft(activeSlug.value);
  lastLocalSavedAt.value = null;
  refreshLocalDrafts();
  statusBanner.value = {
    kind: "info",
    text: "ローカルの変更を取り消し、GitHubの最新内容に戻しました。",
  };
}

async function previewAiCommitMessage() {
  if (!activeSlug.value) return;
  generatingMessage.value = true;
  statusBanner.value = null;
  try {
    const result = await generateDraftCommitMessage(activeSlug.value, {
      markdown: serializedMarkdown.value,
      title: frontmatter.value.title,
      model: selectedLlmModel.value,
    });
    customCommitMessage.value = result.message;
    showCommitOptions.value = true;
    statusBanner.value = {
      kind: "info",
      text:
        result.source === "llm"
          ? `LLM (${result.provider} / ${result.model}) でコミットメッセージを生成しました。`
          : "LLM未設定または一時エラーのため、ルールベースでメッセージを生成しました。",
    };
  } catch (error) {
    statusBanner.value = {
      kind: "error",
      text: error instanceof Error ? error.message : "コミットメッセージの生成に失敗しました。",
    };
  } finally {
    generatingMessage.value = false;
  }
}

async function handleSaveDraftToGitHub() {
  if (!activeSlug.value || savingDraft.value) return;
  savingDraft.value = true;
  statusBanner.value = null;
  const slug = activeSlug.value;
  const markdownToCommit = serializedMarkdown.value;

  try {
    const saved = await saveArticleDraft(slug, {
      markdown: markdownToCommit,
      title: frontmatter.value.title,
      customCommitMessage: customCommitMessage.value.trim() || undefined,
      model: selectedLlmModel.value,
    });

    hasDraftBranch.value = true;
    activeBranch.value = saved.branch;
    remoteMarkdown.value = markdownToCommit;
    commits.value = saved.commits;
    activePr.value = saved.pr;
    customCommitMessage.value = "";
    lastCommitResult.value = {
      commitMessage: saved.commitMessage,
      commitUrl: saved.commitUrl,
      commitSha: saved.commitSha,
      createdBranch: saved.createdBranch,
    };

    clearLocalDraft(slug);
    lastLocalSavedAt.value = null;
    refreshLocalDrafts();
    await loadArticlesList();

    statusBanner.value = {
      kind: "success",
      text: saved.createdBranch
        ? `ブランチ ${saved.branch} を作成し、下書きをコミットしました。`
        : `ブランチ ${saved.branch} に下書きをコミットしました。`,
    };
  } catch (error) {
    statusBanner.value = {
      kind: "error",
      text: error instanceof Error ? error.message : "GitHubへの下書き保存に失敗しました。",
    };
  } finally {
    savingDraft.value = false;
  }
}

function openPrModal() {
  if (!activeSlug.value) return;
  prError.value = null;
  prDialogRef.value?.open({
    title: frontmatter.value.title,
    description: frontmatter.value.description,
  });
}

async function handleSubmitPr(payload: { title: string; body: string; draft: boolean }) {
  if (!activeSlug.value) return;
  submittingPr.value = true;
  prError.value = null;
  try {
    const result = await submitArticlePullRequest(activeSlug.value, payload);
    activePr.value = result.pr;
    prDialogRef.value?.close();
    await loadArticlesList();
    statusBanner.value = {
      kind: "success",
      text: result.created
        ? `Pull Request #${result.pr.number} を作成しました。`
        : `Pull Request #${result.pr.number} を更新しました。`,
    };
  } catch (error) {
    prError.value = error instanceof Error ? error.message : "PRの送信に失敗しました。";
  } finally {
    submittingPr.value = false;
  }
}

function onGlobalKeyDown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    if (!activeSlug.value) return;
    event.preventDefault();
    void handleSaveDraftToGitHub();
  }
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("ja-JP", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

onMounted(async () => {
  window.addEventListener("keydown", onGlobalKeyDown);
  try {
    const savedModel = window.localStorage.getItem(MODEL_STORAGE_KEY)?.trim();
    if (savedModel) {
      if (availableModels.value.includes(savedModel)) {
        selectedModelOption.value = savedModel;
      } else {
        selectedModelOption.value = CUSTOM_MODEL_OPTION;
        customModelInput.value = savedModel;
      }
    }
  } catch {
    // Ignore storage errors cleanly
  }
  refreshLocalDrafts();
  await loadArticlesList();
  const firstDraft = localDrafts.value[0]?.slug || articles.value[0]?.slug;
  if (firstDraft) {
    await selectArticle(firstDraft);
  }
});

onUnmounted(() => {
  window.clearTimeout(localSaveTimer);
  window.removeEventListener("keydown", onGlobalKeyDown);
});
</script>

<template>
  <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
    <ArticleSidebar
      :articles="articles"
      :local-drafts="localDrafts"
      :active-slug="activeSlug"
      :loading="loadingList"
      @select="selectArticle"
      @create-new="newArticleDialogRef?.open()"
      @refresh="loadArticlesList"
    />

    <main class="flex min-w-0 flex-col gap-4">
      <div
        v-if="!activeSlug"
        class="flex min-h-96 flex-col items-center justify-center gap-4 rounded-xl border border-black/45 bg-white p-8 text-center [corner-shape:superellipse(2)] dark:border-white/42 dark:bg-zinc-950"
      >
        <p class="text-sm text-zinc-600 dark:text-zinc-300">
          左の一覧から記事を選ぶか、新しい記事を作成して執筆を始めましょう。
        </p>
        <button
          type="button"
          class="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-zinc-900 bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          @click="newArticleDialogRef?.open()"
        >
          <FilePlus2 class="size-4" aria-hidden="true" />
          <span>新しい記事を作成</span>
        </button>
      </div>

      <template v-else>
        <!-- Top Action & Git Status Bar -->
        <section
          aria-label="ブランチと保存操作"
          class="flex flex-col gap-3 rounded-xl border border-black/45 bg-white p-4 [corner-shape:superellipse(2)] dark:border-white/42 dark:bg-zinc-950"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span
                class="inline-flex items-center gap-1.5 rounded-full border border-zinc-400 px-2.5 py-1 font-mono text-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
              >
                <GitBranch class="size-3.5" aria-hidden="true" />
                <span>{{ activeBranchDisplay }}</span>
                <span v-if="!hasDraftBranch" class="text-[0.65rem] text-zinc-500">
                  （保存時に作成）
                </span>
              </span>

              <span
                v-if="isDirtyComparedToRemote"
                class="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                <span class="size-2 rounded-full bg-emerald-500" aria-hidden="true"></span>
                <span>
                  ローカル保存済み{{
                    lastLocalSavedAt ? ` (${formatShortTime(lastLocalSavedAt)})` : ""
                  }}
                </span>
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400"
              >
                <Check class="size-3.5" aria-hidden="true" />
                <span>GitHub同期済み</span>
              </span>

              <span lang="en" class="text-zinc-500 tabular-nums dark:text-zinc-400">
                {{ minutesToRead }} min to read
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="編集モード"
                class="inline-flex rounded-full border border-zinc-400 p-0.5 text-xs dark:border-zinc-700"
              >
                <button
                  type="button"
                  :aria-pressed="editorMode === 'visual' ? 'true' : 'false'"
                  :class="[
                    'inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                    editorMode === 'visual'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100',
                  ]"
                  @click="editorMode = 'visual'"
                >
                  <Eye class="size-3.5" aria-hidden="true" />
                  <span>ビジュアル</span>
                </button>
                <button
                  type="button"
                  :aria-pressed="editorMode === 'markdown' ? 'true' : 'false'"
                  :class="[
                    'inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                    editorMode === 'markdown'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100',
                  ]"
                  @click="editorMode = 'markdown'"
                >
                  <Code2 class="size-3.5" aria-hidden="true" />
                  <span>Markdown</span>
                </button>
              </div>

              <button
                v-if="isDirtyComparedToRemote && remoteMarkdown !== null"
                type="button"
                title="ローカル変更を取り消してGitHubの内容に戻す"
                class="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-zinc-400 px-3 py-1 text-xs text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                @click="revertToRemote"
              >
                <RotateCcw class="size-3.5" aria-hidden="true" />
                <span>戻す</span>
              </button>

              <button
                type="button"
                :disabled="savingDraft || loadingArticle"
                class="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-zinc-900 bg-zinc-900 px-4 py-1 text-xs font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                @click="handleSaveDraftToGitHub"
              >
                <Save class="size-3.5" aria-hidden="true" />
                <span>{{ savingDraft ? "AIメッセージ生成 & コミット中…" : "下書き保存" }}</span>
              </button>

              <button
                type="button"
                :disabled="!hasDraftBranch || savingDraft"
                :title="
                  hasDraftBranch
                    ? 'このブランチからPull Requestを作成・更新'
                    : '先に「下書き保存」でブランチを作成してください'
                "
                class="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-zinc-500 px-3.5 py-1 text-xs text-zinc-900 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40 [@media(pointer:coarse)]:min-h-11 dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-800"
                @click="openPrModal"
              >
                <GitPullRequest class="size-3.5" aria-hidden="true" />
                <span>{{ activePr ? `PR #${activePr.number}` : "PRを作成" }}</span>
              </button>
            </div>
          </div>

          <!-- AI Commit Message Model Selector & Preview / Override -->
          <div
            class="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2.5 text-xs dark:border-zinc-800"
          >
            <div class="flex flex-wrap items-center gap-2 text-zinc-600 dark:text-zinc-400">
              <Sparkles class="size-3.5 shrink-0" aria-hidden="true" />
              <span>コミット生成 ({{ config.llmProvider }}):</span>
              <template v-if="config.llmConfigured">
                <label class="sr-only" for="commit-llm-model">コミット生成モデル</label>
                <select
                  id="commit-llm-model"
                  v-model="selectedModelOption"
                  class="min-h-7 rounded-full border border-zinc-300 bg-transparent px-2.5 py-0.5 font-mono text-xs text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option v-for="model in availableModels" :key="model" :value="model">
                    {{ model }}
                  </option>
                  <option :value="CUSTOM_MODEL_OPTION">カスタムモデル…</option>
                </select>
                <input
                  v-if="selectedModelOption === CUSTOM_MODEL_OPTION"
                  v-model="customModelInput"
                  type="text"
                  aria-label="カスタムモデルID"
                  placeholder="モデルIDを入力"
                  class="min-h-7 w-44 rounded-full border border-zinc-300 bg-transparent px-2.5 py-0.5 font-mono text-xs text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
                />
              </template>
              <strong v-else class="font-medium text-zinc-900 dark:text-zinc-100">
                フォールバック（LLM_API_KEY未設定）
              </strong>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                :disabled="generatingMessage"
                class="cursor-pointer text-xs underline underline-offset-4 hover:opacity-75 disabled:opacity-50"
                @click="previewAiCommitMessage"
              >
                {{ generatingMessage ? "生成中…" : "AIメッセージを下見" }}
              </button>
              <button
                type="button"
                class="cursor-pointer text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                @click="showCommitOptions = !showCommitOptions"
              >
                {{ showCommitOptions ? "閉じる" : "手動指定" }}
              </button>
            </div>
          </div>

          <div v-if="showCommitOptions" class="flex flex-col gap-1.5">
            <label
              for="commit-message-override"
              class="text-[0.7rem] text-zinc-500 dark:text-zinc-400"
            >
              空欄のまま「下書き保存」するとAIが差分から自動生成します。任意のメッセージで上書きもできます。
            </label>
            <input
              id="commit-message-override"
              v-model="customCommitMessage"
              type="text"
              placeholder="空欄 = 保存時にAIが自動作成"
              class="min-h-9 w-full rounded-lg border border-zinc-300 bg-transparent px-3 font-mono text-xs text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
            />
          </div>

          <!-- Status Banner & Last Commit Result -->
          <div
            v-if="statusBanner"
            role="status"
            aria-live="polite"
            :class="[
              'flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs',
              statusBanner.kind === 'error'
                ? 'border-red-500/40 bg-red-50/70 text-red-800 dark:border-red-400/35 dark:bg-red-950/40 dark:text-red-200'
                : statusBanner.kind === 'success'
                  ? 'border-emerald-500/40 bg-emerald-50/70 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-950/35 dark:text-emerald-200'
                  : 'border-zinc-300 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200',
            ]"
          >
            <span>{{ statusBanner.text }}</span>
            <a
              v-if="activePr && statusBanner.kind === 'success'"
              :href="activePr.url"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 font-medium underline underline-offset-4"
            >
              <span>PR #{{ activePr.number }} を開く</span>
              <ExternalLink class="size-3" aria-hidden="true" />
            </a>
          </div>

          <div
            v-if="lastCommitResult"
            class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300"
          >
            <span class="inline-flex min-w-0 items-center gap-1.5">
              <GitCommitHorizontal class="size-3.5 shrink-0" aria-hidden="true" />
              <code class="truncate font-mono">{{ lastCommitResult.commitMessage.message }}</code>
            </span>
            <a
              :href="lastCommitResult.commitUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex shrink-0 items-center gap-1 font-mono text-[0.7rem] underline underline-offset-4"
            >
              <span>{{ lastCommitResult.commitSha.slice(0, 7) }}</span>
              <ExternalLink class="size-3" aria-hidden="true" />
            </a>
          </div>
        </section>

        <!-- Frontmatter Metadata Bar -->
        <section
          aria-label="記事メタデータ"
          class="grid grid-cols-1 gap-3 rounded-xl border border-zinc-300 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
            <span>日付</span>
            <input
              v-model="frontmatter.date"
              type="date"
              class="min-h-8 rounded-lg border border-zinc-300 bg-transparent px-2.5 text-xs text-zinc-900 tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
            <span>場所</span>
            <input
              v-model="frontmatter.location"
              type="text"
              placeholder="Tokyo"
              class="min-h-8 rounded-lg border border-zinc-300 bg-transparent px-2.5 text-xs text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
            <span>タグ 1</span>
            <input
              v-model="tag0"
              type="text"
              placeholder="notes"
              class="min-h-8 rounded-lg border border-zinc-300 bg-transparent px-2.5 text-xs text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
            <span>タグ 2</span>
            <input
              v-model="tag1"
              type="text"
              placeholder="web"
              class="min-h-8 rounded-lg border border-zinc-300 bg-transparent px-2.5 text-xs text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
            />
          </label>
          <label
            class="flex flex-col gap-1 text-xs text-zinc-600 sm:col-span-2 lg:col-span-4 dark:text-zinc-400"
          >
            <span>概要（description）</span>
            <input
              v-model="frontmatter.description"
              type="text"
              placeholder="記事の短い説明（OGP・一覧用）"
              class="min-h-8 rounded-lg border border-zinc-300 bg-transparent px-2.5 text-xs text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
            />
          </label>
        </section>

        <!-- Synchronized .void-md Hybrid Editor -->
        <div
          v-if="loadingArticle"
          class="h-96 animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-900"
        ></div>
        <RichMarkdownEditor
          v-else
          v-model:title="frontmatter.title"
          v-model:body-markdown="bodyMarkdown"
          :slug="activeSlug || ''"
          :mode="editorMode"
        />

        <!-- Commit History Panel -->
        <details
          v-if="commits.length"
          class="rounded-xl border border-zinc-300 bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-950"
        >
          <summary
            class="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-zinc-800 select-none dark:text-zinc-200"
          >
            <span class="inline-flex items-center gap-1.5">
              <History class="size-3.5" aria-hidden="true" />
              <span>コミット履歴（{{ commits.length }}件）</span>
            </span>
            <span class="font-mono text-[0.7rem] text-zinc-500">
              {{ hasDraftBranch ? activeBranchDisplay : config.defaultBranch }}
            </span>
          </summary>
          <ul class="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
            <li
              v-for="commit in commits"
              :key="commit.sha"
              class="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <span class="min-w-0 flex-1 truncate text-zinc-800 dark:text-zinc-200">
                {{ commit.message }}
              </span>
              <span class="flex shrink-0 items-center gap-2 text-zinc-500 tabular-nums">
                <span>{{ formatShortTime(commit.date) }}</span>
                <a
                  :href="commit.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="font-mono underline underline-offset-4 hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  {{ commit.shortSha }}
                </a>
              </span>
            </li>
          </ul>
        </details>
      </template>
    </main>
  </div>

  <NewArticleDialog
    ref="newArticleDialogRef"
    :articles-dir="config.articlesDir"
    @create="handleCreateNew"
  />
  <PrDialog
    ref="prDialogRef"
    :slug="activeSlug || ''"
    :articles-dir="config.articlesDir"
    :branch="activeBranchDisplay"
    :default-branch="config.defaultBranch"
    :existing-pr="activePr"
    :submitting="submittingPr"
    :error-message="prError"
    @submit="handleSubmitPr"
  />
</template>
