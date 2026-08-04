/// <reference types="vite/client" />

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<{}, {}, any>;
  export default component;
}

declare module "mpegts.js" {
  export interface Player {
    attachMediaElement(el: HTMLMediaElement): void;
    load(): void;
    play(): void;
    destroy(): void;
  }
  export interface MpegtsOptions {
    type: string; isLive: boolean; url: string;
  }
  export function createPlayer(config: MpegtsOptions, opts?: Record<string, unknown>): Player;
  export function isSupported(): boolean;
  export default { createPlayer, isSupported };
}
