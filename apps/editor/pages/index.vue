<script setup lang="ts">
import { ref } from "vue";
import ArticleWorkspace from "@/components/ArticleWorkspace.vue";
import EditorHeader from "@/components/EditorHeader.vue";
import SignInCard from "@/components/SignInCard.vue";
import { logoutEditor } from "@/lib/editorApi";
import type { Props } from "./index.server";

const props = defineProps<Props>();
const authenticated = ref(props.authenticated);
const user = ref(props.user);
const loggingOut = ref(false);

async function handleLogout() {
  loggingOut.value = true;
  try {
    await logoutEditor();
    authenticated.value = false;
    user.value = null;
  } finally {
    loggingOut.value = false;
  }
}
</script>

<template>
  <ArticleWorkspace
    v-if="authenticated"
    :config="props.config"
    :user="user"
    :logging-out="loggingOut"
    @logout="handleLogout"
  />
  <div v-else class="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-6 p-4 sm:px-6 lg:px-8">
    <EditorHeader
      :user="user"
      :config="props.config"
      :logging-out="loggingOut"
      @logout="handleLogout"
    />
    <SignInCard :config="props.config" :auth-error="props.authError" />
  </div>
</template>
