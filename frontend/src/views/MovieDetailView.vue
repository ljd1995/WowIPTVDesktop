<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { NButton, NSkeleton, NTag, useMessage } from "naive-ui";
import { ArrowLeft, Link, Play, RotateCcw, Star } from "@lucide/vue";
import { useVodStore } from "../stores/vodStore";
import { useSourceStore } from "../stores/sourceStore";
import { useProgressStore } from "../stores/progressStore";
import { useSettingsStore } from "../stores/settingsStore";
import { usePlayerStore } from "../stores/playerStore";
import { streamUrl } from "../api/streamUrl";
import { proxyImageUrl } from "../api/proxyImage";
import { useProxyImage } from "../composables/useProxyImage";
import { useTmdb } from "../composables/useTmdb";
import ArtPlayerView from "../components/ArtPlayerView.vue";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const message = useMessage();
const vod = useVodStore();
const sourceStore = useSourceStore();
const progress = useProgressStore();
const settings = useSettingsStore();
const player = usePlayerStore();
const playing = ref(false);
const startAt = ref(0);
const lastSavePos = ref(0);
const lastDur = ref(0);
const loadError = ref(false);

const id = Number(route.params.id);
const active = computed(() => sourceStore.activeSource);
const movie = computed(() => vod.detail?.info);
const movieData = computed(() => vod.detail?.movieData);
const url = computed(() =>
  active.value ? streamUrl(active.value, "vod", String(id), movieData.value?.containerExtension ?? "mp4") : ""
);
const coverUrl = useProxyImage(() => movie.value?.movieImage);
const tmdb = useTmdb();
const peopleImages = ref<Record<string, string>>({});
const peopleLoading = ref(false);

const directorNames = computed(() =>
  (movie.value?.director ?? "").split(",").map((n) => n.trim()).filter(Boolean).slice(0, 4)
);
const castNames = computed(() =>
  (movie.value?.cast ?? "").split(",").map((n) => n.trim()).filter(Boolean).slice(0, 10)
);
const peopleNames = computed(() => [...new Set([...directorNames.value, ...castNames.value])]);

const isFav = computed(() =>
  active.value ? progress.favoriteVods.some((f) => f.vodId === id && f.sourceId === active.value?.id) : false
);

async function toggleFav() {
  const a = active.value;
  if (!a) return;
  await progress.toggleFavoriteVod({
    vodId: id, sourceId: a.id, name: movie.value?.name ?? "",
    iconUrl: movie.value?.movieImage,
    categoryId: movieData.value?.categoryId ? Number(movieData.value.categoryId) : undefined,
  });
}

watch([peopleNames, () => settings.tmdbApiKey], async () => {
  const key = settings.tmdbApiKey.trim();
  if (!key || peopleNames.value.length === 0) { peopleImages.value = {}; return; }
  if (peopleLoading.value) return;
  peopleLoading.value = true;
  try {
    const map = await tmdb.fetchPeopleImages(movie.value?.name, movie.value?.releasedate, peopleNames.value, key);
    peopleImages.value = Object.fromEntries(map);
  } finally {
    peopleLoading.value = false;
  }
}, { immediate: true });

const related = computed(() => {
  const catId = movieData.value?.categoryId;
  return vod.items
    .filter((m) => m.streamId !== id && (catId == null || String(m.categoryId) === String(catId)))
    .slice(0, 20);
});

const relatedImg = ref<Record<number, string | null>>({});
watch(related, (list) => {
  list.forEach((m) => {
    if (m.streamIcon && relatedImg.value[m.streamId] === undefined) {
      proxyImageUrl(m.streamIcon).then((u) => { relatedImg.value[m.streamId] = u; });
    }
  });
}, { immediate: true });

const genreTags = computed(() =>
  (movie.value?.genre ?? "").split(",").map((g) => g.trim()).filter(Boolean)
);

onMounted(async () => {
  if (!sourceStore.loaded) await sourceStore.loadSources();
  await progress.loadAll();
  await loadDetail();
});

async function loadDetail() {
  loadError.value = false;
  vod.detail = null;
  try {
    await vod.loadDetail(id);
  } catch {
    loadError.value = true;
  }
}

const saved = computed(() =>
  progress.progressList.find((p) => p.contentId === `vod_${id}` && p.sourceId === active.value?.id)
);
const continuePos = computed(() => {
  const s = saved.value;
  return s && s.duration > 0 ? s.position / s.duration : 0;
});

function saveAt(p: number, d: number, force = false) {
  lastDur.value = d > 0 ? d : lastDur.value;
  if (!force && Math.abs(p - lastSavePos.value) <= 10) return;
  lastSavePos.value = p;
  progress.saveProgress({
    contentId: `vod_${id}`, sourceId: active.value?.id ?? 0, contentType: "vod",
    name: movie.value?.name ?? "", icon: movie.value?.movieImage,
    position: Math.floor(p), duration: Math.floor(lastDur.value),
  });
}

