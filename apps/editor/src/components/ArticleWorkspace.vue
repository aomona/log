<script setup lang="ts">
import {
  Check,
  Code2,
  ExternalLink,
  Eye,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  History,
  MoreHorizontal,
  PanelLeft,
  RotateCcw,
  Save,
  Sparkles,
  SquarePen,
  X,
} from "@lucide/vue";
import { calculateMinutesToRead } from "@log/shared/lib/calculateMinutesToRead";
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";
import ArticleSidebar from "@/components/ArticleSidebar.vue";
import NewArticleDialog from "@/components/NewArticleDialog.vue";
import PrDialog from "@/components/PrDialog.vue";
import RichMarkdownEditor from "@/components/RichMarkdownEditor.vue";
import {
  createDefaultFrontmatter,
  parseArticleMarkdown,
  serializeArticleMarkdown,
  slugifyInput,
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
import { registerEditorWebMcpTools, type WebMcpRegistrationHandle } from "@/lib/webmcp";
import type {
  ArticleFrontmatterData,
  ArticleSummary,
  CommitMessageResult,
  CommitSummary,
  EditorConfigStatus,
  EditorUser,
  PullRequestInfo,
} from "@/types/editor";

const props = defineProps<{
  config: EditorConfigStatus;
  user: EditorUser | null;
  loggingOut?: boolean;
}>();

const emit = defineEmits<{
  logout: [];
}>();

const CUSTOM_MODEL_OPTION = "__custom__";
const MODEL_STORAGE_KEY = "log-editor:llm-model";
const SIDEBAR_STORAGE_KEY = "log-editor:sidebar-collapsed";
const FULL_WIDTH_STORAGE_KEY = "log-editor:full-width";
const SHOW_PROPS_STORAGE_KEY = "log-editor:show-properties";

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

// Notion workspace UI preferences
const sidebarCollapsed = ref(false);
const fullWidth = ref(false);
const showProperties = ref(true);

const customCommitMessage = ref("");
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

// Native Popover (••• page/git options)
const optionsPopoverId = useId();
const optionsTriggerRef = ref<HTMLButtonElement>();
const optionsPopoverRef = ref<HTMLElement>();
const optionsOpen = ref(false);
const webMcpStatus = ref<{ supported: boolean; count: number }>({ supported: false, count: 0 });
let webMcpHandle: WebMcpRegistrationHandle | null = null;

// Mobile Navigation Drawer (<dialog> with scroll-snap per Modern Web Guidance)
const mobileDrawerRef = ref<HTMLDialogElement>();
const mobileScrollerRef = ref<HTMLElement>();
const mobileSheetRef = ref<HTMLElement>();
const mobileDrawerOpen = ref(false);
let drawerObserver: IntersectionObserver | null = null;
let cleanupDrawerScrollFallback: (() => void) | null = null;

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

watch(sidebarCollapsed, (val) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, val ? "1" : "0");
  } catch {
    // Ignore
  }
});

watch(fullWidth, (val) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FULL_WIDTH_STORAGE_KEY, val ? "1" : "0");
  } catch {
    // Ignore
  }
});

watch(showProperties, (val) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOW_PROPS_STORAGE_KEY, val ? "1" : "0");
  } catch {
    // Ignore
  }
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
  closeMobileDrawer();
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

