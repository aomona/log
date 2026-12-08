<script setup lang="ts">
import { Upload } from "@lucide/vue";
import { onMounted, onUnmounted, ref, useId } from "vue";
import { attachLightDismissFallback } from "@/lib/dialogFallback";
import { listUploadedImages, uploadImageToR2 } from "@/lib/editorApi";
import type { UploadedImageInfo } from "@/types/editor";

const props = defineProps<{
  slug: string;
}>();

const emit = defineEmits<{
  insert: [payload: { url: string; alt?: string }];
}>();

const dialogRef = ref<HTMLDialogElement>();
const titleId = useId();
const urlInput = ref("");
const altInput = ref("");
const fileInputRef = ref<HTMLInputElement>();
const uploadingImage = ref(false);
const uploadError = ref<string | null>(null);
const recentImages = ref<UploadedImageInfo[]>([]);
const loadingImages = ref(false);

let cleanupDialogDismiss: (() => void) | null = null;

onMounted(() => {
  cleanupDialogDismiss = attachLightDismissFallback(dialogRef.value);
});

onUnmounted(() => {
  cleanupDialogDismiss?.();
});

async function loadRecentImages() {
  loadingImages.value = true;
  try {
    recentImages.value = await listUploadedImages(props.slug || undefined);
  } catch {
    recentImages.value = [];
  } finally {
    loadingImages.value = false;
  }
}

function open() {
  urlInput.value = "";
  altInput.value = "";
  uploadError.value = null;
  void loadRecentImages();
  dialogRef.value?.showModal();
}

function close() {
  dialogRef.value?.close();
}

async function handleImageFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;

  uploadingImage.value = true;
  uploadError.value = null;
  try {
    const uploaded = await uploadImageToR2(file, {
      slug: props.slug || undefined,
      alt: altInput.value.trim() || undefined,
    });
    emit("insert", { url: uploaded.url, alt: uploaded.alt || undefined });
    close();
  } catch (error) {
    uploadError.value =
      error instanceof Error ? error.message : "画像のアップロードに失敗しました。";
  } finally {
    uploadingImage.value = false;
  }
}

function selectRecent(image: UploadedImageInfo) {
  emit("insert", { url: image.url, alt: image.alt || altInput.value.trim() || undefined });
  close();
}

function onSubmitUrl() {
  const trimmed = urlInput.value.trim();
  if (!trimmed) return;
  emit("insert", { url: trimmed, alt: altInput.value.trim() || undefined });
  close();
}

defineExpose({ open, close });
</script>

<template>
  <dialog
    ref="dialogRef"
    :aria-labelledby="titleId"
    closedby="any"
    class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-zinc-200 bg-white p-5 text-zinc-950 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
  >
    <h1 :id="titleId" class="mb-3 text-base font-semibold">画像をアップロード / 挿入</h1>

    <div class="mb-4 flex flex-col gap-3">
      <input
        ref="fileInputRef"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
        class="sr-only"
        @change="handleImageFileSelected"
      />
      <button
        type="button"
        :disabled="uploadingImage"
        class="flex min-h-20 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 bg-zinc-50/70 px-4 py-4 text-xs text-zinc-700 transition-colors hover:border-zinc-500 hover:bg-zinc-100/80 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:bg-zinc-900"
        @click="fileInputRef?.click()"
      >
        <Upload class="size-4" aria-hidden="true" />
        <span class="font-medium">
          {{ uploadingImage ? "R2 へアップロード中…" : "画像ファイルを選んで R2 へアップロード" }}
        </span>
        <span class="text-[0.7rem] text-zinc-500 dark:text-zinc-400">
          PNG / JPEG / WebP / AVIF / GIF（10MBまで）— 貼り付け・ドロップにも対応
        </span>
      </button>

      <p v-if="uploadError" role="alert" class="text-xs text-red-600 dark:text-red-400">
        {{ uploadError }}
      </p>

      <div v-if="recentImages.length" class="flex flex-col gap-1.5">
        <p class="text-[0.7rem] font-medium text-zinc-500 dark:text-zinc-400">
          この記事でアップロード済みの画像（クリックで挿入）
        </p>
        <div class="grid max-h-36 grid-cols-4 gap-2 overflow-y-auto p-0.5">
          <button
            v-for="img in recentImages"
            :key="img.key"
            type="button"
            :title="img.alt || img.key"
            class="group relative aspect-square cursor-pointer overflow-hidden rounded-md border border-zinc-200 bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-800 dark:bg-zinc-900"
            @click="selectRecent(img)"
          >
            <img
              :src="img.url"
              :alt="img.alt"
              loading="lazy"
              class="size-full object-cover transition-transform group-hover:scale-105"
            />
          </button>
        </div>
      </div>
      <p v-else-if="loadingImages" class="text-[0.7rem] text-zinc-500 dark:text-zinc-400">
        アップロード済み画像を確認中…
      </p>

      <div class="border-t border-zinc-200 pt-2 dark:border-zinc-800">
        <p class="text-[0.7rem] text-zinc-500 dark:text-zinc-400">または画像 URL を直接指定</p>
      </div>
    </div>

    <form class="flex flex-col gap-3" @submit.prevent="onSubmitUrl">
      <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-300">
        <span>URL</span>
        <input
          v-model="urlInput"
          type="url"
          placeholder="https://editor.log.aomona.me/images/..."
          class="min-h-9 rounded-md border border-zinc-300 bg-transparent px-3 text-sm text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
        />
      </label>
      <label class="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-300">
        <span>代替テキスト（alt）</span>
        <input
          v-model="altInput"
          type="text"
          placeholder="画像の説明（アップロード時のaltにも使用）"
          class="min-h-9 rounded-md border border-zinc-300 bg-transparent px-3 text-sm text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-100"
        />
      </label>
      <div class="mt-1 flex justify-end gap-2">
        <button
          type="button"
          class="min-h-8 cursor-pointer rounded-md border border-zinc-300 px-3.5 text-xs text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          @click="close"
        >
          キャンセル
        </button>
        <button
          type="submit"
          class="min-h-8 cursor-pointer rounded-md bg-zinc-900 px-3.5 text-xs font-medium text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          挿入
        </button>
      </div>
    </form>
  </dialog>
</template>
