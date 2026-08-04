import { invoke } from "@tauri-apps/api/core";

const cache = new Map<string, string | null>();

let active = 0;
const queue: Array<() => void> = [];
const MAX_CONCURRENT = 10;

export async function proxyImageUrl(src: string): Promise<string | null> {
  if (!src) return null;
  if (cache.has(src)) return cache.get(src) ?? null;
  try {
    const res = await invoke<{ base64: string; mime: string }>("http_image", { url: src });
    const dataUrl = `data:${res.mime};base64,${res.base64}`;
    cache.set(src, dataUrl);
    return dataUrl;
  } catch {
    cache.set(src, null);
    return null;
  }
}

export async function proxyImageUrlQueued(src: string): Promise<string | null> {
  if (cache.has(src)) return cache.get(src) ?? null;
  if (active >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => queue.push(resolve));
  }
  active++;
  try {
    return await proxyImageUrl(src);
  } finally {
    active--;
    queue.shift()?.();
  }
}

export function clearImageCache() {
  cache.clear();
}