function handleCreateNew(payload: {
  slug: string;
  title?: string;
  description?: string;
  date?: string;
  location?: string;
  tags?: [string?, string?];
  bodyMarkdown?: string;
}) {
  closeMobileDrawer();
  window.clearTimeout(localSaveTimer);
  const normalizedSlug = slugifyInput(payload.slug);
  if (!normalizedSlug) {
    throw new Error("半角英数字とハイフンでスラッグを指定してください。");
  }
  const existingRemote = articles.value.find((item) => item.slug === normalizedSlug);
  if (existingRemote) {
    void selectArticle(existingRemote.slug);
    return { slug: existingRemote.slug, branch: `article/${existingRemote.slug}` };
  }

  activeSlug.value = normalizedSlug;
  activeBranch.value = `article/${normalizedSlug}`;
  hasDraftBranch.value = false;
  publishedOnDefault.value = false;
  commits.value = [];
  activePr.value = null;
  remoteMarkdown.value = null;
  customCommitMessage.value = "";
  lastCommitResult.value = null;
  statusBanner.value = null;

  const baseFrontmatter = createDefaultFrontmatter(payload.title || "");
  frontmatter.value = {
    ...baseFrontmatter,
    ...(payload.description !== undefined ? { description: payload.description } : {}),
    ...(payload.date !== undefined ? { date: payload.date } : {}),
    ...(payload.location !== undefined ? { location: payload.location } : {}),
    ...(payload.tags !== undefined ? { tags: payload.tags } : {}),
  };
  bodyMarkdown.value = payload.bodyMarkdown ?? "";

  const now = new Date().toISOString();
  saveLocalDraft({
    slug: normalizedSlug,
    markdown: serializedMarkdown.value,
    updatedAt: now,
    remoteMarkdown: null,
  });
  lastLocalSavedAt.value = now;
  refreshLocalDrafts();
  return { slug: normalizedSlug, branch: `article/${normalizedSlug}` };
}

