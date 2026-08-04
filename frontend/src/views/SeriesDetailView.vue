<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { NButton, NSkeleton, NTag, useMessage } from "naive-ui";
import { ArrowLeft, Link, Play, Star } from "@lucide/vue";
import { useSeriesStore } from "../stores/seriesStore";
import { useSourceStore } from "../stores/sourceStore";
import { useProgressStore } from "../stores/progressStore";
import { useSettingsStore } from "../stores/settingsStore";
import { usePlayerStore } from "../stores/playerStore";
import { streamUrl } from "../api/streamUrl";
import { proxyImageUrlQueued } from "../api/proxyImage";
import { useProxyImage } from "../composables/useProxyImage";
import { useTmdb } from "../composables/useTmdb";
import ArtPlayerView from "../components/ArtPlayerView.vue";
import type { Episode } from "../types";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const message = useMessage();
const series = useSeriesStore();
const sourceStore = useSourceStore();
const progress = useProgressStore();
const settings = useSettingsStore();
const player = usePlayerStore();
const activeSeason = ref<number | null>(null);
const playing = ref(false);
const startAt = ref(0);
const loadError = ref(false);
const currentEpisode = ref<{ id: string; title: string } | null>(null);
const lastSavePos = ref(0);
const lastDur = ref(0);

const id = Number(route.params.id);
const active = computed(() => sourceStore.activeSource);
const info = computed(() => series.detail?.info);
const seasons = computed(() => series.detail?.seasons ?? []);
const episodes = computed(() => series.detail?.episodes ?? {});

const displayedSeason = computed(() =>
  activeSeason.value ?? (seasons.value[0]?.seasonNumber ?? null)
);
const currentEpisodes = computed(() =>
  displayedSeason.value != null ? (episodes.value[displayedSeason.value] ?? []) : []
);

const url = computed(() => {
  if (!active.value || !currentEpisode.value) return "";
  return streamUrl(active.value, "series", currentEpisode.value.id,
    currentEpisodes.value.find((e) => e.id === currentEpisode.value!.id)?.containerExtension ?? "mp4");
});
const coverUrl = useProxyImage(() => info.value?.cover);
const tmdb = useTmdb();
const peopleImages = ref<Record<string, string>>({});
const peopleLoading = ref(false);

const directorNames = computed(() =>
  (info.value?.director ?? "").split(",").map((n) => n.trim()).filter(Boolean).slice(0, 4)
);
const castNames = computed(() =>
  (info.value?.cast ?? "").split(",").map((n) => n.trim()).filter(Boolean).slice(0, 10)
);
const peopleNames = computed(() => [...new Set([...directorNames.value, ...castNames.value])]);
const peopleRow = computed(() => [
  ...directorNames.value.map((n) => ({ name: n, group: "d" as const })),
  ...castNames.value.map((n) => ({ name: n, group: "c" as const })),
]);

watch([peopleNames, () => settings.tmdbApiKey], async () => {
  const key = settings.tmdbApiKey.trim();
  if (!key || peopleNames.value.length === 0) { peopleImages.value = {}; return; }
  if (peopleLoading.value) return;
  peopleLoading.value = true;
  try {
    const map = await tmdb.fetchPeopleImages(info.value?.name, info.value?.releaseDate, peopleNames.value, key);
    peopleImages.value = Object.fromEntries(map);
  } finally {
    peopleLoading.value = false;
  }
}, { immediate: true });

const genreTags = computed(() =>
  (info.value?.genre ?? "").split(",").map((g) => g.trim()).filter(Boolean)
);

const related = computed(() => {
  const catId = info.value?.categoryId;
  return series.items
    .filter((s) => s.seriesId !== id && (catId == null || String(s.categoryId) === String(catId)))
    .slice(0, 20);
});

const relatedImg = ref<Record<number, string | null>>({});
watch(related, (list) => {
  list.forEach((s) => {
    if (s.cover && relatedImg.value[s.seriesId] === undefined) {
      proxyImageUrlQueued(s.cover).then((u) => { relatedImg.value[s.seriesId] = u; });
    }
  });
}, { immediate: true });

const isFav = computed(() =>
  active.value ? progress.favoriteSeries.some((f) => f.seriesId === id && f.sourceId === active.value?.id) : false
);

