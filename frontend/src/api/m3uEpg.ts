import type { EpgEntry } from "../types";
import { HttpService } from "../../bindings/wowiptvdesktop/internal/services/index.js";

const XMLTV_TIME = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s+([+-]\d{2})(\d{2}))?/;

function xmltvTime(value: string): number | undefined {
  const m = XMLTV_TIME.exec(value);
  if (!m) return undefined;
  const [, y, mo, d, h, mi, s, tzH, tzM] = m;
  let ts = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  if (tzH) ts -= (Number(tzH) * 3600 + Number(tzM) * 60) * 1000;
  return Math.floor(ts / 1000);
}

export function parseM3uEpg(xml: string): Record<string, EpgEntry[]> {
  const map: Record<string, EpgEntry[]> = {};
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const programmes = doc.getElementsByTagName("programme");
  for (let i = 0; i < programmes.length; i++) {
    const p = programmes[i];
    const channelId = p.getAttribute("channel")?.trim();
    if (!channelId) continue;
    const title = p.getElementsByTagName("title")[0]?.textContent?.trim();
    if (!title) continue;
    const desc = p.getElementsByTagName("desc")[0]?.textContent?.trim();
    const startTimestamp = xmltvTime(p.getAttribute("start") ?? "");
    if (!startTimestamp) continue;
    const stopTimestamp = xmltvTime(p.getAttribute("stop") ?? "");
    const now = Math.floor(Date.now() / 1000);
    if (!map[channelId]) map[channelId] = [];
    map[channelId].push({
      title,
      description: desc || undefined,
      startTimestamp,
      stopTimestamp: stopTimestamp || undefined,
      nowPlaying: startTimestamp <= now && now <= (stopTimestamp || now) ? 1 : 0,
      channelId,
    });
  }
  for (const key of Object.keys(map)) {
    map[key].sort((a, b) => (a.startTimestamp ?? 0) - (b.startTimestamp ?? 0));
  }
  return map;
}

export async function fetchM3uEpg(tvgUrl: string, userAgent: string): Promise<Record<string, EpgEntry[]>> {
  const res = await HttpService.HttpRequest(tvgUrl, {}, 120000, "GET", userAgent);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseM3uEpg(res.body);
}