function revertToRemote() {
  if (!activeSlug.value || remoteMarkdown.value === null) return;
  applyMarkdownToEditor(remoteMarkdown.value);
  clearLocalDraft(activeSlug.value);
  lastLocalSavedAt.value = null;
  refreshLocalDrafts();
  optionsPopoverRef.value?.hidePopover?.();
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

// Viewport-clamped fallback positioning for options popover when CSS position-area is unsupported
function onOptionsToggle(event: Event) {
  const toggleEvent = event as ToggleEvent;
  const open = toggleEvent.newState === "open";
  optionsOpen.value = open;
  if (!open) return;

  if (typeof CSS !== "undefined" && CSS.supports("position-area: block-end")) {
    return;
  }

  const trigger = optionsTriggerRef.value;
  const panel = optionsPopoverRef.value;
  if (!trigger || !panel) return;

  const rect = trigger.getBoundingClientRect();
  const panelWidth = Math.min(336, window.innerWidth - 16);
  const left = Math.max(8, Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - 8));
  const top = Math.min(rect.bottom + 6, window.innerHeight - 120);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

// Mobile Navigation Drawer (Modern Web Guidance scroll-snap + IntersectionObserver)
async function openMobileDrawer() {
  const drawer = mobileDrawerRef.value;
  const scroller = mobileScrollerRef.value;
  if (!drawer || !scroller || drawer.open) return;

  drawer.showModal();
  if (typeof CSS === "undefined" || !CSS.supports("scroll-initial-target", "nearest")) {
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  }
  scroller.scrollTo({ left: 0, behavior: "auto" });
}

function closeMobileDrawer() {
  const drawer = mobileDrawerRef.value;
  const scroller = mobileScrollerRef.value;
  if (!drawer || !scroller || !drawer.open) return;
  scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
}

function onMobileDrawerClick(event: MouseEvent) {
  const sheet = mobileSheetRef.value;
  if (!sheet || !sheet.contains(event.target as Node)) {
    closeMobileDrawer();
  }
}

function onMobileDrawerCancel(event: Event) {
  if (event.cancelable) {
    event.preventDefault();
    closeMobileDrawer();
  }
}

function onGlobalKeyDown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    if (!activeSlug.value) return;
    event.preventDefault();
    void handleSaveDraftToGitHub();
    return;
  }

  if ((event.metaKey || event.ctrlKey) && event.key === "\\") {
    event.preventDefault();
    if (window.matchMedia("(min-width: 1024px)").matches) {
      sidebarCollapsed.value = !sidebarCollapsed.value;
    } else if (mobileDrawerOpen.value) {
      closeMobileDrawer();
    } else {
      void openMobileDrawer();
    }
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

function dismissToast() {
  statusBanner.value = null;
  lastCommitResult.value = null;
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
    if (window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") {
      sidebarCollapsed.value = true;
    }
    if (window.localStorage.getItem(FULL_WIDTH_STORAGE_KEY) === "1") {
      fullWidth.value = true;
    }
    if (window.localStorage.getItem(SHOW_PROPS_STORAGE_KEY) === "0") {
      showProperties.value = false;
    }
  } catch {
    // Ignore storage errors cleanly
  }

  // Setup Mobile Drawer IntersectionObserver & backdrop fallback
  const drawer = mobileDrawerRef.value;
  const scroller = mobileScrollerRef.value;
  const sheet = mobileSheetRef.value;
  if (drawer && scroller && sheet) {
    const visibleThreshold = 1 / Math.max(window.innerWidth, 320);
    drawerObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold) {
          if (drawer.open) drawer.close();
          mobileDrawerOpen.value = false;
        } else if (entry.intersectionRatio >= 0.99) {
          mobileDrawerOpen.value = true;
        }
      },
      { root: drawer, threshold: [visibleThreshold, 0.99] },
    );
    drawerObserver.observe(sheet);

    if (typeof CSS === "undefined" || !CSS.supports("animation-timeline: scroll()")) {
      const onScroll = () => {
        if (!sheet.offsetWidth) return;
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
        drawer.style.setProperty("--drawer-backdrop", String(ratio));
      };
      scroller.addEventListener("scroll", onScroll, { passive: true });
      cleanupDrawerScrollFallback = () => scroller.removeEventListener("scroll", onScroll);
    }
  }

  refreshLocalDrafts();
  await loadArticlesList();
  const firstDraft = localDrafts.value[0]?.slug || articles.value[0]?.slug;
  if (firstDraft) {
    await selectArticle(firstDraft);
  }

  webMcpHandle = await registerEditorWebMcpTools({
    getArticles: () => articles.value,
    getLocalDrafts: () => localDrafts.value,
    getActiveState: () => ({
      slug: activeSlug.value,
      branch: activeBranchDisplay.value,
      hasDraftBranch: hasDraftBranch.value,
      publishedOnDefault: publishedOnDefault.value,
      isDirtyComparedToRemote: isDirtyComparedToRemote.value,
      minutesToRead: minutesToRead.value,
      editorMode: editorMode.value,
      fullWidth: fullWidth.value,
      showProperties: showProperties.value,
      frontmatter: frontmatter.value,
      bodyMarkdown: bodyMarkdown.value,
      serializedMarkdown: serializedMarkdown.value,
      pr: activePr.value,
      commits: commits.value,
    }),
    openArticle: async (slug: string) => {
      await selectArticle(slug);
    },
    createArticle: (payload) => handleCreateNew(payload),
    updateFrontmatter: (patch) => {
      frontmatter.value = {
        ...frontmatter.value,
        ...patch,
      };
      return frontmatter.value;
    },
    updateBodyMarkdown: (content, mode) => {
      if (mode === "append") {
        bodyMarkdown.value = bodyMarkdown.value
          ? `${bodyMarkdown.value.trimEnd()}\n\n${content}`
          : content;
      } else if (mode === "prepend") {
        bodyMarkdown.value = bodyMarkdown.value
          ? `${content}\n\n${bodyMarkdown.value.trimStart()}`
          : content;
      } else {
        bodyMarkdown.value = content;
      }
      return bodyMarkdown.value;
    },
    setEditorView: (options) => {
      if (options.mode === "visual" || options.mode === "markdown") {
        editorMode.value = options.mode;
      }
      if (typeof options.fullWidth === "boolean") {
        fullWidth.value = options.fullWidth;
      }
      if (typeof options.showProperties === "boolean") {
        showProperties.value = options.showProperties;
      }
      return {
        mode: editorMode.value,
        fullWidth: fullWidth.value,
        showProperties: showProperties.value,
      };
    },
    previewCommitMessage: async () => {
      if (!activeSlug.value) {
        throw new Error("No article is currently open.");
      }
      const result = await generateDraftCommitMessage(activeSlug.value, {
        markdown: serializedMarkdown.value,
        title: frontmatter.value.title,
        model: selectedLlmModel.value,
      });
      customCommitMessage.value = result.message;
      return result;
    },
    saveDraftToGitHub: async (commitMessageOverride?: string) => {
      if (!activeSlug.value) {
        throw new Error("No article is currently open.");
      }
      if (commitMessageOverride !== undefined) {
        customCommitMessage.value = commitMessageOverride;
      }
      await handleSaveDraftToGitHub();
      if (!lastCommitResult.value) {
        throw new Error(statusBanner.value?.text || "GitHubへの下書き保存に失敗しました。");
      }
      return {
        branch: activeBranchDisplay.value,
        ...lastCommitResult.value,
      };
    },
    submitPullRequest: async (payload) => {
      if (!activeSlug.value) {
        throw new Error("No article is currently open.");
      }
      const result = await submitArticlePullRequest(activeSlug.value, payload);
      activePr.value = result.pr;
      await loadArticlesList();
      statusBanner.value = {
        kind: "success",
        text: result.created
          ? `Pull Request #${result.pr.number} を作成しました。`
          : `Pull Request #${result.pr.number} を更新しました。`,
      };
      return result;
    },
  });
  webMcpStatus.value = {
    supported: webMcpHandle.supported,
    count: webMcpHandle.toolNames.length,
  };
});

