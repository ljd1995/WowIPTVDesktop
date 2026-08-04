<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ComponentPublicInstance } from "vue";
import { useI18n } from "vue-i18n";
import { proxyImageUrlQueued } from "../../api/proxyImage";
import { useProgressStore } from "../../stores/progressStore";
import { useSourceStore } from "../../stores/sourceStore";
import { useLiveStore } from "../../stores/liveStore";
import type { EpgEntry, LiveStream } from "../../types";

const props = defineProps<{
  streams: LiveStream[];
  selectedId: number | null;
  epgMap: Record<number, EpgEntry[]>;
  total: number;
  epgEnabled?: boolean;
}>();
const emit = defineEmits<{ (e: "select", id: number): void }>();
const { t } = useI18n();

const progress = useProgressStore();
const sourceStore = useSourceStore();
const live = useLiveStore();
const imgUrls = ref<Record<number, string | null>>({});
const favs = ref<Set<number>>(new Set());
const scrollEl = ref<HTMLDivElement | null>(null);
const requested = new Set<number>();
const observedIds = new Set<number>();
let observer: IntersectionObserver | null = null;

watch(() => props.epgEnabled, (on) => {
  if (on) {
    for (const id of observedIds) {
      live.enqueueEpgFetch(id);
    }
  }
});

onMounted(() => {
  progress.loadAll().then(() => {
    favs.value = new Set(progress.favoriteStreams.map((f) => f.streamId));
  });
  observer = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const id = Number((en.target as HTMLElement).dataset.streamId);
        observer?.unobserve(en.target);
        observedIds.add(id);
        requestIcon(id);
        if (props.epgEnabled) {
          live.enqueueEpgFetch(id);
        }
      }
    },
    { root: scrollEl.value, rootMargin: "300px 0px" }
  );
});

onBeforeUnmount(() => observer?.disconnect());

function setRowRef(el: Element | ComponentPublicInstance | null, streamId: number) {
  const node = el instanceof Element ? el : el?.$el;
  if (node instanceof Element && observer && !requested.has(streamId)) {
    observer.observe(node);
  }
}

function requestIcon(streamId: number) {
  if (requested.has(streamId)) return;
  requested.add(streamId);
  const s = props.streams.find((x) => x.streamId === streamId);
  if (!s?.streamIcon) return;
  proxyImageUrlQueued(s.streamIcon).then((u) => { imgUrls.value[streamId] = u; });
}

async function toggleFav(s: LiveStream) {
  const a = sourceStore.activeSource;
  if (!a) return;
  const now = await progress.toggleFavoriteStream({
    streamId: s.streamId, sourceId: a.id, name: s.name, iconUrl: s.streamIcon,
    categoryId: s.categoryId ? Number(s.categoryId) : undefined,
  });
  if (now) favs.value.add(s.streamId); else favs.value.delete(s.streamId);
}

const now = computed(() => Date.now() / 1000);

function currentTitle(streamId: number): string | undefined {
  const list = props.epgMap[streamId];
  if (!list) return undefined;
  const cur = list.find((e) =>
    (e.startTimestamp ?? 0) <= now.value && (e.stopTimestamp ?? now.value) >= now.value
  );
  return cur?.title;
}
</script>

<template>
  <div class="flex-1 min-h-0 flex flex-col">
    <div ref="scrollEl" class="flex-1 overflow-y-auto brand-scroll p-2">
      <button
        v-for="(s, idx) in streams"
        :key="s.streamId"
        :ref="(el) => setRowRef(el, s.streamId)"
        :data-stream-id="s.streamId"
        class="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors"
        :class="selectedId === s.streamId ? 'bg-brand-500/20' : 'hover:bg-white/5'"
        @click="emit('select', s.streamId)"
      >
        <span class="flex items-center gap-1.5 flex-shrink-0">
          <span class="w-8 h-8 rounded bg-surface-variant flex-shrink-0 flex items-center justify-center overflow-hidden">
            <img v-if="imgUrls[s.streamId]" :src="imgUrls[s.streamId] ?? undefined" class="w-full h-full object-cover" loading="lazy" />
            <span v-else class="text-xs font-bold text-brand-300 uppercase">{{ s.name.trim().charAt(0) || "?" }}</span>
          </span>
          <span class="w-5 flex-shrink-0 text-center text-xs text-text-secondary/60 tabular-nums">{{ idx + 1 }}</span>
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm truncate">{{ s.name }}</span>
          <span v-if="currentTitle(s.streamId)" class="block text-xs text-text-secondary truncate">
            {{ currentTitle(s.streamId) }}
          </span>
        </span>
        <span
          class="flex-shrink-0 px-1 cursor-pointer select-none"
          :class="favs.has(s.streamId) ? 'text-yellow-400' : 'text-text-secondary/40 hover:text-text-secondary'"
          @click.stop="toggleFav(s)"
        >{{ favs.has(s.streamId) ? "★" : "☆" }}</span>
      </button>
    </div>
    <div class="px-3 py-2 border-t border-white/5 text-[11px] text-text-secondary/70 flex-shrink-0 tabular-nums">
      {{ t("live.channelCount", { n: streams.length.toLocaleString(), total: props.total.toLocaleString() }) }}
    </div>
  </div>
</template>
