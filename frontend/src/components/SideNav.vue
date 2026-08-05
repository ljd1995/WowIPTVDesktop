<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch, type Component } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { Tv, Film, Clapperboard, CalendarRange, Star, History, Clock3, Settings, RefreshCw, ChevronDown, Plus, Check } from "@lucide/vue";
import { NPopover, useMessage } from "naive-ui";
import { useSourceStore } from "../stores/sourceStore";
import { useSyncStore } from "../stores/syncStore";
import { useLiveStore } from "../stores/liveStore";
import { usePlayerStore } from "../stores/playerStore";
import { useTheme } from "../composables/useTheme";
import type { Source } from "../types";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const sourceStore = useSourceStore();
const sync = useSyncStore();
const liveStore = useLiveStore();
const playerStore = usePlayerStore();
const message = useMessage();
const switching = ref(false);
useTheme();

const sourcePopoverOpen = ref(false);
const syncingId = ref<number | null>(null);

const winWidth = ref(window.innerWidth);
function onResize() { winWidth.value = window.innerWidth; }
window.addEventListener("resize", onResize);
onUnmounted(() => window.removeEventListener("resize", onResize));
const collapsed = computed(() => winWidth.value < 1120);

const vip = computed(() => {
  const a = sourceStore.activeSource;
  return a ? sync.userInfo[a.id] : undefined;
});

function fmtExp(exp?: string): string {
  if (!exp) return "—";
  const n = Number(exp);
  if (!Number.isFinite(n)) return exp;
  const ms = n > 99999999999 ? n : n * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return exp;
  return d.toLocaleDateString();
}

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  const a = sourceStore.activeSource;
  if (a) await sync.loadUserInfo(a.id);
});

watch(() => sourceStore.activeSource?.id, (id) => {
  if (id != null) sync.loadUserInfo(id);
});

const items = computed(() => {
  const nav: Array<{ path: string; key: string; icon: Component }> = [
    { path: "/live", key: "live", icon: Tv },
  ];
  if (sourceStore.activeSource?.type !== "m3u") {
    nav.push({ path: "/movies", key: "movies", icon: Film });
    nav.push({ path: "/series", key: "series", icon: Clapperboard });
  }
  nav.push({ path: "/favorites", key: "favorites", icon: Star });
  nav.push({ path: "/history", key: "history", icon: History });
  nav.push({ path: "/recent", key: "recentAdded", icon: Clock3 });
  nav.push({ path: "/epg", key: "epg", icon: CalendarRange });
  return nav;
});

const moviesSeriesRoutes = /^\/(movies|series)(\/|$)/;

async function onSwitch(id: number) {
  if (id === sourceStore.activeSource?.id) return;
  switching.value = true;
  sourcePopoverOpen.value = false;
  try {
    const oldType = sourceStore.activeSource?.type;
    const newType = sourceStore.sources.find((x) => x.id === id)?.type;
    const onMoviesSeries = moviesSeriesRoutes.test(route.path);

    liveStore.reset();
    playerStore.close();

    await sourceStore.switchSource(id);

    if (oldType !== newType && onMoviesSeries) {
      router.push("/live");
    }

    message.success(`${t("settings.switch")} → ${sourceStore.sources.find((x) => x.id === id)?.name ?? ""}`);
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  } finally {
    switching.value = false;
  }
}

async function onSyncSource(src: Source, e: Event) {
  e.stopPropagation();
  syncingId.value = src.id;
  try {
    await sync.syncSource(src);
    message.success(t("settings.syncOk"));
  } catch (e2) {
    message.error(`${t("settings.syncFail")}: ${e2 instanceof Error ? e2.message : String(e2)}`);
  } finally {
    syncingId.value = null;
  }
}

function onAddSource() {
  sourcePopoverOpen.value = false;
  router.push("/settings");
}
</script>

