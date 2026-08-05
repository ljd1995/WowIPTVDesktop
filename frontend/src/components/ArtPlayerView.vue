<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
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

const emit = defineEmits<{
  (e: "timeupdate", position: number, duration: number): void;
  (e: "ended"): void;
  (e: "error"): void;
  (e: "play"): void;
  (e: "pause"): void;
}>();

function destroy() {
  try { mpegtsPlayer?.destroy(); } catch {}
  try { hls?.destroy(); } catch {}
  try { art?.destroy(); } catch {}
  mpegtsPlayer = null;
  hls = null;
  art = null;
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

function playM3u8(video: HTMLVideoElement, url: string, player: ArtPlayer) {
  if (Hls.isSupported()) {
    if (hls) { hls.destroy(); hls = null; }
    const config: any = {};
    if (proxyOrigin) {
      const OrigLoader: any = (Hls as any).DefaultConfig.loader;
      config.loader = class ProxyHlsLoader extends OrigLoader {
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
    const u = ua();
    if (u) {
      config.xhrSetup = (xhr: XMLHttpRequest, _url: string) => {
        xhr.setRequestHeader("User-Agent", u);
      };
    }
    hls = new Hls(config);
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      player.play();
    });
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (data.fatal && hls) {
        hls.destroy();
        hls = null;
        player.notice.show = "HLS load error";
        emit("error");
      }
    });
  } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = url;
  } else {
    player.notice.show = "Unsupported: m3u8";
  }
}

function playMpegts(video: HTMLVideoElement, url: string, player: ArtPlayer, mtype: "mpegts" | "flv" = "mpegts") {
  if (!mpegts.isSupported()) {
    player.notice.show = "Unsupported: " + mtype;
    return;
  }
  if (mpegtsPlayer) { try { mpegtsPlayer.destroy(); } catch {} mpegtsPlayer = null; }
  const config: any = {
    enableWorker: true,
    liveBufferLatencyChasing: false,
    lazyLoad: true,
    lazyLoadMaxDuration: 180,
    lazyLoadRecoverDuration: 30,
  };
  const u = ua();
  if (u) {
    config.headers = { "User-Agent": u };
  }
  if (proxyOrigin) {
    const m: any = mpegts;
    const OrigLoader: any = m.BaseLoader;
    const LoaderStatus: any = m.LoaderStatus;
    const LoaderErrors: any = m.LoaderErrors;
    config.customLoader = class ProxyMpegtsLoader extends OrigLoader {
      _abortCtrl: AbortController | null = null;
      _url = "";
      constructor(_seekHandler: any, _cfg: any) {
        super("proxy-loader");
        (this as any)._needStash = true;
      }
      static isSupported() { return true; }
      open(dataSource: any, _range: any) {
        (this as any)._status = LoaderStatus.kConnecting;
        this._url = dataSource?.url || dataSource;
        this._abortCtrl = new AbortController();
        void this._doFetch();
      }
      async _doFetch() {
        try {
          const pUrl = proxied(this._url);
          const resp = await fetch(pUrl, { signal: this._abortCtrl?.signal });
          if (!resp.ok || !resp.body) {
            (this as any)._status = LoaderStatus.kError;
            (this as any).onError?.(LoaderErrors.HTTP_STATUS_CODE_INVALID, { code: resp.status });
            return;
          }
          (this as any)._status = LoaderStatus.kBuffering;
          const reader = resp.body.getReader();
          let received = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) {
              (this as any)._status = LoaderStatus.kComplete;
              (this as any).onComplete?.(0, received - 1);
              return;
            }
            (this as any).onDataArrival?.(value.buffer, received, value.byteLength);
            received += value.byteLength;
          }
        } catch (e: any) {
          (this as any)._status = LoaderStatus.kError;
          (this as any).onError?.(LoaderErrors.EXCEPTION, { code: -1, msg: String(e) });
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
  mpegtsPlayer.play();
}

function playLive(video: HTMLVideoElement, url: string, player: ArtPlayer) {
  if (Hls.isSupported()) {
    if (hls) { hls.destroy(); hls = null; }
    const config: any = {};
    if (proxyOrigin) {
      const OrigLoader: any = (Hls as any).DefaultConfig.loader;
      config.loader = class ProxyHlsLoader extends OrigLoader {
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
    const u = ua();
    if (u) {
      config.xhrSetup = (xhr: XMLHttpRequest, _url: string) => {
        xhr.setRequestHeader("User-Agent", u);
      };
    }
    hls = new Hls(config);
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      player.play();
    });
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (data.fatal && hls) {
        hls.destroy();
        hls = null;
        playMpegts(video, url, player);
      }
    });
  } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = url;
  } else {
    playMpegts(video, url, player);
  }
}

async function play(url: string) {
  if (!container.value) return;
  destroy();

  if (!proxyOrigin) {
    try { proxyOrigin = await Origin(); } catch {}
  }

  const isLive = props.type === "live";

  let detected = "";
  if (!isM3u8(url) && !/\.ts(\?|$)/i.test(url) && !/\.mkv/i.test(url)) {
    detected = await detectContentType(url);
  }

  const customType: Record<string, (video: HTMLVideoElement, url: string, art: ArtPlayer) => void> = {};
  let typeName = "";

  if (detected === "m3u8" || isM3u8(url)) {
    typeName = "m3u8";
    customType.m3u8 = playM3u8;
  } else if (detected === "flv") {
    typeName = "flv";
    customType.flv = (v, u, p) => playMpegts(v, u, p, "flv");
  } else if (detected === "mpegts" || /\.ts(\?|$)/i.test(url) || /\.mkv/i.test(url)) {
    typeName = "mpegts";
    customType.mpegts = (v, u, p) => playMpegts(v, u, p, "mpegts");
  } else if (isLive) {
    typeName = "mpegts";
    customType.mpegts = playLive;
  }

  const player = new ArtPlayer({
    container: container.value,
    url,
    type: typeName,
    customType,
    id: "wowiptv-player",
    autoPlayback: true,
    autoplay: false,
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
