import { ScrollTrigger } from "gsap/ScrollTrigger";

let refreshTimer: number | undefined;

export function scheduleRefresh(): void {
  if (refreshTimer !== undefined) {
    window.clearTimeout(refreshTimer);
  }
  refreshTimer = window.setTimeout(() => {
    ScrollTrigger.refresh();
  }, 150);
}

export function watchAssetsForRefresh(root: ParentNode = document): () => void {
  const cleanups: Array<() => void> = [];
  const images = Array.from(root.querySelectorAll<HTMLImageElement>("img"));

  for (const img of images) {
    // Never force-decode lazy or hidden images — doing so defeats loading="lazy"
    // and dumps 30–40MB of uncompressed RGBA bitmaps into mobile RAM during boot.
    if (img.complete || img.loading === "lazy" || img.offsetParent === null) {
      continue;
    }
    const onLoad = () => scheduleRefresh();
    img.addEventListener("load", onLoad, { once: true });
    cleanups.push(() => img.removeEventListener("load", onLoad));
  }

  if ("fonts" in document && document.fonts?.ready) {
    document.fonts.ready.then(scheduleRefresh).catch(() => {});
  }

  return () => {
    if (refreshTimer !== undefined) {
      window.clearTimeout(refreshTimer);
      refreshTimer = undefined;
    }
    cleanups.forEach((fn) => fn());
  };
}
