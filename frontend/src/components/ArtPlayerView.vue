<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import ArtPlayer from "artplayer";
import Hls from "hls.js";
import mpegts from "mpegts.js";
import { HttpHead } from "../../bindings/wowiptvdesktop/internal/services/httpservice.js";
import { Origin } from "../../bindings/wowiptvdesktop/internal/services/proxyservice.js";
import { useSettingsStore } from "../stores/settingsStore";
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
let mpegtsPlayer: any = null;
let hls: Hls | null = null;
let proxyOrigin = "";
let playSeq = 0;

const emit = defineEmits<{
  (e: "timeupdate", position: number, duration: number): void;
  (e: "ended"): void;
  (e: "error"): void;
  (e: "play"): void;
  (e: "pause"): void;
}>();

function destroyEngine() {
  if (hls) {
    try { hls.destroy(); } catch {}
    hls = null;
  }
  if (mpegtsPlayer) {
    try { mpegtsPlayer.unload(); } catch {}
    try { mpegtsPlayer.detachMediaElement(); } catch {}
    try { mpegtsPlayer.destroy(); } catch {}
    mpegtsPlayer = null;
  }
}

function destroy() {
  destroyEngine();
  if (art) {
    const video = art.video;
    if (video) {
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch {}
    }
    try { art.destroy(); } catch {}
    art = null;
  }
}

function isM3u8(u: string) {
  return /\.m3u8/i.test(u.split("?")[0]);
}

function ua(): string {
  try { return useSettingsStore().globalUserAgent; } catch { return ""; }
}

function proxied(url: string): string {
  if (!proxyOrigin) return url;
  return `${proxyOrigin}/proxy?url=${encodeURIComponent(url)}`;
}

async function detectContentType(url: string): Promise<"m3u8" | "mpegts" | "flv" | ""> {
  try {
    const res = await HttpHead(url, ua());
    if (!res.ok) return "";
    const ct = (res.contentType || "").toLowerCase();
    if (ct.includes("mpegurl") || ct.includes("m3u8")) return "m3u8";
    if (ct.includes("mpeg") || ct.includes("mp2t") || ct.includes("ts")) return "mpegts";
    if (ct.includes("flv")) return "flv";
  } catch {}
  return "";
}

function createHlsProxyLoader() {
  if (!proxyOrigin) return undefined;
  const OrigLoader: any = (Hls as any).DefaultConfig.loader;
  return class ProxyHlsLoader extends OrigLoader {
    _impl: any;
    constructor(cfg: any) {
      super(cfg);
      this._impl = new OrigLoader(cfg);
    }
    load(context: any, cfg: any, callbacks: any) {
      const pUrl = proxied(context.url);
      const origSuccess = callbacks.onSuccess;
      callbacks.onSuccess = (resp: any, stats: any, ctx: any, nd: any) => {
        if (resp.url) resp.url = context.url;
        origSuccess(resp, stats, ctx, nd);
      };
      this._impl.load({ ...context, url: pUrl }, cfg, callbacks);
    }
    abort() { this._impl.abort(); }
    destroy() { this._impl.destroy(); }
  };
}

function playM3u8(video: HTMLVideoElement, url: string, _player: ArtPlayer, seq: number) {
  if (seq !== playSeq) return;
  if (Hls.isSupported()) {
    const config: any = { enableWorker: true, lowLatencyMode: false };
    const ProxyLoader = createHlsProxyLoader();
    if (ProxyLoader) config.loader = ProxyLoader;
    hls = new Hls(config);
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (seq !== playSeq) return;
      video.play().catch(() => {});
    });
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (seq !== playSeq) return;
      if (data.fatal && hls) {
        hls.destroy();
        hls = null;
        emit("error");
      }
    });
  } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = url;
    video.play().catch(() => {});
  } else {
    emit("error");
  }
}

function playMpegts(video: HTMLVideoElement, url: string, _player: ArtPlayer, seq: number, mtype: "mpegts" | "flv" = "mpegts") {
  if (seq !== playSeq) return;
  if (!mpegts.isSupported()) { emit("error"); return; }
  const config: any = {
    enableWorker: true,
    liveBufferLatencyChasing: false,
    lazyLoad: true,
    lazyLoadMaxDuration: 180,
    lazyLoadRecoverDuration: 30,
  };
  if (proxyOrigin) {
    const m: any = mpegts;
    const LoaderStatus: any = m.LoaderStatus;
    const LoaderErrors: any = m.LoaderErrors;
    config.customLoader = class ProxyMpegtsLoader {
      _abortCtrl: AbortController | null = null;
      _url = "";
      _status = 0;
      _needStash = true;
      onError: any = null;
      onComplete: any = null;
      onDataArrival: any = null;
      constructor() {}
      static isSupported() { return true; }
      open(dataSource: any, _range: any) {
        this._status = LoaderStatus.kConnecting;
        this._url = dataSource?.url || dataSource;
        this._abortCtrl = new AbortController();
        void this._doFetch();
      }
      async _doFetch() {
        try {
          const pUrl = proxied(this._url);
          const resp = await fetch(pUrl, { signal: this._abortCtrl?.signal });
          if (!resp.ok || !resp.body) {
            this._status = LoaderStatus.kError;
            this.onError?.(LoaderErrors.HTTP_STATUS_CODE_INVALID, { code: resp.status });
            return;
          }
          this._status = LoaderStatus.kBuffering;
          const reader = resp.body.getReader();
          let received = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) {
              this._status = LoaderStatus.kComplete;
              this.onComplete?.(0, Math.max(0, received - 1));
              return;
            }
            this.onDataArrival?.(value.buffer, received, value.byteLength);
            received += value.byteLength;
          }
        } catch (e: any) {
          if (e?.name === "AbortError") return;
          this._status = LoaderStatus.kError;
          this.onError?.(LoaderErrors.EXCEPTION, { code: -1, msg: String(e) });
        }
      }
      abort() { this._abortCtrl?.abort(); }
      destroy() { this.abort(); }
    };
  }
  mpegtsPlayer = mpegts.createPlayer(
    { type: mtype, isLive: props.type === "live", url },
    config
  );
  mpegtsPlayer.attachMediaElement(video);
  mpegtsPlayer.load();
  video.play().catch(() => {});
}

