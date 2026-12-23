import gsap from "gsap";

export type MotionPrefs = {
  reduced: boolean;
  coarse: boolean;
  lowMem: boolean;
  mm: gsap.MatchMedia;
};

export function detectMotionPrefs(): MotionPrefs {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const nav = navigator as Navigator & { deviceMemory?: number; hardwareConcurrency?: number };
  const lowMem =
    (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 3) ||
    (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4) ||
    coarse;

  if (reduced) {
    document.documentElement.classList.add("no-motion");
  }
  return {
    reduced,
    coarse,
    lowMem,
    mm: gsap.matchMedia(),
  };
}
