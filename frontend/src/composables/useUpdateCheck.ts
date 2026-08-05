import { AppService, HttpService } from "../../bindings/wowiptvdesktop/internal/services/index.js";
import { useSettingsStore } from "../stores/settingsStore";

export const GITHUB_REPO = "ljd1995/WowIPTVDesktop";
const API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

export type UpdateResult =
  | { status: "up-to-date"; version: string }
  | { status: "available"; version: string; latestVersion: string; url: string }
  | { status: "failed"; error: string };

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x - y;
  }
  return 0;
}

export async function checkForUpdate(): Promise<UpdateResult> {
  try {
    const current = await AppService.AppVersion();
    const settingsStore = useSettingsStore();
    const res = await HttpService.HttpRequest(API, {}, 15000, "GET", settingsStore.globalUserAgent);
    if (!res.ok) return { status: "failed", error: `HTTP ${res.status}` };
    const data = JSON.parse(res.body) as { tag_name?: string; html_url?: string };
    const latest = (data.tag_name ?? "").replace(/^v/i, "");
    if (!latest) return { status: "failed", error: "no release tag" };
    if (compareVersions(latest, current) > 0) {
      return {
        status: "available",
        version: current,
        latestVersion: latest,
        url: data.html_url ?? `https://github.com/${GITHUB_REPO}/releases`,
      };
    }
    return { status: "up-to-date", version: current };
  } catch (e) {
    return { status: "failed", error: e instanceof Error ? e.message : String(e) };
  }
}
