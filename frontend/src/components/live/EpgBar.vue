<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { CalendarRange } from "@lucide/vue";
import type { EpgEntry } from "../../types";
import { useProxyImage } from "../../composables/useProxyImage";

const props = defineProps<{ entries: EpgEntry[]; streamName?: string; streamIcon?: string }>();
const { t } = useI18n();
const iconUrl = useProxyImage(() => props.streamIcon);

const nowTs = ref(Date.now() / 1000);
const timer = setInterval(() => { nowTs.value = Date.now() / 1000; }, 30_000);
onUnmounted(() => clearInterval(timer));

function isNow(e: EpgEntry): boolean {
  return e.startTimestamp != null && e.startTimestamp <= nowTs.value
    && e.stopTimestamp != null && e.stopTimestamp >= nowTs.value;
}

const relevant = computed(() => {
  const now = nowTs.value;
  const endCap = now + 6 * 3600;
  return props.entries
    .filter((e) =>
      e.startTimestamp != null
      && (e.stopTimestamp ?? Number.MAX_SAFE_INTEGER) > now
      && e.startTimestamp < endCap
    )
    .sort((a, b) => (a.startTimestamp ?? 0) - (b.startTimestamp ?? 0));
});

const scaled = computed(() => {
  const now = nowTs.value;
  const list = relevant.value;
  const starts = list.map((e) => e.startTimestamp ?? now).filter((v) => Number.isFinite(v));
  const stops = list.map((e) => e.stopTimestamp ?? now).filter((v) => Number.isFinite(v));
  let sMin = starts.length ? Math.min(...starts) : now - 1800;
  let sMax = stops.length ? Math.max(...stops) : now + 3600;
  sMin = Math.min(sMin, now - 300);
  sMax = Math.max(sMax, now + 300);
  if (sMax - sMin < 3600) {
    sMin = Math.min(sMin, now - 1800);
    sMax = Math.max(sMax, now + 1800);
  }
  const span = sMax - sMin;
  const begin = sMin;
  const blocks = list.map((e, idx) => {
    const s = Math.max(e.startTimestamp ?? begin, begin);
    const rawStop = e.stopTimestamp ?? list[idx + 1]?.startTimestamp ?? sMax;
    const st = Math.min(rawStop, sMax);
    return {
      idx, title: e.title,
      left: ((s - begin) / span) * 100,
      width: Math.max(((st - s) / span) * 100, 1.5),
      now: isNow(e),
    };
  });
  return { blocks, begin, span, now: nowTs.value };
});

const nowLeft = computed(() =>
  ((scaled.value.now - scaled.value.begin) / scaled.value.span) * 100
);

const nowPlaying = computed(() => relevant.value.find(isNow));

const upcoming = computed(() => relevant.value.slice(0, 12));

function fmt(ts?: number): string {
  if (!ts) return "--:--";
  return new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
</script>

<template>
  <div class="h-full p-3 border-t border-white/5 flex flex-col gap-2">
    <div class="flex items-center gap-2 min-w-0 flex-shrink-0">
      <span class="flex items-center gap-1.5 text-xs font-semibold flex-shrink-0">
        <CalendarRange :size="14" class="text-brand-400" />
        {{ t("live.epg") }}
      </span>
      <span class="w-px h-3.5 bg-white/10 flex-shrink-0" />
      <span v-if="streamName" class="flex items-center gap-1.5 min-w-0">
        <span class="w-5 h-5 rounded bg-surface-variant border border-white/5 overflow-hidden flex-shrink-0">
          <img v-if="iconUrl" :src="iconUrl" class="w-full h-full object-cover" loading="lazy" />
          <span v-else class="w-full h-full flex items-center justify-center text-[10px] font-bold text-brand-300 uppercase">{{ streamName.trim().charAt(0) || "?" }}</span>
        </span>
        <span class="text-xs text-text-secondary truncate">{{ streamName }}</span>
      </span>
      <div class="flex-1" />
      <span v-if="nowPlaying" class="flex items-center gap-1.5 text-xs text-brand-300 min-w-0">
        <span class="relative flex w-1.5 h-1.5 flex-shrink-0">
          <span class="absolute inline-flex h-full w-full rounded-full bg-brand-500 opacity-70 animate-ping" />
          <span class="relative inline-flex rounded-full w-1.5 h-1.5 bg-brand-500" />
        </span>
        <span class="truncate">{{ nowPlaying.title }}</span>
      </span>
    </div>

    <div v-if="relevant.length === 0" class="text-xs text-text-secondary/50 py-3 text-center flex-shrink-0">
      {{ t("epg.noEpg") }}
    </div>
    <template v-else>
      <div class="relative h-10 rounded-lg bg-white/[0.03] border border-white/5 overflow-hidden flex-shrink-0">
        <div
          v-for="b in scaled.blocks"
          :key="b.idx"
          class="absolute top-1 bottom-1 rounded px-1.5 border cursor-pointer overflow-hidden"
          :class="b.now ? 'bg-brand-500/40 border-brand-400/30' : 'bg-white/5 border-white/5 hover:bg-white/10'"
          :style="{ left: b.left + '%', width: b.width + '%' }"
          :title="b.title"
        >
          <span class="block text-[10px] truncate leading-[30px]">{{ b.title }}</span>
        </div>
        <div class="absolute top-0 bottom-0 w-px bg-brand-500/80 z-10" :style="{ left: nowLeft + '%' }" />
      </div>
      <div class="flex justify-between text-[10px] text-text-secondary/70 flex-shrink-0">
        <span>{{ fmt(scaled.begin) }}</span>
        <span>{{ fmt(scaled.begin + scaled.span) }}</span>
      </div>

      <div class="mt-1.5 flex-1 min-h-0 overflow-y-auto brand-scroll space-y-1">
        <div
          v-for="(e, i) in upcoming"
          :key="i"
          class="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-white/[0.02] border transition-colors"
          :class="isNow(e) ? 'border-brand-400/30 bg-brand-500/10' : 'border-white/5 hover:bg-white/[0.05]'"
        >
          <span class="w-16 flex-shrink-0 text-[11px] text-text-secondary/70 tabular-nums">{{ fmt(e.startTimestamp) }}</span>
          <span
            class="flex-1 min-w-0 text-xs truncate"
            :class="isNow(e) ? 'text-brand-300 font-medium' : 'text-text-secondary'"
          >{{ e.title }}</span>
          <span v-if="isNow(e)" class="flex-shrink-0 flex items-center gap-1 text-[10px] font-bold text-brand-300">
            <span class="w-1.5 h-1.5 rounded-full bg-brand-500" />
            {{ t("live.now") }}
          </span>
        </div>
      </div>
    </template>
  </div>
</template>