function playLive(video: HTMLVideoElement, url: string, _player: ArtPlayer, seq: number) {
  if (Hls.isSupported()) {
    playM3u8(video, url, _player, seq);
  } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = url;
    video.play().catch(() => {});
  } else {
    playMpegts(video, url, _player, seq);
  }
}

async function play(url: string) {
  if (!container.value) return;
  const seq = ++playSeq;
  destroy();

  if (!proxyOrigin) {
    try { proxyOrigin = await Origin(); } catch {}
  }
  if (seq !== playSeq) return;

  const isLive = props.type === "live";

  let detected = "";
  if (!isM3u8(url) && !/\.ts(\?|$)/i.test(url) && !/\.mkv/i.test(url)) {
    detected = await detectContentType(url);
  }
  if (seq !== playSeq) return;

  const customType: Record<string, (video: HTMLVideoElement, url: string, art: ArtPlayer) => void> = {};
  let typeName = "";

  if (detected === "m3u8" || isM3u8(url)) {
    typeName = "m3u8";
    customType.m3u8 = (v, u, p) => playM3u8(v, u, p, seq);
  } else if (detected === "flv") {
    typeName = "flv";
    customType.flv = (v, u, p) => playMpegts(v, u, p, seq, "flv");
  } else if (detected === "mpegts" || /\.ts(\?|$)/i.test(url) || /\.mkv/i.test(url)) {
    typeName = "mpegts";
    customType.mpegts = (v, u, p) => playMpegts(v, u, p, seq, "mpegts");
  } else if (isLive) {
    typeName = "mpegts";
    customType.mpegts = (v, u, p) => playLive(v, u, p, seq);
  } else {
    typeName = "mp4";
  }

  const hasCustomType = typeName !== "mp4";
  const player = new ArtPlayer({
    container: container.value,
    url: hasCustomType ? url : proxied(url),
    type: typeName,
    customType,
    id: "wowiptv-player",
    autoPlayback: false,
    autoplay: false,
    muted: false,
    volume: 1,
    isLive,
    playbackRate: true,
    aspectRatio: true,
    fastForward: !isLive,
    loop: !isLive,
    controls: [],
    hotkey: true,
    setting: true,
    fullscreen: true,
    pip: true,
    theme: "var(--color-brand-500)",
    lang: document.documentElement.lang === "zh-CN" ? "zh-cn" : "en",
  } as never);
  art = player;

  art.on("video:timeupdate", () => {
    if (seq !== playSeq) return;
    if (art && props.type !== "live" && art.duration > 0) {
      emit("timeupdate", art.currentTime, art.duration);
    }
  });
  art.on("video:ended", () => { if (seq === playSeq) emit("ended"); });
  art.on("video:play", () => { if (seq === playSeq) emit("play"); });
  art.on("video:pause", () => { if (seq === playSeq) emit("pause"); });
}

function isMseError(msg: string) {
  return msg.includes("SourceBuffer") || msg.includes("buffered") ||
    msg.includes("MediaSource") || msg.includes("appendMediaSegment") ||
    msg.includes("remove") || msg.includes("MediaSource");
}

function suppressMseError(e: Event) {
  const msg = (e as ErrorEvent).message || "";
  if (isMseError(msg)) {
    e.stopImmediatePropagation();
    e.preventDefault();
    return true;
  }
  return false;
}

function suppressMseRejection(e: PromiseRejectionEvent) {
  const reason = e.reason;
  const msg = reason?.message || String(reason || "");
  if (isMseError(msg)) {
    e.stopImmediatePropagation();
    e.preventDefault();
    return true;
  }
  return false;
}

onMounted(() => {
  window.addEventListener("error", suppressMseError, true);
  window.addEventListener("unhandledrejection", suppressMseRejection, true);
  if (props.url) play(props.url);
});

onBeforeUnmount(() => {
  window.removeEventListener("error", suppressMseError, true);
  window.removeEventListener("unhandledrejection", suppressMseRejection, true);
  destroy();
});
defineExpose({ destroy });
</script>

<template>
  <div class="w-full h-full bg-black relative">
    <div ref="container" class="w-full h-full" />
  </div>
</template>
