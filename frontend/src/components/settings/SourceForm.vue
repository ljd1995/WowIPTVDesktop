<script setup lang="ts">
import { reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { NAlert, NButton, NInput, NModal, NRadioButton, NRadioGroup } from "naive-ui";
import { useSourceStore } from "../../stores/sourceStore";
import { useSyncStore } from "../../stores/syncStore";
import { useToast } from "../../composables/useToast";
import { XtreamApi } from "../../api/xtreamApi";
import { parseM3u } from "../../api/m3uParser";
import type { Source, SourceType } from "../../types";

const props = defineProps<{ source?: Source | null }>();
const emit = defineEmits<{ (e: "close"): void }>();
const { t } = useI18n();
const sourceStore = useSourceStore();
const sync = useSyncStore();
const toast = useToast();

const type = ref<SourceType>(props.source?.type ?? "xtream");
const m3uContent = ref(props.source?.m3uContent ?? "");
const importedName = ref(props.source?.m3uContent ? "" : "");
const form = reactive({
  name: props.source?.name ?? "",
  serverUrl: props.source?.serverUrl ?? "",
  username: props.source?.username ?? "",
  password: props.source?.password ?? "",
  m3uUrl: props.source?.serverUrl ?? "",
});
const error = ref("");
const testing = ref(false);
const testResult = ref<{ ok: boolean; message: string } | null>(null);

function buildInput() {
  const serverUrl = type.value === "m3u" ? form.m3uUrl.trim() : form.serverUrl.trim();
  return {
    name: form.name.trim(),
    serverUrl,
    username: type.value === "xtream" ? form.username.trim() : "",
    password: type.value === "xtream" ? form.password.trim() : "",
    type: type.value,
    m3uContent: type.value === "m3u" && m3uContent.value ? m3uContent.value : undefined,
  };
}

async function importFile() {
  const picked = await open({
    multiple: false,
    filters: [{ name: "M3U Playlist", extensions: ["m3u", "m3u8", "txt"] }],
  }).catch(() => null);
  if (!picked || Array.isArray(picked)) return;
  try {
    const content = await invoke<string>("read_file", { path: picked });
    if (!content.trim().startsWith("#EXTM3U")) {
      toast.show(t("settings.importInvalid"), "error");
      return;
    }
    m3uContent.value = content;
    importedName.value = picked.split(/[\\/]/).pop() ?? "";
    if (!form.name.trim()) {
      form.name = importedName.value.replace(/\.(m3u8?|txt)$/i, "");
    }
  } catch (e) {
    toast.show(e instanceof Error ? e.message : t("settings.importFail"), "error");
  }
}

function clearImport() {
  m3uContent.value = "";
  importedName.value = "";
}

async function testConnection(): Promise<{ ok: boolean; message: string }> {
  const input = buildInput();
  if (!input.serverUrl) return { ok: false, message: t("common.error") };
  try {
    if (type.value === "m3u") {
      if (m3uContent.value) {
        const channels = parseM3u(m3uContent.value, "");
        return { ok: channels.length > 0, message: channels.length > 0 ? t("settings.testOk") : t("settings.testFail") };
      }
      const res = await invoke<{ ok: boolean; status: number }>("http_request", {
        url: input.serverUrl, query: {}, timeoutMs: 30000, method: "GET",
      }).catch(() => ({ ok: false, status: 0 }));
      return { ok: res.ok, message: res.ok ? t("settings.testOk") : `HTTP ${res.status}` };
    }
    const api = new XtreamApi({ id: 0, ...input, isActive: false });
    const auth = await api.authenticate();
    if (auth.userInfo?.auth === 0 || auth.userInfo?.status === "Disabled") {
      return { ok: false, message: auth.userInfo?.message ?? t("settings.testFail") };
    }
    return { ok: true, message: t("settings.testOk") };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : t("settings.testFail") };
  }
}

async function handleTest() {
  testing.value = true;
  testResult.value = null;
  try {
    testResult.value = await testConnection();
  } finally {
    testing.value = false;
  }
}

async function save() {
  error.value = "";
  const input = buildInput();
  if (!form.name.trim()) {
    error.value = t("common.error");
    return;
  }
  if (type.value === "xtream" && !input.serverUrl) {
    error.value = t("common.error");
    return;
  }
  if (type.value === "m3u" && !input.serverUrl && !input.m3uContent) {
    error.value = t("common.error");
    return;
  }
  const check = await testConnection();
  if (!check.ok) {
    testResult.value = check;
    return;
  }
  if (props.source) {
    await sourceStore.updateSource(props.source.id, input);
    emit("close");
    try {
      await sync.syncSource({ id: props.source.id, ...input, isActive: props.source.isActive });
      toast.show(t("settings.syncOk"), "success");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : t("settings.syncFail"), "error");
    }
  } else {
    const created = await sourceStore.addSource(input);
    emit("close");
    try {
      await sync.syncSource(created);
      toast.show(t("settings.syncOk"), "success");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : t("settings.syncFail"), "error");
    }
  }
}
</script>

<template>
  <NModal :show="true" @update:show="(v: boolean) => { if (!v) emit('close') }">
    <div class="w-96 glass rounded-2xl p-5 space-y-3">
      <NRadioGroup v-model:value="type" size="medium" class="w-full">
        <NRadioButton :value="'xtream'">{{ t("settings.xtream") }}</NRadioButton>
        <NRadioButton :value="'m3u'">{{ t("settings.m3u") }}</NRadioButton>
      </NRadioGroup>
      <NInput v-model:value="form.name" :placeholder="t('settings.name')" size="medium" />
      <template v-if="type === 'xtream'">
        <NInput v-model:value="form.serverUrl" :placeholder="t('settings.serverUrl')" size="medium" />
        <NInput v-model:value="form.username" :placeholder="t('settings.username')" size="medium" />
        <NInput v-model:value="form.password" type="password" show-password-on="click" :placeholder="t('settings.password')" size="medium" />
      </template>
      <template v-else>
        <NInput v-model:value="form.m3uUrl" :placeholder="t('settings.m3uUrl')" size="medium" />
        <div class="flex gap-2 items-center">
          <NButton size="small" dashed @click="importFile">
            {{ t("settings.importFile") }}
          </NButton>
          <span v-if="importedName" class="text-xs text-text-secondary truncate">
            {{ importedName }}
          </span>
          <NButton v-if="importedName" size="small" text type="error" @click="clearImport">
            {{ t("settings.clearImport") }}
          </NButton>
        </div>
      </template>
      <NAlert v-if="testResult" :type="testResult.ok ? 'success' : 'error'" size="small">
        {{ testResult.message }}
      </NAlert>
      <NAlert v-if="error" type="error" size="small">
        {{ error }}
      </NAlert>
      <div class="flex gap-2 justify-end">
        <NButton :loading="testing" @click="handleTest">
          {{ testing ? t("settings.testing") : t("settings.test") }}
        </NButton>
        <NButton @click="emit('close')">{{ t("settings.cancel") }}</NButton>
        <NButton type="primary" @click="save">{{ t("settings.save") }}</NButton>
      </div>
    </div>
  </NModal>
</template>
