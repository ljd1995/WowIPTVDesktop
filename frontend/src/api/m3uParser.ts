import type { M3uChannel } from "../types";

export interface M3uParseResult {
  channels: M3uChannel[];
  tvgUrl?: string;
}

function afterLastComma(line: string): string {
  const idx = line.lastIndexOf(",");
  return idx >= 0 ? line.substring(idx + 1) : line;
}

function parseAttributes(extinf: string): Record<string, string> {
  const map: Record<string, string> = {};
  const regex = /([a-zA-Z0-9-]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(extinf)) !== null) map[m[1]] = m[2];
  return map;
}

function resolveUrl(url: string, baseUrl: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  try {
    return new URL(url, baseUrl).toString();
  } catch {
    return url;
  }
}

function extractTvgUrl(line: string): string | undefined {
  const attrs = parseAttributes(line);
  return attrs["x-tvg-url"] || attrs["url-tvg"] || undefined;
}

export function parseM3u(content: string, baseUrl: string): M3uParseResult {
  const channels: M3uChannel[] = [];
  const lines = content.split(/\r?\n/);
  let i = 0;
  let tvgUrl: string | undefined;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.startsWith("#EXTM3U")) {
      tvgUrl = extractTvgUrl(line);
      i++;
      continue;
    }
    if (line.startsWith("#EXTINF")) {
      const attrs = parseAttributes(line);
      const name = attrs["tvg-name"]?.trim() || afterLastComma(line).trim() || `Channel ${channels.length + 1}`;
      let url = "";
      let j = i + 1;
      while (j < lines.length) {
        const next = lines[j].trim();
        if (next.startsWith("#EXTINF") || next.startsWith("#EXTM3U")) break;
        if (next.length > 0 && !next.startsWith("#")) { url = next; break; }
        j++;
      }
      if (url) {
        channels.push({
          name,
          logo: attrs["tvg-logo"]?.trim() || undefined,
          groupTitle: attrs["group-title"]?.trim() || undefined,
          tvgId: attrs["tvg-id"]?.trim() || undefined,
          url: resolveUrl(url, baseUrl),
        });
      }
      i = j;
    } else {
      i++;
    }
  }
  return { channels, tvgUrl };
}
