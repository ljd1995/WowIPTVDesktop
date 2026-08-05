<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { NButton, NInput, NRadioButton, NRadioGroup, NSwitch, useDialog, useMessage } from "naive-ui";
import { AppService, OpenerService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import { useSourceStore } from "../stores/sourceStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useProgressStore } from "../stores/progressStore";
import { accentColors } from "../composables/useTheme";
import { checkForUpdate, GITHUB_REPO } from "../composables/useUpdateCheck";
import SourceList from "../components/settings/SourceList.vue";
import SourceForm from "../components/settings/SourceForm.vue";
import type { Source } from "../types";

const sourceStore = useSourceStore();
const settings = useSettingsStore();
const progress = useProgressStore();
const { t } = useI18n();
const dialog = useDialog();
const message = useMessage();
const showForm = ref(false);
const editing = ref<Source | null>(null);
const tmdbKeyInput = ref(settings.tmdbApiKey);
const uaInput = ref(settings.globalUserAgent);
const version = ref("");
const checking = ref(false);

function saveTmdbKey() {
  settings.setTmdbApiKey(tmdbKeyInput.value.trim());
  message.success(t("settings.tmdbKeySaved"));
}

function saveUserAgent() {
  settings.setGlobalUserAgent(uaInput.value.trim());
  message.success(t("settings.tmdbKeySaved"));
}

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await progress.loadAll();
  AppService.AppVersion().then((v) => (version.value = v)).catch(() => {});
});

async function handleCheckUpdate() {
  checking.value = true;
  try {
    const r = await checkForUpdate();
    if (r.status === "available") {
      dialog.warning({
        title: t("settings.updateAvailable", { version: r.latestVersion }),
        content: `${t("settings.version")} ${r.version} → ${r.latestVersion}`,
        positiveText: t("settings.openDownload"),
        negativeText: t("settings.cancel"),
        onPositiveClick: () => OpenerService.OpenUrl(r.url),
      });
    } else if (r.status === "up-to-date") {
      message.success(t("settings.upToDate"));
    } else {
      message.error(t("settings.checkFailed"));
    }
  } finally {
    checking.value = false;
  }
}

function openAdd() {
  editing.value = null;
  showForm.value = true;
}
function openEdit(s: Source) {
  editing.value = s;
  showForm.value = true;
}

function confirmClear(label: string, fn: () => Promise<void>) {
  dialog.warning({
    title: label,
    content: t("common.empty"),
    positiveText: t("settings.delete"),
    negativeText: t("settings.cancel"),
    onPositiveClick: async () => {
      await fn();
      message.success(t("settings.syncOk"));
    },
  });
}
</script>

<template>
  <div class="h-full overflow-y-auto brand-scroll p-6 space-y-6">
    <section class="glass rounded-2xl p-5">
      <div class="flex items-center mb-3">
        <h2 class="text-lg font-semibold">{{ t("settings.sources") }}</h2>
        <div class="flex-1" />
        <NButton size="small" type="primary" @click="openAdd">
          + {{ t("settings.addSource") }}
        </NButton>
      </div>
      <SourceList @edit="openEdit" />
    </section>

    <section class="glass rounded-2xl p-5">
      <h2 class="text-lg font-semibold mb-3">{{ t("settings.language") }}</h2>
      <NRadioGroup v-model:value="settings.language" @update:value="(v: string) => settings.setLanguage(v as never)">
        <NRadioButton value="system">{{ t("settings.followSystem") }}</NRadioButton>
        <NRadioButton value="zh-CN">{{ t("settings.chinese") }}</NRadioButton>
        <NRadioButton value="en-US">{{ t("settings.english") }}</NRadioButton>
      </NRadioGroup>
    </section>

    <section class="glass rounded-2xl p-5">
      <h2 class="text-lg font-semibold mb-3">{{ t("settings.themeColor") }}</h2>
      <div class="flex gap-2 flex-wrap">
        <button
          v-for="key in ['purple','blue','green','orange','pink','cyan','red','teal','amber','indigo','rose','lime','sky','fuchsia']"
          :key="key"
          class="w-8 h-8 rounded-full"
          :class="settings.themeColor === key ? 'ring-2 ring-white/70 scale-110' : 'opacity-70'"
          :style="{ background: accentColors(key).primary }"
          @click="settings.setThemeColor(key)"
        />
      </div>
    </section>

    <section class="glass rounded-2xl p-5">
      <h2 class="text-lg font-semibold mb-1">{{ t("settings.tmdbKey") }}</h2>
      <p class="text-xs text-text-secondary/70 mb-3">{{ t("settings.tmdbKeyDesc") }}</p>
      <div class="flex gap-2">
        <NInput
          v-model:value="tmdbKeyInput"
          type="password"
          show-password-on="click"
          :placeholder="t('settings.tmdbKey')"
          class="max-w-sm"
        />
        <NButton type="primary" @click="saveTmdbKey">{{ t("settings.save") }}</NButton>
      </div>
    </section>

    <section class="glass rounded-2xl p-5">
      <h2 class="text-lg font-semibold mb-1">{{ t("settings.userAgent") }}</h2>
      <p class="text-xs text-text-secondary/70 mb-3">{{ t("settings.userAgentDesc") }}</p>
      <div class="flex gap-2">
        <NInput
          v-model:value="uaInput"
          :placeholder="settings.globalUserAgent"
          class="max-w-full"
        />
        <NButton type="primary" @click="saveUserAgent">{{ t("settings.save") }}</NButton>
      </div>
    </section>

    <section class="glass rounded-2xl p-5">
      <h2 class="text-lg font-semibold mb-3">{{ t("settings.data") }}</h2>
      <div class="flex gap-2 flex-wrap">
        <NButton quaternary @click="confirmClear(t('settings.clearFavorites'), progress.clearFavorites)">
          {{ t("settings.clearFavorites") }}
        </NButton>
        <NButton quaternary @click="confirmClear(t('settings.clearHistory'), progress.clearHistory)">
          {{ t("settings.clearHistory") }}
        </NButton>
        <NButton quaternary @click="confirmClear(t('settings.clearProgress'), progress.clearProgress)">
          {{ t("settings.clearProgress") }}
        </NButton>
      </div>
    </section>

    <section class="glass rounded-2xl p-5">
      <h2 class="text-lg font-semibold mb-3">{{ t("settings.about") }}</h2>
      <div class="space-y-3 text-sm">
        <div class="flex items-center justify-between">
          <span class="text-text-secondary">{{ t("settings.version") }}</span>
          <span>{{ version || "—" }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-text-secondary">{{ t("settings.autoUpdate") }}</span>
          <NSwitch
            :value="settings.autoCheckUpdate"
            @update:value="(v: boolean) => settings.setAutoCheckUpdate(v)"
          />
        </div>
        <p class="text-xs text-text-secondary/70">{{ t("settings.autoUpdateDesc") }}</p>
        <div class="flex gap-2">
          <NButton size="small" :loading="checking" @click="handleCheckUpdate">
            {{ t("settings.checkUpdate") }}
          </NButton>
          <NButton size="small" quaternary @click="OpenerService.OpenUrl(`https://github.com/${GITHUB_REPO}`)">
            {{ t("settings.github") }}
          </NButton>
        </div>
      </div>
    </section>

    <SourceForm v-if="showForm" :source="editing" @close="showForm = false" />
  </div>
</template>