async function toggleFav() {
  const a = active.value;
  if (!a) return;
  await progress.toggleFavoriteSeries({
    seriesId: id, sourceId: a.id, name: info.value?.name ?? "",
    coverUrl: info.value?.cover, categoryId: info.value?.categoryId ? Number(info.value.categoryId) : undefined,
  });
}

function episodePosition(ep: Episode) {
  const s = progress.progressList.find((p) =>
    p.contentId === `series_${ep.id}` && p.sourceId === active.value?.id
  );
  return s && s.duration > 0 ? s.position / s.duration : 0;
}

function episodePlayed(ep: Episode): boolean {
  return progress.progressList.some((p) =>
    p.contentId === `series_${ep.id}` && p.sourceId === active.value?.id
  );
}

function episodeSavedPos(ep: Episode): number | undefined {
  const s = progress.progressList.find((p) =>
    p.contentId === `series_${ep.id}` && p.sourceId === active.value?.id
  );
  if (!s || s.duration <= 0) return undefined;
  const r = s.position / s.duration;
  return r > 0 && r < 0.95 ? s.position : undefined;
}

function saveAt(p: number, d: number, force = false) {
  lastDur.value = d > 0 ? d : lastDur.value;
  if (!force && Math.abs(p - lastSavePos.value) <= 10) return;
  lastSavePos.value = p;
  progress.saveProgress({
    contentId: `series_${currentEpisode.value?.id}`, sourceId: active.value?.id ?? 0, contentType: "series",
    name: `${info.value?.name} · ${currentEpisode.value?.title}`, icon: info.value?.cover,
    position: Math.floor(p), duration: Math.floor(lastDur.value),
  });
}

function playEpisode(ep: Episode, startTime = 0) {
  currentEpisode.value = { id: ep.id, title: ep.title ?? "" };
  startAt.value = startTime;
  lastSavePos.value = 0;
  lastDur.value = 0;
  playing.value = true;
  if (url.value) {
    player.play({ url: url.value, type: "series", title: ep.title ?? "", seriesId: id });
  }
}

async function copyUrl() {
  if (!url.value) return;
  try {
    await navigator.clipboard.writeText(url.value);
    message.success(t("common.copied"));
  } catch {
    message.error(t("common.copyFail"));
  }
}

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await progress.loadAll();
  await loadDetail();
});

async function loadDetail() {
  loadError.value = false;
  series.detail = null;
  try {
    await series.loadDetail(id);
  } catch {
    loadError.value = true;
  }
}

function onEnded() {
  saveAt(lastDur.value, 0, true);
  if (!settings.autoplayNext) {
    playing.value = false;
    return;
  }
  const list = currentEpisodes.value;
  const idx = list.findIndex((e) => e.id === currentEpisode.value?.id);
  const next = list[idx + 1];
  if (next) playEpisode(next);
  else playing.value = false;
}
</script>

