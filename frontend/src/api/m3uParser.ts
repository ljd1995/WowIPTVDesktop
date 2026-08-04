import type { M3uChannel } from "../types";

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

export function parseM3u(content: string, baseUrl: string): M3uChannel[] {
  const channels: M3uChannel[] = [];
  const lines = content.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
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
          url: resolveUrl(url, baseUrl),
        });
      }
      i = j;
    } else {
      i++;
    }
  }
  return channels;
}
