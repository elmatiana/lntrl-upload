import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { feedVelocity } from "./velocity-bus";

gsap.registerPlugin(ScrollTrigger);

export type LenisHandle = {
  lenis: Lenis | null;
  destroy: () => void;
};

export function startLenis(lowMem = false, coarse = false): LenisHandle {
  // Prevent mobile browser URL-bar show/hide from firing full ScrollTrigger.refresh()
  // mid-scroll (stops violent pin jumps and stutter on iOS Safari / Android Chrome).
  ScrollTrigger.config({ ignoreMobileResize: true });
  // Keep gentle lag smoothing on mobile/low-memory devices to prevent frame-drop spirals
  gsap.ticker.lagSmoothing(lowMem ? 500 : 0, lowMem ? 33 : 0);

  // Touch phones already use native browser compositor scrolling (syncTouch is false).
  // Bypassing Lenis on coarse touch devices removes a continuous 60fps ticker +
  // document ResizeObserver while keeping velocity-based effects via a tiny passive scroll feed.
  if (coarse) {
    let lastY = window.scrollY;
    let lastT = performance.now();
    const onScroll = () => {
      const now = performance.now();
      const y = window.scrollY;
      const dt = Math.max(8, now - lastT);
      const velocity = ((y - lastY) / dt) * 16.67;
      lastY = y;
      lastT = now;
      feedVelocity(velocity);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return {
      lenis: null,
      destroy: () => {
        window.removeEventListener("scroll", onScroll);
      },
    };
  }

  const lenis = new Lenis({
    autoRaf: false,
    duration: 1.15,
    smoothWheel: true,
  });

  lenis.on("scroll", (e: { velocity: number }) => {
    ScrollTrigger.update();
    feedVelocity(e.velocity);
  });

  const onTick = (time: number) => {
    lenis.raf(time * 1000);
  };

  gsap.ticker.add(onTick);

  return {
    lenis,
    destroy: () => {
      gsap.ticker.remove(onTick);
      lenis.destroy();
    },
  };
}
