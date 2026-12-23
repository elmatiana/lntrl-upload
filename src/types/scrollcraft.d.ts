export interface ScrollCraftActRecord {
  el: HTMLElement;
  stage: HTMLElement | null;
  pinned: boolean;
  top: number;
  height: number;
  raw: number;
  p: number;
  vp: number;
  live: boolean;
  dwell: number;
}

export interface ScrollCraftInstance {
  layout: () => void;
  read: () => void;
  destroy: () => void;
  acts: ScrollCraftActRecord[];
  worlds: unknown[];
  clips: unknown[];
  lerp: number;
}

export interface ScrollCraftGlobal {
  mount: (root?: HTMLElement | Document | string, opts?: Record<string, unknown>) => ScrollCraftInstance;
  reduce: boolean;
  instances: ScrollCraftInstance[];
}

declare global {
  interface Window {
    ScrollCraft?: ScrollCraftGlobal;
  }
}

declare module "../vendor/scrollcraft.js";
