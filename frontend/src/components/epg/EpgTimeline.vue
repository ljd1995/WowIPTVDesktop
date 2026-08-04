<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { NModal } from "naive-ui";
import type { TimelineChannel, TimelineProgram } from "./EpgViewModel";

const props = defineProps<{
  channels: TimelineChannel[];
  epg: Record<number, TimelineProgram[]>;
  now?: number;
  selectedId?: number | null;
}>();

const { t } = useI18n();

const HOUR_W = 180;

const nowTs = ref(props.now ?? Date.now() / 1000);
let timer: ReturnType<typeof setInterval> | undefined;
if (props.now == null) {
  timer = setInterval(() => { nowTs.value = Date.now() / 1000; }, 30_000);
}
onUnmounted(() => { if (timer) clearInterval(timer); });

const start = computed(() => Math.floor(nowTs.value / 3600) * 3600);
const end = computed(() => {
  const d = new Date(nowTs.value * 1000);
  d.setHours(24, 0, 0, 0);
  return d.getTime() / 1000;
});
const hours = computed(() => Math.max(Math.round((end.value - start.value) / 3600), 1));
const boundaries = computed(() => Array.from({ length: hours.value + 1 }, (_, i) => i));

function left(c: number) {
  return ((Math.max(c, start.value) - start.value) / (end.value - start.value)) * 100;
}
function width(c: { startTimestamp?: number; stopTimestamp?: number }, nextStart?: number) {
  const s = Math.max(c.startTimestamp ?? start.value, start.value);
  const rawStop = c.stopTimestamp ?? nextStart ?? end.value;
  const e = Math.min(rawStop, end.value);
  return Math.max(((e - s) / (end.value - start.value)) * 100, 0.2);
}
function fmt(ts: number) {
  return new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function visibleEntries(ch: TimelineChannel) {
  return (props.epg[ch.streamId] ?? []).filter(
    (e) => e.startTimestamp != null && e.startTimestamp < end.value
      && (e.stopTimestamp ?? Number.MAX_SAFE_INTEGER) > start.value
  );
}

const selProg = ref<{ ch: TimelineChannel; e: TimelineProgram } | null>(null);
const showProg = ref(false);

function openProg(ch: TimelineChannel, e: TimelineProgram) {
  selProg.value = { ch, e };
  showProg.value = true;
}

const scrollEl = ref<HTMLDivElement | null>(null);
const viewStart = ref(0);
const viewEnd = ref(0);
const ROW_H = 49;
const BUFFER = 30;

function onScroll() {
  const el = scrollEl.value;
  if (!el) return;
  const first = Math.max(0, Math.floor(el.scrollTop / ROW_H) - BUFFER);
  const last = Math.min(props.channels.length, Math.ceil((el.scrollTop + el.clientHeight) / ROW_H) + BUFFER);
  viewStart.value = first;
  viewEnd.value = last;
}

const rendered = computed(() => props.channels.slice(viewStart.value, viewEnd.value));

onMounted(() => {
  onScroll();
  scrollEl.value?.addEventListener("scroll", onScroll, { passive: true });
});
onUnmounted(() => {
  scrollEl.value?.removeEventListener("scroll", onScroll);
});
</script>

<template>
  <div class="h-full flex flex-col">
    <div ref="scrollEl" class="flex-1 min-h-0 overflow-auto epg-scroll">
      <div class="flex flex-col" :style="{ minWidth: 'max(100%, ' + (180 + HOUR_W * hours) + 'px)' }">
        <div class="sticky top-0 z-20 flex border-b border-white/5 bg-bg/95 backdrop-blur">
          <div class="sticky left-0 z-30 w-[180px] flex-shrink-0 flex items-center px-3 border-r border-white/5 bg-bg/95 backdrop-blur text-xs font-medium text-text-secondary">
            {{ t("epg.channels") }}
          </div>
          <div class="relative flex-1" :style="{ height: '32px', minWidth: HOUR_W * hours + 'px' }">
            <div
              v-for="b in boundaries"
              :key="b"
              class="absolute top-0 bottom-0"
              :style="{ left: (b / hours) * 100 + '%' }"
            >
              <span
                class="absolute top-1/2 -translate-y-1/2 text-xs text-text-secondary whitespace-nowrap"
                :class="b === 0 ? 'translate-x-1 left-0' : b === boundaries.length - 1 ? 'translate-x-0 right-0' : '-translate-x-1/2 left-0'"
              >{{ fmt(start + b * 3600) }}</span>
              <span v-if="b > 0" class="absolute inset-y-1 left-0 w-px bg-white/10" />
            </div>
          </div>
        </div>
        <div :style="{ height: viewStart * ROW_H + 'px' }" />
        <div
          v-for="ch in rendered"
          :key="ch.streamId"
          class="flex border-b border-white/5"
          :class="ch.streamId === selectedId ? 'bg-brand-500/10' : 'hover:bg-white/[0.03]'"
        >
          <div
            class="sticky left-0 z-10 w-[180px] flex-shrink-0 px-2 py-1.5 flex items-center gap-2 bg-bg border-r border-white/5"
            :class="ch.streamId === selectedId ? 'text-brand-300 font-medium' : 'text-text-secondary'"
          >
            <span
              class="w-7 h-7 rounded-lg bg-surface-variant border flex items-center justify-center overflow-hidden flex-shrink-0"
              :class="ch.streamId === selectedId ? 'border-brand-400/40' : 'border-white/5'"
            >
              <img v-if="ch.iconUrl" :src="ch.iconUrl" class="w-full h-full object-cover" loading="lazy" />
              <span v-else class="text-[11px] font-bold text-brand-300 uppercase">{{ ch.name.trim().charAt(0) || "?" }}</span>
            </span>
            <span class="truncate text-xs flex-1">{{ ch.name }}</span>
            <span
              v-if="ch.streamId === selectedId"
              class="w-1 h-4 rounded-full bg-brand-500 flex-shrink-0"
            />
          </div>
          <div class="relative h-12 flex-1" :style="{ minWidth: HOUR_W * hours + 'px' }">
            <div
              v-for="(e, i) in visibleEntries(ch)"
              :key="i"
              class="absolute top-1.5 bottom-1.5 rounded-md px-2 overflow-hidden border cursor-pointer"
              :class="e.startTimestamp != null && e.startTimestamp <= nowTs
                && e.stopTimestamp != null && e.stopTimestamp >= nowTs
                ? 'bg-brand-500/40 border-brand-400/30'
                : 'bg-white/5 border-white/5 hover:bg-white/10'"
              :style="{ left: left(e.startTimestamp ?? start) + '%', width: width(e, visibleEntries(ch)[i + 1]?.startTimestamp) + '%' }"
              :title="e.title || undefined"
              @click="openProg(ch, e)"
            >
              <div class="text-[10px] truncate leading-[36px]">{{ e.title || "—" }}</div>
            </div>
            <div
              class="absolute top-0 bottom-0 w-px bg-brand-500/80 z-0"
              :style="{ left: left(nowTs) + '%' }"
            />
          </div>
        </div>
        <div :style="{ height: (channels.length - viewEnd) * ROW_H + 'px' }" />
      </div>
    </div>

    <NModal v-model:show="showProg" preset="card" :title="selProg?.e.title || t('epg.noEpg')" style="width: 420px">
      <div v-if="selProg" class="space-y-3 text-sm">
        <div class="flex gap-2">
          <span class="text-text-secondary flex-shrink-0 w-12">{{ t("epg.channel") }}</span>
          <span class="min-w-0 truncate">{{ selProg.ch.name }}</span>
        </div>
        <div class="flex gap-2">
          <span class="text-text-secondary flex-shrink-0 w-12">{{ t("epg.time") }}</span>
          <span>
            {{ selProg.e.startTimestamp ? fmt(selProg.e.startTimestamp) : "—" }}
            - {{ selProg.e.stopTimestamp ? fmt(selProg.e.stopTimestamp) : "—" }}
          </span>
        </div>
        <div v-if="selProg.e.description" class="leading-relaxed text-text-secondary">{{ selProg.e.description }}</div>
      </div>
    </NModal>
  </div>
</template>
