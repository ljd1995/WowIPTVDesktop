<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch, type Component } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { Tv, Film, Clapperboard, CalendarRange, Star, History, Clock3, Settings, RefreshCw } from "@lucide/vue";
import { NSelect, useMessage } from "naive-ui";
import { useSourceStore } from "../stores/sourceStore";
import { useSyncStore } from "../stores/syncStore";
import { useLiveStore } from "../stores/liveStore";
import { usePlayerStore } from "../stores/playerStore";
import { useTheme } from "../composables/useTheme";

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

const moviesSeriesRoutes = new Set(["/movies", "/series"]);

async function onSwitch(id: number) {
  switching.value = true;
  try {
    const oldType = sourceStore.activeSource?.type;
    const newType = sourceStore.sources.find((x) => x.id === id)?.type;
    const onMoviesSeries = moviesSeriesRoutes.has(route.path);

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

async function onSync() {
  const a = sourceStore.activeSource;
  if (!a) return;
  try {
    await sync.syncSource(a);
    message.success(t("settings.syncOk"));
  } catch (e) {
    message.error(`${t("settings.syncFail")}: ${e instanceof Error ? e.message : String(e)}`);
  }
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
    <div v-if="!collapsed && sourceStore.sources.length" class="mx-2 mb-1 px-2">
      <div class="flex items-center gap-1.5">
        <NSelect
          size="small"
          class="flex-1 min-w-0"
          :value="sourceStore.activeSource?.id ?? null"
          :options="sourceStore.sources.map((s) => ({ label: s.name, value: s.id }))"
          :disabled="switching || sync.syncing"
          @update:value="(v: number | null) => v != null && v !== sourceStore.activeSource?.id && onSwitch(v)"
        />
        <button
          class="w-8 h-8 rounded-lg flex items-center justify-center text-text-secondary hover:bg-white/10 hover:text-brand-300 transition-colors flex-shrink-0"
          :title="t('settings.sync')"
          :disabled="sync.syncing || !sourceStore.activeSource"
          @click="onSync"
        >
          <RefreshCw :size="14" :class="sync.syncing ? 'animate-spin' : ''" />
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
