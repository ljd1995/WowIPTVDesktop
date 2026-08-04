<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Star, X } from "@lucide/vue";
import { proxyImageUrlQueued } from "../api/proxyImage";
const props = defineProps<{
  title: string; icon?: string; progress?: number; episodeLabel?: string;
  size?: "sm" | "md" | "lg";
  rating?: string | number;
  categoryName?: string;
  favorite?: boolean;
  live?: boolean;
  dismissable?: boolean;
}>();
const emit = defineEmits<{
  (e: "click"): void;
  (e: "toggle-favorite"): void;
}>();

const imgUrl = ref<string | null>(null);
const cardEl = ref<HTMLDivElement | null>(null);
let observer: IntersectionObserver | null = null;

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer?.disconnect();
        observer = null;
        if (props.icon) {
          proxyImageUrlQueued(props.icon).then((u) => { imgUrl.value = u; });
        }
      }
    },
    { rootMargin: "300px" }
  );
  if (cardEl.value) observer.observe(cardEl.value);
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <button class="text-left group w-full" @click="emit('click')">
    <div ref="cardEl" class="aspect-[2/3] rounded-xl overflow-hidden bg-surface-variant relative">
      <img v-if="imgUrl" :src="imgUrl" class="w-full h-full transition-transform group-hover:scale-105" :class="live ? 'object-contain p-2' : 'object-cover'" loading="lazy" />
      <div v-else class="w-full h-full flex items-center justify-center text-2xl text-text-secondary/40">🎬</div>
      <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

      <button
        v-if="favorite !== undefined"
        class="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/50 flex items-center justify-center hover:bg-black/70 transition-colors z-10 cursor-pointer"
        :title="dismissable ? '✕' : undefined"
        @click.stop="emit('toggle-favorite')"
      >
        <X v-if="dismissable" :size="14" class="text-white/80" />
        <Star v-else :size="14" :fill="favorite ? 'currentColor' : 'none'" :class="favorite ? 'text-red-500' : 'text-white/70'" />
      </button>

      <span v-if="live" class="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/60 z-10">
        <span class="relative flex w-2 h-2">
          <span class="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-70 animate-ping" />
          <span class="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
        </span>
        <span class="text-[9px] font-bold text-white leading-none">LIVE</span>
      </span>
      <span v-else-if="episodeLabel" class="absolute top-1.5 left-1.5 text-[10px] px-1.5 py-0.5 rounded bg-black/60 text-text-secondary z-10">
        {{ episodeLabel }}
      </span>

      <div class="absolute bottom-0 left-0 right-0 px-2 pb-2 pt-8 z-10">
        <div class="text-xs font-medium text-white truncate drop-shadow">{{ title }}</div>
        <div v-if="rating !== undefined && rating !== ''" class="text-[11px] text-yellow-400 mt-0.5 truncate">
          ★ {{ rating }}<span v-if="categoryName" class="text-text-secondary ml-1">· {{ categoryName }}</span>
        </div>
        <div v-else-if="categoryName" class="text-[11px] text-text-secondary/80 mt-0.5 truncate">{{ categoryName }}</div>
      </div>

      <div v-if="progress !== undefined && progress > 0" class="absolute bottom-0 left-0 right-0 h-1 bg-black/60 z-20">
        <div class="h-full bg-brand-500" :style="{ width: `${Math.min(progress, 100)}%` }" />
      </div>
    </div>
  </button>
</template>
