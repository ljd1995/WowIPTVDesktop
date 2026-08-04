<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import ArtPlayer from "artplayer";
import Hls from "hls.js";
import mpegts from "mpegts.js";
import type { StreamType } from "../types";

const props = defineProps<{
  url: string;
  type: StreamType;
  title?: string;
  defaultSpeed?: number;
  startTime?: number;
}>();

const container = ref<HTMLDivElement | null>(null);
let art: ArtPlayer | null = null;
let mpegtsPlayer: import("mpegts.js").Player | null = null;
let hls: Hls | null = null;

const emit = defineEmits<{
  (e: "timeupdate", position: number, duration: number): void;
  (e: "ended"): void;
  (e: "error"): void;
  (e: "play"): void;
  (e: "pause"): void;
}>();

function isM3u8(url: string) {
  return /\.m3u8/i.test(url.split("?")[0]);
}
function isTs(url: string) {
  return /\.ts(\?|$)/i.test(url);
}
function isMkv(url: string) {
  return /\.mkv/i.test(url);
}

function typeName(url: string): string {
  if (isM3u8(url)) return "m3u8";
  if (isTs(url) || isMkv(url)) return "mpegts";
  return "";
}

function loadMpegts(video: HTMLVideoElement, u: string) {
  if (!mpegts.isSupported()) {
    emit("error");
    return;
  }
  mpegtsPlayer = mpegts.createPlayer(
    { type: "mpegts", isLive: true, url: u },
    {
      enableWorker: true,
      liveBufferLatencyChasing: false,
      lazyLoad: true,
      lazyLoadMaxDuration: 180,
      lazyLoadRecoverDuration: 30,
    }
  );
  mpegtsPlayer.attachMediaElement(video);
  mpegtsPlayer.load();
  mpegtsPlayer.play();
}

async function play(url: string) {
  if (!container.value) return;
  destroy();
  const isLive = props.type === "live";
  let tname = typeName(url);
  if (isLive && !tname) tname = "mpegts";

  const customType: Record<string, (video: HTMLVideoElement, url: string) => void> = {};

  if (tname === "mpegts") {
    customType.mpegts = (video, u) => {
      if (!mpegts.isSupported()) {
        emit("error");
        return;
      }
      mpegtsPlayer = mpegts.createPlayer(
        { type: "mpegts", isLive, url: u },
        {
          enableWorker: true,
          liveBufferLatencyChasing: false,
          lazyLoad: true,
          lazyLoadMaxDuration: 180,
          lazyLoadRecoverDuration: 30,
        }
      );
      mpegtsPlayer.attachMediaElement(video);
      mpegtsPlayer.load();
      mpegtsPlayer.play();
    };
  } else if (tname === "m3u8") {
    customType.m3u8 = (video, u) => {
      if (Hls.isSupported()) {
        hls = new Hls();
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => art?.play());
        hls.loadSource(u);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = u;
        art?.play();
      } else {
        emit("error");
      }
    };
  } else if (isLive) {
    customType.mpegts = (video, u) => {
      if (Hls.isSupported()) {
        hls = new Hls();
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => art?.play());
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal && hls) {
            hls.destroy();
            hls = null;
            loadMpegts(video, u);
          }
        });
        hls.loadSource(u);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = u;
        art?.play();
      } else {
        loadMpegts(video, u);
      }
    };
  }

  const player = new ArtPlayer({
    container: container.value,
    url,
    type: tname,
    customType,
    id: "wowiptv-player",
    autoPlayback: true,
    autoplay: true,
    muted: false,
    volume: 1,
    isLive,
    playbackRate: true,
    aspectRatio: true,
    fastForward: !isLive,
    loop: true,
    controls: [],
    hotkey: true,
    setting: true,
    fullscreen: true,
    pip: true,
    theme: "var(--color-brand-500)",
    lang: document.documentElement.lang === "zh-CN" ? "zh-cn" : "en",
  } as never);
  art = player;
  player.on("ready", () => {
    const sp = props.defaultSpeed ?? 1;
    if (sp !== 1) player.playbackRate = sp;
    if (!isLive && props.startTime && props.startTime > 0) {
      player.seek = props.startTime;
    }
  });

  art.on("video:timeupdate", () => {
    if (art && props.type !== "live" && art.duration > 0) {
      emit("timeupdate", art.currentTime, art.duration);
    }
  });
  art.on("video:ended", () => emit("ended"));
  art.on("video:error", () => emit("error"));
  art.on("video:play", () => emit("play"));
  art.on("video:pause", () => emit("pause"));
}

watch(() => props.url, (u) => { if (u) play(u); });

onMounted(() => {
  if (props.url) play(props.url);
});

function destroy() {
  mpegtsPlayer?.destroy();
  hls?.destroy();
  art?.destroy();
  mpegtsPlayer = null;
  hls = null;
  art = null;
}

onBeforeUnmount(() => {
  destroy();
});
defineExpose({ destroy });
</script>

<template>
  <div class="w-full h-full bg-black relative">
    <div ref="container" class="w-full h-full" />
  </div>
</template>