<template>
  <div class="h-full flex flex-col bg-bg overflow-hidden">
    <div v-if="loadError" class="flex-1 flex flex-col items-center justify-center gap-4">
      <p class="text-text-secondary text-sm">{{ t("err.loadFailed") }}</p>
      <NButton type="primary" @click="loadDetail">{{ t("common.retry") }}</NButton>
    </div>

    <template v-else-if="series.detailLoading && !info">
      <div class="h-[55%] bg-surface-variant/60 animate-pulse" />
      <div class="flex-1 flex p-6 gap-6">
        <div class="w-40 aspect-[2/3] rounded-2xl bg-surface-variant/60 animate-pulse flex-shrink-0" />
        <div class="flex-1 space-y-3 pt-2">
          <NSkeleton text :repeat="2" :width="300" />
          <NSkeleton text :repeat="4" :width="'60%'" />
        </div>
      </div>
    </template>

    <template v-else>
      <div class="h-[55%] min-h-0 relative bg-black flex-shrink-0 overflow-hidden">
        <div class="absolute top-4 left-4 right-4 z-20 flex items-center gap-3">
          <button
            class="w-9 h-9 rounded-full bg-black/40 flex items-center justify-center hover:bg-black/60 transition-colors flex-shrink-0 cursor-pointer"
            :title="t('common.back')"
            @click="router.back()"
          >
            <ArrowLeft :size="18" />
          </button>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-3 max-w-full">
              <h1 class="text-2xl font-bold drop-shadow-lg truncate">{{ info?.name }}</h1>
              <button
                class="w-9 h-9 rounded-full bg-black/40 flex items-center justify-center hover:bg-black/60 transition-colors flex-shrink-0 cursor-pointer"
                :title="t('favorites.toggle')"
                @click="toggleFav"
              >
                <Star :size="16" :fill="isFav ? 'currentColor' : 'none'" :class="isFav ? 'text-yellow-400' : 'text-white/80'" />
              </button>
            </div>
            <div class="flex items-center gap-3 mt-1.5 flex-wrap">
              <span v-if="info?.rating" class="text-yellow-400 font-medium">★ {{ info.rating }}</span>
              <span v-if="info?.releaseDate" class="text-text-secondary text-sm">{{ info.releaseDate }}</span>
              <div v-if="genreTags.length" class="flex items-center gap-2 flex-wrap">
                <NTag v-for="g in genreTags" :key="g" size="small" round :bordered="false" class="!mr-0">{{ g }}</NTag>
              </div>
            </div>
          </div>
          <button
            class="w-9 h-9 rounded-full bg-black/40 flex items-center justify-center hover:bg-black/60 transition-colors flex-shrink-0 cursor-pointer"
            :title="t('common.copyUrl')"
            :disabled="!url"
            @click="copyUrl"
          >
            <Link :size="16" />
          </button>
        </div>
        <ArtPlayerView
          v-if="playing && url"
          :key="`${url}-${currentEpisode?.id}-${startAt}`"
          :url="url"
          type="series"
          :title="currentEpisode?.title"
          :default-speed="settings.defaultSpeed"
          :start-time="startAt || undefined"
          @timeupdate="(p, d) => saveAt(p, d)"
          @ended="onEnded"
        />
        <div v-else class="absolute inset-0 group cursor-pointer" @click="playEpisode(currentEpisodes[0])">
          <img v-if="coverUrl" :src="coverUrl" class="w-full h-full object-cover blur-sm scale-105 opacity-50 group-hover:opacity-35 transition-opacity" />
          <div class="absolute inset-0 bg-gradient-to-t from-bg via-transparent to-black/40" />
          <div class="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <span class="w-20 h-20 rounded-full bg-brand-500/90 flex items-center justify-center text-white shadow-2xl transition-transform group-hover:scale-110">
              <Play :size="32" class="ml-1" />
            </span>
          </div>
        </div>
      </div>

