import type { Source, StreamType } from "../types";

export function baseUrl(source: Source): string {
  return `${source.serverUrl.replace(/\/+$/, "")}/`;
}

export function streamUrl(source: Source, type: StreamType, id: string, ext = "ts"): string {
  const b = baseUrl(source);
  if (type === "live") return `${b}live/${source.username}/${source.password}/${id}.ts`;
  if (type === "vod") return `${b}movie/${source.username}/${source.password}/${id}.${ext}`;
  return `${b}series/${source.username}/${source.password}/${id}.${ext}`;
}

export function liveHlsUrl(source: Source, id: string): string {
  return `${baseUrl(source)}live/${source.username}/${source.password}/${id}.m3u8`;
}

export function m3uStreamUrl(source: Source, m3uUrl: string): string {
  if (m3uUrl.startsWith("http")) return m3uUrl;
  return new URL(m3uUrl, source.serverUrl).toString();
}