onUnmounted(() => {
  window.clearTimeout(localSaveTimer);
  window.removeEventListener("keydown", onGlobalKeyDown);
  drawerObserver?.disconnect();
  cleanupDrawerScrollFallback?.();
  webMcpHandle?.cleanup();
});
</script>

<template>
  <div class="flex min-h-dvh w-full bg-white text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100">
    <!-- Desktop Collapsible Notion Sidebar -->
    <div
      :class="[
        'hidden shrink-0 border-r border-zinc-200/80 transition-[width] duration-200 lg:block dark:border-zinc-800/80',
        sidebarCollapsed ? 'w-0 overflow-hidden border-r-0' : 'w-64',
      ]"
    >
      <div class="sticky top-0 h-dvh w-64">
        <ArticleSidebar
          :articles="articles"
          :local-drafts="localDrafts"
          :active-slug="activeSlug"
          :loading="loadingList"
          :user="user"
          :config="config"
          :logging-out="loggingOut"
          @select="selectArticle"
          @create-new="newArticleDialogRef?.open()"
          @refresh="loadArticlesList"
          @collapse="sidebarCollapsed = true"
          @logout="emit('logout')"
        />
      </div>
    </div>

    <!-- Mobile Navigation Drawer (<dialog> with scroll-snap) -->
    <dialog
      ref="mobileDrawerRef"
      aria-label="記事一覧ドロワー"
      class="notion-mobile-drawer lg:hidden"
      @click="onMobileDrawerClick"
      @cancel="onMobileDrawerCancel"
    >
      <div ref="mobileScrollerRef" class="notion-drawer-scroller">
        <div ref="mobileSheetRef" class="notion-drawer-sheet">
          <ArticleSidebar
            :articles="articles"
            :local-drafts="localDrafts"
            :active-slug="activeSlug"
            :loading="loadingList"
            :user="user"
            :config="config"
            :logging-out="loggingOut"
            :is-drawer="true"
            @select="selectArticle"
            @create-new="
              () => {
                closeMobileDrawer();
                newArticleDialogRef?.open();
              }
            "
            @refresh="loadArticlesList"
            @collapse="closeMobileDrawer"
            @logout="emit('logout')"
          />
        </div>
      </div>
    </dialog>

    <!-- Main Editor Pane -->
    <div class="flex min-w-0 flex-1 flex-col">
      <!-- Slim Sticky Notion Topbar -->
      <header
        class="sticky top-0 z-30 flex h-11 shrink-0 items-center justify-between gap-2 bg-white/85 px-3 backdrop-blur-md dark:bg-zinc-950/85"
      >
        <div class="flex min-w-0 items-center gap-1.5">
          <!-- Mobile drawer trigger -->
          <button
            type="button"
            aria-label="サイドバーを開く"
            :aria-expanded="mobileDrawerOpen ? 'true' : 'false'"
            class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 lg:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            @click="openMobileDrawer"
          >
            <PanelLeft class="size-4" aria-hidden="true" />
          </button>

          <!-- Desktop sidebar expand trigger when collapsed -->
          <button
            v-if="sidebarCollapsed"
            type="button"
            aria-label="サイドバーを開く"
            title="サイドバーを開く (Cmd/Ctrl + \)"
            class="hidden size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 lg:inline-flex dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            @click="sidebarCollapsed = false"
          >
            <PanelLeft class="size-4" aria-hidden="true" />
          </button>

          <!-- Breadcrumb -->
          <div v-if="activeSlug" class="flex min-w-0 items-center gap-1.5 text-xs">
            <span class="hidden text-zinc-400 sm:inline dark:text-zinc-500">articles</span>
            <span class="hidden text-zinc-300 sm:inline dark:text-zinc-700">/</span>
            <span
              class="max-w-44 truncate font-medium text-zinc-800 sm:max-w-64 dark:text-zinc-200"
            >
              {{ frontmatter.title || activeSlug }}
            </span>

            <span
              v-if="isDirtyComparedToRemote"
              :title="
                lastLocalSavedAt
                  ? `ローカル自動保存: ${formatShortTime(lastLocalSavedAt)}`
                  : '未コミットの変更あり'
              "
              class="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[0.6875rem] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400"
            >
              <span class="size-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
              <span class="hidden sm:inline">未コミット</span>
            </span>
            <span
              v-else
              class="ml-1 hidden shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[0.6875rem] text-zinc-400 sm:inline-flex dark:text-zinc-500"
            >
              <Check class="size-3" aria-hidden="true" />
              <span>同期済み</span>
            </span>
          </div>
          <span v-else class="text-xs text-zinc-400 dark:text-zinc-500">editor.log.</span>
        </div>

        <!-- Right Topbar Controls -->
        <div v-if="activeSlug" class="flex shrink-0 items-center gap-1.5">
          <!-- Mode Segmented Switch -->
          <div
            role="group"
            aria-label="編集モード"
            class="inline-flex rounded-md bg-zinc-100/90 p-0.5 text-xs dark:bg-zinc-900"
          >
            <button
              type="button"
              :aria-pressed="editorMode === 'visual' ? 'true' : 'false'"
              :class="[
                'inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm px-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                editorMode === 'visual'
                  ? 'bg-white font-medium text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
              ]"
              @click="editorMode = 'visual'"
            >
              <Eye class="size-3" aria-hidden="true" />
              <span class="hidden sm:inline">Visual</span>
            </button>
            <button
              type="button"
              :aria-pressed="editorMode === 'markdown' ? 'true' : 'false'"
              :class="[
                'inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm px-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                editorMode === 'markdown'
                  ? 'bg-white font-medium text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200',
              ]"
              @click="editorMode = 'markdown'"
            >
              <Code2 class="size-3" aria-hidden="true" />
              <span class="hidden sm:inline">MD</span>
            </button>
          </div>

          <!-- Save to GitHub -->
          <button
            type="button"
            :disabled="savingDraft || loadingArticle"
            title="GitHubへコミット (Cmd/Ctrl + S)"
            class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-zinc-900 px-2.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            @click="handleSaveDraftToGitHub"
          >
            <Save class="size-3.5" aria-hidden="true" />
            <span>{{ savingDraft ? "保存中…" : "下書き保存" }}</span>
          </button>

          <!-- PR Button -->
          <button
            type="button"
            :disabled="!hasDraftBranch || savingDraft"
            :title="
              hasDraftBranch
                ? 'このブランチからPull Requestを作成・更新'
                : '先に「下書き保存」でブランチを作成してください'
            "
            class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            @click="openPrModal"
          >
            <GitPullRequest class="size-3.5" aria-hidden="true" />
            <span class="hidden sm:inline">
              {{ activePr ? `PR #${activePr.number}` : "PR" }}
            </span>
          </button>

          <!-- More Options Popover Trigger (Popover API + CSS Anchor Positioning) -->
          <button
            ref="optionsTriggerRef"
            type="button"
            :popovertarget="optionsPopoverId"
            :aria-expanded="optionsOpen ? 'true' : 'false'"
            aria-label="ページ設定とGitオプション"
            title="ページ設定・AIコミット・履歴"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <MoreHorizontal class="size-4" aria-hidden="true" />
          </button>

          <!-- Page & Git Options Popover Panel -->
          <div
            :id="optionsPopoverId"
            ref="optionsPopoverRef"
            popover="auto"
            class="notion-options-popover w-[min(21rem,calc(100vw-1rem))] rounded-xl border border-zinc-200 bg-white p-3 text-xs text-zinc-800 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            @toggle="onOptionsToggle"
          >
            <!-- Page Display Preferences -->
            <div class="flex flex-col gap-1 pb-2.5">
              <p
                class="px-1.5 py-0.5 text-[0.6875rem] font-medium text-zinc-400 dark:text-zinc-500"
              >
                ページ表示
              </p>
              <button
                type="button"
                role="switch"
                :aria-checked="fullWidth ? 'true' : 'false'"
                class="flex w-full cursor-pointer items-center justify-between rounded-md px-1.5 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                @click="fullWidth = !fullWidth"
              >
                <span>幅広ページ</span>
                <span
                  :class="[
                    'inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors',
                    fullWidth ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-zinc-300 dark:bg-zinc-700',
                  ]"
                >
                  <span
                    :class="[
                      'size-3 rounded-full bg-white transition-transform dark:bg-zinc-950',
                      fullWidth ? 'translate-x-3' : 'translate-x-0',
                    ]"
                  ></span>
                </span>
              </button>

              <button
                type="button"
                role="switch"
                :aria-checked="showProperties ? 'true' : 'false'"
                class="flex w-full cursor-pointer items-center justify-between rounded-md px-1.5 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                @click="showProperties = !showProperties"
              >
                <span>ページプロパティを表示</span>
                <span
                  :class="[
                    'inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors',
                    showProperties
                      ? 'bg-zinc-900 dark:bg-zinc-100'
                      : 'bg-zinc-300 dark:bg-zinc-700',
                  ]"
                >
                  <span
                    :class="[
                      'size-3 rounded-full bg-white transition-transform dark:bg-zinc-950',
                      showProperties ? 'translate-x-3' : 'translate-x-0',
                    ]"
                  ></span>
                </span>
              </button>
            </div>

            <!-- Branch & Stats -->
            <div class="flex flex-col gap-1.5 border-t border-zinc-200 py-2.5 dark:border-zinc-800">
              <div class="flex items-center justify-between gap-2 px-1.5">
                <span
                  class="inline-flex min-w-0 items-center gap-1.5 text-zinc-500 dark:text-zinc-400"
                >
                  <GitBranch class="size-3.5 shrink-0" aria-hidden="true" />
                  <code class="truncate font-mono text-[0.7rem] text-zinc-800 dark:text-zinc-200">
                    {{ activeBranchDisplay }}
                  </code>
                </span>
                <span lang="en" class="shrink-0 text-[0.7rem] text-zinc-500 tabular-nums">
                  {{ minutesToRead }} min read
                </span>
              </div>

              <button
                v-if="isDirtyComparedToRemote && remoteMarkdown !== null"
                type="button"
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                @click="revertToRemote"
              >
                <RotateCcw class="size-3.5" aria-hidden="true" />
                <span>ローカル変更を取り消してGitHubに戻す</span>
              </button>
            </div>

            <!-- AI Commit Message Settings -->
            <div class="flex flex-col gap-2 border-t border-zinc-200 py-2.5 dark:border-zinc-800">
              <div class="flex items-center justify-between gap-2 px-1">
                <span
                  class="inline-flex items-center gap-1.5 font-medium text-zinc-600 dark:text-zinc-300"
                >
                  <Sparkles class="size-3.5" aria-hidden="true" />
                  <span>AIコミット ({{ config.llmProvider }})</span>
                </span>
                <button
                  type="button"
                  :disabled="generatingMessage"
                  class="cursor-pointer text-[0.7rem] underline underline-offset-4 hover:opacity-75 disabled:opacity-50"
                  @click="previewAiCommitMessage"
                >
                  {{ generatingMessage ? "生成中…" : "下見する" }}
                </button>
              </div>

              <template v-if="config.llmConfigured">
                <label class="sr-only" for="commit-llm-model">コミット生成モデル</label>
                <select
                  id="commit-llm-model"
                  v-model="selectedModelOption"
                  class="h-8 w-full rounded-md border border-zinc-300 bg-transparent px-2 font-mono text-xs text-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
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
                  class="h-8 w-full rounded-md border border-zinc-300 bg-transparent px-2 font-mono text-xs text-zinc-900 focus:outline-none dark:border-zinc-700 dark:text-zinc-100"
                />
              </template>
              <p v-else class="px-1 text-[0.7rem] text-zinc-500">
                フォールバック（LLM_API_KEY未設定）
              </p>

              <label class="flex flex-col gap-1 px-0.5">
                <span class="text-[0.6875rem] text-zinc-500 dark:text-zinc-400">
                  コミットメッセージ手動上書き（空欄 = AI自動）
                </span>
                <input
                  id="commit-message-override"
                  v-model="customCommitMessage"
                  type="text"
                  placeholder="空欄 = 保存時にAIが自動作成"
                  class="h-8 w-full rounded-md border border-zinc-300 bg-transparent px-2 font-mono text-xs text-zinc-900 focus:outline-none dark:border-zinc-700 dark:text-zinc-100"
                />
              </label>
            </div>

            <!-- Commit History -->
            <div
              v-if="commits.length"
              class="flex flex-col gap-1.5 border-t border-zinc-200 pt-2.5 dark:border-zinc-800"
            >
              <p
                class="inline-flex items-center gap-1.5 px-1 font-medium text-zinc-600 dark:text-zinc-300"
              >
                <History class="size-3.5" aria-hidden="true" />
                <span>コミット履歴（{{ commits.length }}件）</span>
              </p>
              <ul
                class="flex max-h-40 flex-col divide-y divide-zinc-100 overflow-y-auto px-1 dark:divide-zinc-800"
              >
                <li
                  v-for="commit in commits"
                  :key="commit.sha"
                  class="flex items-center justify-between gap-2 py-1.5"
                >
                  <span
                    class="min-w-0 flex-1 truncate text-[0.7rem] text-zinc-700 dark:text-zinc-300"
                  >
                    {{ commit.message }}
                  </span>
                  <a
                    :href="commit.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="shrink-0 font-mono text-[0.6875rem] text-zinc-500 underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    {{ commit.shortSha }}
                  </a>
                </li>
              </ul>
            </div>

            <!-- WebMCP Status Footer -->
            <div
              class="mt-2.5 flex items-center justify-between gap-2 border-t border-zinc-200 px-1 pt-2 text-[0.6875rem] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400"
            >
              <span>WebMCP</span>
              <span
                v-if="webMcpStatus.supported"
                class="inline-flex items-center gap-1.5 tabular-nums"
              >
                <span class="size-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
                <span>{{ webMcpStatus.count }} tools ready</span>
              </span>
              <span v-else class="text-zinc-400 dark:text-zinc-500">未対応ブラウザ</span>
            </div>
          </div>
        </div>
      </header>

      <!-- Document Workspace Main Area -->
      <main class="flex min-w-0 flex-1 flex-col">
        <div
          v-if="!activeSlug"
          class="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center"
        >
          <p class="text-sm text-zinc-500 dark:text-zinc-400">
            サイドバーからページを選ぶか、新しいページを作成して書き始めましょう。
          </p>
          <button
            type="button"
            class="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            @click="newArticleDialogRef?.open()"
          >
            <SquarePen class="size-3.5" aria-hidden="true" />
            <span>新規ページを作成</span>
          </button>
        </div>

        <div
          v-else-if="loadingArticle"
          class="mx-auto w-full max-w-[49rem] space-y-5 px-6 pt-14 sm:px-14"
        >
          <div class="h-10 w-2/3 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900"></div>
          <div class="space-y-2">
            <div
              class="h-6 w-1/2 animate-pulse rounded-md bg-zinc-100/80 dark:bg-zinc-900/80"
            ></div>
            <div
              class="h-6 w-2/5 animate-pulse rounded-md bg-zinc-100/80 dark:bg-zinc-900/80"
            ></div>
          </div>
          <div
            class="h-64 w-full animate-pulse rounded-md bg-zinc-100/60 dark:bg-zinc-900/60"
          ></div>
        </div>

        <RichMarkdownEditor
          v-else
          v-model:frontmatter="frontmatter"
          v-model:body-markdown="bodyMarkdown"
          v-model:show-properties="showProperties"
          :slug="activeSlug"
          :mode="editorMode"
          :full-width="fullWidth"
        />
      </main>
    </div>

    <!-- Floating Unobtrusive Status & Commit Toast -->
    <div
      v-if="statusBanner || lastCommitResult"
      role="status"
      aria-live="polite"
      class="fixed right-4 bottom-4 z-40 flex max-w-sm flex-col gap-1.5 rounded-xl border border-zinc-200 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/95"
    >
      <div class="flex items-start justify-between gap-3">
        <span
          :class="[
            'leading-relaxed',
            statusBanner?.kind === 'error'
              ? 'text-red-700 dark:text-red-300'
              : statusBanner?.kind === 'success'
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-zinc-800 dark:text-zinc-200',
          ]"
        >
          {{ statusBanner?.text }}
        </span>
        <button
          type="button"
          aria-label="通知を閉じる"
          class="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          @click="dismissToast"
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <div
        v-if="lastCommitResult"
        class="flex items-center justify-between gap-2 border-t border-zinc-200/80 pt-1.5 text-[0.7rem] text-zinc-600 dark:border-zinc-800 dark:text-zinc-400"
      >
        <span class="inline-flex min-w-0 items-center gap-1">
          <GitCommitHorizontal class="size-3 shrink-0" aria-hidden="true" />
          <code class="truncate font-mono">{{ lastCommitResult.commitMessage.message }}</code>
        </span>
        <a
          :href="lastCommitResult.commitUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex shrink-0 items-center gap-0.5 font-mono underline underline-offset-2"
        >
          <span>{{ lastCommitResult.commitSha.slice(0, 7) }}</span>
          <ExternalLink class="size-2.5" aria-hidden="true" />
        </a>
      </div>

      <a
        v-if="activePr && statusBanner?.kind === 'success'"
        :href="activePr.url"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center gap-1 self-start font-medium text-zinc-900 underline underline-offset-4 dark:text-zinc-100"
      >
        <span>PR #{{ activePr.number }} を開く</span>
        <ExternalLink class="size-3" aria-hidden="true" />
      </a>
    </div>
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
