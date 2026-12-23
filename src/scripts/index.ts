import { detectMotionPrefs } from "./core/motion-prefs";
import { startLenis } from "./core/lenis";
import { watchAssetsForRefresh } from "./core/refresh";
import { initCursor } from "./fx/cursor";
import { initMagnetic } from "./fx/magnetic";
import { initPosterInterlude } from "./sections/poster-interlude";
import { initBoot } from "./sections/boot";
import { initAvatarDressUp, initHero } from "./sections/hero";
import { initMangaStage } from "./sections/manga-stage";
import { initProjectGate } from "./sections/project-gate";
import { initGallery } from "./sections/gallery";
import { initContactAndExtras } from "./sections/contact";

export function initPortfolioMotion(): () => void {
  const { reduced, coarse, lowMem, mm } = detectMotionPrefs();
  const cleanups: Array<() => void> = [];

  cleanups.push(initBoot(reduced));

  if (reduced) {
    cleanups.push(initAvatarDressUp(true, coarse, lowMem));
    cleanups.push(initPosterInterlude(true, coarse, lowMem));
    cleanups.push(initContactAndExtras(null, coarse, true));
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }

  mm.add("(prefers-reduced-motion: no-preference)", () => {
    const { lenis, destroy: destroyLenis } = startLenis(lowMem, coarse);
    const stopCursor = initCursor(coarse);
    const stopMagnetic = initMagnetic(coarse);
    const stopHero = initHero(lowMem, coarse);
    const stopManga = initMangaStage(coarse);
    const stopPoster = initPosterInterlude(false, coarse, lowMem);
    const stopGate = initProjectGate(coarse, lenis);
    const stopGallery = initGallery(coarse, lowMem);
    const stopContact = initContactAndExtras(lenis, coarse, false);
    const stopAssets = watchAssetsForRefresh(document);

    return () => {
      stopAssets();
      stopCursor();
      stopMagnetic();
      stopHero();
      stopManga();
      stopPoster();
      stopGate();
      stopGallery();
      stopContact();
      destroyLenis();
    };
  });

  return () => {
    cleanups.forEach((fn) => fn());
    mm.revert();
  };
}
