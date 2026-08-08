<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { NButton } from "naive-ui";
import { useSourceStore } from "../../stores/sourceStore";
import { useSyncStore } from "../../stores/syncStore";
import { useToast } from "../../composables/useToast";
import type { Source } from "../../types";

const sourceStore = useSourceStore();
const sync = useSyncStore();
const { t } = useI18n();
const toast = useToast();
const emit = defineEmits<{ (e: "edit", s: Source): void }>();

const syncingIds = ref(new Set<number>());

async function switchTo(s: Source) {
  await sourceStore.switchSource(s.id);
  window.dispatchEvent(new CustomEvent("source-switched"));
  sync.syncSource(s).catch(() => {});
}

async function syncSource(s: Source) {
  syncingIds.value.add(s.id);
  try {
    await sync.syncSource(s);
    toast.show(t("settings.syncOk"), "success");
  } catch (e) {
    toast.show(e instanceof Error ? e.message : t("settings.syncFail"), "error");
  } finally {
    syncingIds.value.delete(s.id);
  }
}
</script>

<template>
  <div class="space-y-2">
    <div
      v-for="s in sourceStore.sources"
      :key="s.id"
      class="flex items-center gap-3 px-3 py-2 rounded-xl bg-white/5"
      :class="s.isActive ? 'ring-1 ring-brand-500/50' : ''"
    >
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2">
          <span class="font-medium truncate">{{ s.name }}</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-text-secondary uppercase">
            {{ s.type }}
          </span>
          <span v-if="s.isActive" class="text-[10px] px-1.5 py-0.5 rounded bg-brand-500/30 text-brand-300">
            {{ t("settings.active") }}
          </span>
        </div>
        <div class="text-xs text-text-secondary/70 truncate">{{ s.serverUrl }}</div>
      </div>
      <NButton size="small" :loading="syncingIds.has(s.id)" @click="syncSource(s)">
        {{ syncingIds.has(s.id) ? t("settings.syncing") : t("settings.sync") }}
      </NButton>
      <NButton size="small" type="primary" quaternary @click="switchTo(s)">
        {{ t("settings.switch") }}
      </NButton>
      <NButton size="small" quaternary @click="emit('edit', s)">
        {{ t("settings.editSource") }}
      </NButton>
      <NButton size="small" type="error" quaternary @click="sourceStore.removeSource(s.id)">
        {{ t("settings.delete") }}
      </NButton>
    </div>
  </div>
</template>