<div class="flex-1 min-h-0 flex flex-col p-6 gap-6">
        <div class="flex-1 min-h-0 flex gap-6">
          <div class="w-60 aspect-[2/3] flex-shrink-0 bg-surface-variant rounded-xl overflow-hidden">
            <img v-if="coverUrl" :src="coverUrl" class="w-full h-full object-cover" />
            <div v-else class="w-full h-full flex items-center justify-center text-text-secondary/40 text-4xl">🎬</div>
          </div>
          <div class="flex-1 min-w-0 flex flex-col gap-4 min-h-0 overflow-y-auto brand-scroll pr-1">
            <div class="min-h-[360px] flex-1 flex gap-6">
              <div class="flex-1 min-w-0 flex flex-col gap-6 min-h-0">
                <div class="flex-[6] min-h-0 overflow-y-auto brand-scroll pr-1">
                  <p v-if="info?.plot" class="text-base text-text-secondary leading-relaxed">{{ info.plot }}</p>
                  <p v-else class="text-base text-text-secondary/50">{{ t("detail.noPlot") }}</p>
                </div>
                <div class="flex-[4] min-h-0 overflow-y-auto brand-scroll pr-1">
                  <div v-if="peopleRow.length" class="flex flex-wrap gap-x-3 gap-y-4 content-start">
                    <div
                      v-for="(n, i) in directorNames"
                      :key="`d-${n}`"
                      class="flex flex-col items-center gap-1 w-14"
                    >
                      <span class="text-xs text-text-secondary h-4 leading-4">{{ i === 0 ? t("detail.director") : "" }}</span>
                      <span class="w-11 h-11 rounded-full bg-surface-variant overflow-hidden flex-shrink-0">
                        <img v-if="peopleImages[n]" :src="peopleImages[n]" class="w-full h-full object-cover" loading="lazy" />
                        <span v-else class="w-full h-full flex items-center justify-center text-text-secondary/50 text-sm">{{ n[0] }}</span>
                      </span>
                      <span class="text-[10px] text-text-secondary line-clamp-3 w-full text-center leading-tight">{{ n }}</span>
                    </div>
                    <div v-if="directorNames.length && castNames.length" class="w-14 flex-shrink-0" />
                    <div
                      v-for="(n, i) in castNames"
                      :key="`c-${n}`"
                      class="flex flex-col items-center gap-1 w-14"
                    >
                      <span class="text-xs text-text-secondary h-4 leading-4">{{ i === 0 ? t("detail.cast") : "" }}</span>
                      <span class="w-11 h-11 rounded-full bg-surface-variant overflow-hidden flex-shrink-0">
                        <img v-if="peopleImages[n]" :src="peopleImages[n]" class="w-full h-full object-cover" loading="lazy" />
                        <span v-else class="w-full h-full flex items-center justify-center text-text-secondary/50 text-sm">{{ n[0] }}</span>
                      </span>
                      <span class="text-[10px] text-text-secondary line-clamp-3 w-full text-center leading-tight">{{ n }}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div class="flex-1 min-w-0 flex flex-col gap-4 min-h-0">
                <div class="flex gap-2 flex-wrap flex-shrink-0">
                  <button
                    v-for="s in seasons"
                    :key="s.seasonNumber"
                    class="px-3.5 h-8 rounded-lg text-xs font-medium border transition-colors"
                    :class="displayedSeason === s.seasonNumber
                      ? 'bg-brand-500/20 text-brand-300 border-brand-400/40'
                      : 'bg-white/[0.03] text-text-secondary border-white/10 hover:bg-white/[0.06]'"
                    @click="activeSeason = s.seasonNumber"
                  >
                    {{ t("series.seasonLabel", { n: s.seasonNumber }) }}
                  </button>
                </div>
                <div class="flex-1 min-h-0 overflow-y-auto brand-scroll pr-1">
                  <div class="space-y-2">
                    <div
                      v-for="ep in currentEpisodes"
                      :key="ep.id"
                      class="flex items-center gap-4 px-4 py-3 rounded-xl bg-white/[0.03] border border-white/5 hover:bg-white/[0.06] transition-colors"
                      :class="currentEpisode?.id === ep.id ? 'border-brand-400/40 bg-brand-500/10' : ''"
                    >
                      <span class="w-12 h-12 rounded-xl bg-surface-variant border border-white/5 flex items-center justify-center text-brand-300 font-bold text-sm flex-shrink-0">
                        E{{ ep.episodeNum }}
                      </span>
                      <div class="flex-1 min-w-0">
                        <div class="text-sm truncate">{{ ep.title }}</div>
                        <div v-if="episodePosition(ep) > 0" class="mt-1.5 h-1 bg-black/40 rounded overflow-hidden w-40 max-w-full">
                          <div class="h-full bg-brand-500 rounded" :style="{ width: `${Math.min(episodePosition(ep) * 100, 100)}%` }" />
                        </div>
                      </div>
                      <div class="flex gap-2 flex-shrink-0">
                        <NButton
                          v-if="episodeSavedPos(ep) !== undefined"
                          size="small"
                          type="primary"
                          @click="playEpisode(ep, episodeSavedPos(ep))"
                        >
                          {{ t("series.continue") }}
                        </NButton>
                        <NButton size="small" @click="playEpisode(ep)">
                          <template #icon><Play :size="14" /></template>
                          {{ episodePlayed(ep) ? t("series.watchAgain") : t("series.play") }}
                        </NButton>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="related.length" class="flex-shrink-0">
              <h2 class="text-base font-semibold mb-3">{{ t("home.recent") }}</h2>
              <div class="overflow-x-auto overflow-y-hidden brand-scroll pb-1">
                <div class="flex gap-3">
                  <button
                    v-for="m in related"
                    :key="m.seriesId"
                    class="w-32 flex-shrink-0 text-left group/card"
                    @click="router.push(`/series/${m.seriesId}`)"
                  >
                    <span class="block aspect-[2/3] rounded-xl overflow-hidden bg-surface-variant group-hover/card:ring-2 ring-brand-500 transition-all">
                      <img v-if="relatedImg[m.seriesId]" :src="relatedImg[m.seriesId] ?? undefined" class="w-full h-full object-cover" loading="lazy" />
                    </span>
                    <span class="block text-xs truncate mt-1.5">{{ m.name }}</span>
                    <span v-if="m.rating" class="block text-[11px] text-yellow-400">★ {{ m.rating }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