<template>
  <nav class="h-full glass flex flex-col py-4 gap-1 transition-[width] duration-200" :class="collapsed ? 'w-16' : 'w-52'">
    <button
      v-for="item in items"
      :key="item.path"
      class="flex items-center gap-3 mx-2 px-3 h-11 rounded-xl transition-colors"
      :class="[
        collapsed ? 'justify-center' : 'justify-start',
        route.path === item.path
          ? 'bg-brand-500/20 text-brand-400'
          : 'text-text-secondary hover:bg-white/5'
      ]"
      :title="t(`nav.${item.key}`)"
      @click="router.push(item.path)"
    >
      <component :is="item.icon" :size="20" class="flex-shrink-0" />
      <span v-if="!collapsed" class="text-sm truncate">{{ t(`nav.${item.key}`) }}</span>
    </button>
    <div class="flex-1" />
    <div
      v-if="!collapsed && vip"
      class="mx-2 mb-2 p-3 rounded-xl bg-gradient-to-br from-brand-500/15 to-transparent border border-brand-400/20"
    >
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-bold text-brand-300 tracking-wider">VIP</span>
        <span v-if="vip.status" class="text-[10px] font-medium" :class="vip.status === 'Active' ? 'text-green-400' : 'text-red-400'">
          {{ vip.status }}
        </span>
      </div>
      <div class="mt-2 space-y-1 text-[11px]">
        <div class="flex items-center justify-between gap-2">
          <span class="text-text-secondary/70 flex-shrink-0">{{ t("settings.username") }}</span>
          <span class="truncate">{{ vip.username ?? "—" }}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-text-secondary/70 flex-shrink-0">{{ t("settings.expDate") }}</span>
          <span>{{ fmtExp(vip.expDate) }}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-text-secondary/70 flex-shrink-0">{{ t("settings.maxConnections") }}</span>
          <span>{{ vip.maxConnections ?? "—" }}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-text-secondary/70 flex-shrink-0">{{ t("settings.activeCons") }}</span>
          <span>{{ vip.activeCons ?? "—" }}</span>
        </div>
      </div>
    </div>

    <!-- Source Selector -->
    <div v-if="!collapsed && sourceStore.sources.length" class="mx-2 mb-1 px-2">
      <div class="flex items-center gap-1">
        <NPopover
          v-model:show="sourcePopoverOpen"
          trigger="click"
          placement="top"
          :show-arrow="false"
          :style="{ width: '220px' }"
          :delay="50"
          :duration="100"
        >
          <template #trigger>
            <button
              class="flex-1 min-w-0 flex items-center gap-2 px-3 h-8 rounded-lg transition-colors text-left"
              :class="sourcePopoverOpen ? 'bg-white/10 text-text-primary' : 'text-text-secondary hover:bg-white/5'"
              :disabled="switching || sync.syncing"
            >
              <span class="text-sm truncate">{{ sourceStore.activeSource?.name ?? "—" }}</span>
              <span
                v-if="sourceStore.activeSource"
                class="text-[10px] px-1.5 py-0.5 rounded font-medium flex-shrink-0"
                :class="sourceStore.activeSource.type === 'xtream'
                  ? 'bg-blue-500/20 text-blue-300'
                  : 'bg-emerald-500/20 text-emerald-300'"
              >
                {{ sourceStore.activeSource.type === "xtream" ? "XT" : "M3U" }}
              </span>
              <ChevronDown :size="12" class="flex-shrink-0 ml-auto transition-transform" :class="sourcePopoverOpen ? 'rotate-180' : ''" />
            </button>
          </template>
          <div class="py-1">
            <div
              v-for="src in sourceStore.sources"
              :key="src.id"
              class="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left group cursor-pointer"
              :class="src.id === sourceStore.activeSource?.id
                ? 'bg-brand-500/15 text-brand-300'
                : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'"
              @click="onSwitch(src.id)"
            >
              <Check v-if="src.id === sourceStore.activeSource?.id" :size="14" class="flex-shrink-0 text-brand-400" />
              <div v-else class="w-[14px] flex-shrink-0" />
              <div class="flex-1 min-w-0">
                <div class="text-sm truncate">{{ src.name }}</div>
              </div>
              <span
                class="text-[10px] px-1.5 py-0.5 rounded font-medium flex-shrink-0"
                :class="src.type === 'xtream'
                  ? 'bg-blue-500/20 text-blue-400'
                  : 'bg-emerald-500/20 text-emerald-400'"
              >
                {{ src.type === "xtream" ? "XT" : "M3U" }}
              </span>
              <button
                class="w-6 h-6 rounded flex items-center justify-center flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity text-text-secondary hover:text-brand-300"
                :title="t('settings.sync')"
                :disabled="syncingId === src.id"
                @click="onSyncSource(src, $event)"
              >
                <RefreshCw :size="12" :class="syncingId === src.id ? 'animate-spin' : ''" />
              </button>
            </div>
            <div class="my-1 border-t border-white/5" />
            <button
              class="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors text-left text-text-secondary hover:bg-white/5 hover:text-brand-300"
              @click="onAddSource"
            >
              <Plus :size="14" class="flex-shrink-0" />
              <span class="text-sm">{{ t("settings.addSource") }}</span>
            </button>
          </div>
        </NPopover>
        <button
          class="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-text-secondary hover:bg-white/10 hover:text-brand-300 transition-colors"
          :title="t('settings.sync')"
          :disabled="sync.syncing || !sourceStore.activeSource"
          @click="onSyncSource(sourceStore.activeSource!, $event)"
        >
          <RefreshCw :size="14" :class="sync.syncing ? 'animate-spin' : ''" />
        </button>
        <button
          class="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-text-secondary hover:bg-white/10 hover:text-brand-300 transition-colors"
          :title="t('settings.addSource')"
          @click="onAddSource"
        >
          <Plus :size="14" />
        </button>
      </div>
    </div>

    <button
      class="flex items-center gap-3 mx-2 px-3 h-11 rounded-xl transition-colors"
      :class="[
        collapsed ? 'justify-center' : 'justify-start',
        route.path === '/settings'
          ? 'bg-brand-500/20 text-brand-400'
          : 'text-text-secondary hover:bg-white/5'
      ]"
      :title="t('nav.settings')"
      @click="router.push('/settings')"
    >
      <component :is="Settings" :size="20" class="flex-shrink-0" />
      <span v-if="!collapsed" class="text-sm truncate">{{ t("nav.settings") }}</span>
    </button>
  </nav>
</template>