function startPlay(at = 0) {
  startAt.value = at;
  playing.value = true;
  if (url.value) {
    player.play({ url: url.value, type: "vod", title: movie.value?.name });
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
</script>

<template>
  <div class="h-full flex flex-col bg-bg overflow-hidden">
    <div v-if="loadError" class="flex-1 flex flex-col items-center justify-center gap-4">
      <p class="text-text-secondary text-sm">{{ t("err.loadFailed") }}</p>
      <NButton type="primary" @click="loadDetail">{{ t("common.retry") }}</NButton>
    </div>

    <template v-else-if="vod.detailLoading && !movie">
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
              <h1 class="text-2xl font-bold drop-shadow-lg truncate">{{ movie?.name || movieData?.name }}</h1>
              <button
                class="w-9 h-9 rounded-full bg-black/40 flex items-center justify-center hover:bg-black/60 transition-colors flex-shrink-0 cursor-pointer"
                :title="t('favorites.toggle')"
                @click="toggleFav"
              >
                <Star :size="16" :fill="isFav ? 'currentColor' : 'none'" :class="isFav ? 'text-yellow-400' : 'text-white/80'" />
              </button>
            </div>
            <div class="flex items-center gap-3 mt-1.5 flex-wrap">
              <span v-if="movie?.rating" class="text-yellow-400 font-medium">★ {{ movie.rating }}</span>
              <span v-if="movie?.releasedate" class="text-text-secondary text-sm">{{ movie.releasedate }}</span>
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
          :key="`${url}-${startAt}`"
          :url="url"
          type="vod"
          :title="movie?.name"
          :default-speed="settings.defaultSpeed"
          :start-time="startAt || undefined"
          @timeupdate="(p, d) => saveAt(p, d)"
          @ended="() => saveAt(lastDur, 0, true)"
        />
        <div v-else class="absolute inset-0 group cursor-pointer" @click="startPlay(0)">
          <img v-if="coverUrl" :src="coverUrl" class="w-full h-full object-cover blur-sm scale-105 opacity-50 group-hover:opacity-35 transition-opacity" />
          <div class="absolute inset-0 bg-gradient-to-t from-bg via-transparent to-black/40" />
          <div class="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <span class="w-20 h-20 rounded-full bg-brand-500/90 flex items-center justify-center text-white shadow-2xl transition-transform group-hover:scale-110">
              <Play :size="32" class="ml-1" />
            </span>
          </div>
        </div>
      </div>

      <div class="flex-1 min-h-0 flex p-6 gap-6">
        <div class="w-60 aspect-[2/3] flex-shrink-0 bg-surface-variant rounded-xl overflow-hidden">
          <img v-if="coverUrl" :src="coverUrl" class="w-full h-full object-cover" />
          <div v-else class="w-full h-full flex items-center justify-center text-text-secondary/40 text-4xl">🎬</div>
        </div>
        <div class="flex-1 min-w-0 min-h-0 overflow-y-auto brand-scroll pr-2 flex flex-col gap-4">
          <div class="flex gap-6">
            <div class="flex-1 min-w-0">
              <p v-if="movie?.plot" class="text-base text-text-secondary leading-relaxed">{{ movie.plot }}</p>
              <p v-else class="text-base text-text-secondary/50">{{ t("detail.noPlot") }}</p>
            </div>
            <div class="flex-1 min-w-0 flex flex-col gap-5">
              <div v-if="directorNames.length">
                <div class="text-xs text-text-secondary mb-2">{{ t("detail.director") }}</div>
                <div class="flex gap-2 flex-wrap">
                  <div
                    v-for="name in directorNames"
                    :key="name"
                    class="flex flex-col items-center gap-1 w-14"
                  >
                    <span class="w-11 h-11 rounded-full bg-surface-variant overflow-hidden flex-shrink-0">
                      <img v-if="peopleImages[name]" :src="peopleImages[name]" class="w-full h-full object-cover" loading="lazy" />
                      <span v-else class="w-full h-full flex items-center justify-center text-text-secondary/50 text-sm">{{ name[0] }}</span>
                    </span>
                    <span class="text-[10px] text-text-secondary line-clamp-3 w-full text-center leading-tight">{{ name }}</span>
                  </div>
                </div>
              </div>
              <div v-if="castNames.length">
                <div class="text-xs text-text-secondary mb-2">{{ t("detail.cast") }}</div>
                <div class="flex gap-2 flex-wrap">
                  <div
                    v-for="name in castNames"
                    :key="name"
                    class="flex flex-col items-center gap-1 w-14"
                  >
                    <span class="w-11 h-11 rounded-full bg-surface-variant overflow-hidden flex-shrink-0">
                      <img v-if="peopleImages[name]" :src="peopleImages[name]" class="w-full h-full object-cover" loading="lazy" />
                      <span v-else class="w-full h-full flex items-center justify-center text-text-secondary/50 text-sm">{{ name[0] }}</span>
                    </span>
                    <span class="text-[10px] text-text-secondary line-clamp-3 w-full text-center leading-tight">{{ name }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="flex gap-3 mt-auto flex-shrink-0">
            <NButton type="primary" size="large" @click="startPlay(0)">
              <template #icon><Play :size="16" /></template>
              {{ saved ? t("movies.watchAgain") : t("movies.play") }}
            </NButton>
            <NButton v-if="continuePos > 0 && continuePos < 0.95" size="large" @click="startPlay(saved?.position ?? 0)">
              <template #icon><RotateCcw :size="16" /></template>
              {{ t("movies.continue") }} ({{ Math.round(continuePos * 100) }}%)
            </NButton>
          </div>
          <div v-if="related.length" class="flex-shrink-0">
            <h2 class="text-base font-semibold mb-3">{{ t("home.recent") }}</h2>
            <div class="overflow-x-auto overflow-y-hidden brand-scroll pb-1">
              <div class="flex gap-3">
                <button
                  v-for="m in related"
                  :key="m.streamId"
                  class="w-32 flex-shrink-0 text-left group/card"
                  @click="router.push(`/movies/${m.streamId}`)"
                >
                  <span class="block aspect-[2/3] rounded-xl overflow-hidden bg-surface-variant group-hover/card:ring-2 ring-brand-500 transition-all">
                    <img v-if="relatedImg[m.streamId]" :src="relatedImg[m.streamId] ?? undefined" class="w-full h-full object-cover" loading="lazy" />
                  </span>
                  <span class="block text-xs truncate mt-1.5">{{ m.name }}</span>
                  <span v-if="m.rating" class="block text-[11px] text-yellow-400">★ {{ m.rating }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
