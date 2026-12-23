import "../../vendor/scrollcraft.js";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { ScrollCraftInstance } from "../../types/scrollcraft";
import { onVelocity } from "../core/velocity-bus";

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function initPosterInterlude(
  reduced: boolean,
  coarse: boolean,
  _lowMem: boolean
): () => void {
  const scope = document.querySelector<HTMLElement>("[data-sc-scope]");
  const root = scope?.querySelector<HTMLElement>("[data-poster-root]");
  const stage = root?.querySelector<HTMLElement>("[data-sc-stage]");

  if (!scope || !root || !stage) {
    return () => {};
  }

  const smallMQ = window.matchMedia("(max-width: 860px)");
  const fineMQ = window.matchMedia("(hover: hover) and (pointer: fine)");

  const syncSpan = () => {
    const isNarrow = coarse || smallMQ.matches;
    root.setAttribute("data-sc-span", isNarrow ? "2.2" : "2.8");
  };

  // Lazy preload coordination: only decode cutout + rim once user approaches #poster-stage
  // (~900px ahead), keeping mobile boot RAM completely free of poster bitmaps.
  let preloadStarted = false;
  const startPreload = () => {
    if (preloadStarted) return;
    preloadStarted = true;
    const imgs = Array.from(
      root.querySelectorAll<HTMLImageElement>("img[data-poster-subject], img[data-poster-rim]")
    );
    Promise.all(
      imgs.map((img) => {
        if (img.loading === "lazy") img.loading = "eager";
        return img.complete
          ? Promise.resolve()
          : typeof img.decode === "function"
            ? img.decode().catch(() => {})
            : new Promise<void>((res) => {
                img.addEventListener("load", () => res(), { once: true });
                img.addEventListener("error", () => res(), { once: true });
              });
      })
    ).then(() => {
      root.classList.add("is-ready");
    });
  };

  let lastClip = "";
  let lastFrameTx = "";
  let vignetteOff = false;
  let isLiveClass = false;

  // Pure deterministic 8-plane state mapper for any normalized vp in [0, 1]
  const applyFrame = (vp: number, leanX: number, leanY: number, vel: number, isNarrow: boolean) => {
    const p = clamp01(vp);
    const u = (p - 0.5) * 2; // -1 entry -> 0 peak -> +1 exit
    const lx = isNarrow ? 0 : leanX;
    const ly = isNarrow ? 0 : leanY;

    // Gallery-frame curtain open (0..0.24) and gallery-print exit (0.72..0.99)
    const entryT = 1 - smoothstep(0.0, 0.24, p);
    const exitT = smoothstep(0.72, 0.99, p);
    const edgeFactor = Math.max(entryT, exitT);

    // Avoid allocating a fullscreen clip-path + transform render surface through active middle (0.24..0.72)
    let frameClip = "none";
    let frameTx = "none";
    if (edgeFactor >= 0.002) {
      const frameIx = mix(0, isNarrow ? 3.5 : 6.5, edgeFactor);
      const frameIy = mix(0, isNarrow ? 4.5 : 7.5, edgeFactor);
      const frameR = mix(0, isNarrow ? 16 : 24, edgeFactor);
      const frameScale = 1 - entryT * 0.045 - exitT * 0.065;
      frameClip = `inset(${frameIy.toFixed(2)}% ${frameIx.toFixed(2)}% ${frameIy.toFixed(2)}% ${frameIx.toFixed(2)}% round ${frameR.toFixed(1)}px)`;
      frameTx = `scale(${frameScale.toFixed(4)})`;
    }

    const frameOp = 1 - entryT * 0.14 - exitT * 0.2;
    const vignetteOp = edgeFactor * 0.55;

    // Plane 1: Split horizon shift
    const horizonY = -u * (isNarrow ? 24 : 38) - ly * 10;

    // Plane 2: Opposing drift on monumental white AEMEATH + WAVES behind Aemeath
    const word1X = -u * (isNarrow ? 32 : 74) - lx * 26;
    const word1Y = entryT * -34 + exitT * 26 - ly * 12;
    const word1S = 0.96 + (1 - Math.abs(u)) * 0.055;

    const word2X = u * (isNarrow ? 28 : 64) - lx * 34;
    const word2Y = -u * (isNarrow ? 20 : 34) + entryT * 36 - ly * 16;
    const word2S =
      0.94 +
      smoothstep(0.04, 0.5, p) * 0.09 -
      smoothstep(0.58, 1.0, p) * 0.06 +
      Math.abs(vel) * 0.025;

    // Plane 3: Sweeping orbit arcs
    const arcsRot = -14 + p * 28 + lx * 3.5;
    const arcsX = -lx * 18;
    const arcsY = -u * (isNarrow ? 28 : 46) - ly * 14;

    // Plane 4: Pitching 3D black perspective floor (WUWA)
    const floorRx =
      66 -
      smoothstep(0.0, 0.5, p) * 12 +
      smoothstep(0.55, 1.0, p) * 9 -
      ly * 4.5;
    const floorX = -u * (isNarrow ? 36 : 82) + lx * 14;
    const floorY = entryT * 32 - exitT * 18 + ly * 8;

    // Plane 6: Focal subject (Aemeath cutout grounded on vaulting box & loafers)
    const subjX = lx * 18;
    const subjY = entryT * (isNarrow ? 44 : 62) - exitT * (isNarrow ? 16 : 24) + ly * 12;
    const subjS =
      0.91 +
      smoothstep(0.0, 0.48, p) * 0.11 -
      smoothstep(0.62, 1.0, p) * 0.06;
    const subjRy = -u * (isNarrow ? 2.0 : 4.2) + lx * 5.2;
    const subjRx = entryT * 4.2 - exitT * 2.8 - ly * 3.2;

    // Plane 5: Offset editorial violet sticker rim separating in 3D behind Aemeath
    const baseRimX = isNarrow ? -8 : -11;
    const baseRimY = isNarrow ? 6 : 8;
    const rimX = subjX + baseRimX - u * (isNarrow ? 6 : 10) - lx * 14;
    const rimY = subjY + baseRimY + entryT * 16 - ly * 10;
    const rimS = subjS * (0.992 - Math.abs(u) * 0.008);

    // Plane 7: Foreground editorial graphic accents (strongest restrained parallax)
    const fgX = lx * 30;
    const fgY = entryT * 54 - exitT * 68 - u * (isNarrow ? 16 : 28) + ly * 20;
    const fgOp = smoothstep(0.04, 0.22, p) * (1 - smoothstep(0.78, 0.97, p));

    // Aemeath's iconic paper plane glides & banks cleanly upward across the horizon as you scroll
    const planeX = u * (isNarrow ? 18 : 42) + lx * 14;
    const planeY = -u * (isNarrow ? 26 : 56) - Math.sin(p * Math.PI) * 14 + ly * 10;
    const planeRot = -14 + p * 18 + lx * 5 - ly * 4;
    const planeS = 0.92 + Math.sin(p * Math.PI) * 0.14;

    const s = stage.style;
    if (frameClip !== lastClip) {
      lastClip = frameClip;
      s.setProperty("--p-frame-clip", frameClip);
    }
    if (frameTx !== lastFrameTx) {
      lastFrameTx = frameTx;
      s.setProperty("--p-frame-tx", frameTx);
    }
    const nextVigOff = vignetteOp < 0.005;
    if (nextVigOff !== vignetteOff) {
      vignetteOff = nextVigOff;
      root.classList.toggle("is-vignette-off", vignetteOff);
    }

    s.setProperty("--p-frame-op", frameOp.toFixed(3));
    if (!nextVigOff) {
      s.setProperty("--p-vignette-op", vignetteOp.toFixed(3));
    }
    s.setProperty("--p-horizon-y", `${horizonY.toFixed(1)}px`);
    s.setProperty("--p-word1-x", `${word1X.toFixed(1)}px`);
    s.setProperty("--p-word1-y", `${word1Y.toFixed(1)}px`);
    s.setProperty("--p-word1-s", word1S.toFixed(4));
    s.setProperty("--p-word2-x", `${word2X.toFixed(1)}px`);
    s.setProperty("--p-word2-y", `${word2Y.toFixed(1)}px`);
    s.setProperty("--p-word2-s", word2S.toFixed(4));
    s.setProperty("--p-arcs-rot", `${arcsRot.toFixed(2)}deg`);
    s.setProperty("--p-arcs-x", `${arcsX.toFixed(1)}px`);
    s.setProperty("--p-arcs-y", `${arcsY.toFixed(1)}px`);
    s.setProperty("--p-floor-rx", `${floorRx.toFixed(2)}deg`);
    s.setProperty("--p-floor-x", `${floorX.toFixed(1)}px`);
    s.setProperty("--p-floor-y", `${floorY.toFixed(1)}px`);
    s.setProperty("--p-subj-x", `${subjX.toFixed(1)}px`);
    s.setProperty("--p-subj-y", `${subjY.toFixed(1)}px`);
    s.setProperty("--p-subj-s", subjS.toFixed(4));
    s.setProperty("--p-subj-ry", `${subjRy.toFixed(2)}deg`);
    s.setProperty("--p-subj-rx", `${subjRx.toFixed(2)}deg`);
    s.setProperty("--p-rim-x", `${rimX.toFixed(1)}px`);
    s.setProperty("--p-rim-y", `${rimY.toFixed(1)}px`);
    s.setProperty("--p-rim-s", rimS.toFixed(4));
    s.setProperty("--p-fg-x", `${fgX.toFixed(1)}px`);
    s.setProperty("--p-fg-y", `${fgY.toFixed(1)}px`);
    s.setProperty("--p-fg-op", fgOp.toFixed(3));
    s.setProperty("--p-plane-x", `${planeX.toFixed(1)}px`);
    s.setProperty("--p-plane-y", `${planeY.toFixed(1)}px`);
    s.setProperty("--p-plane-rot", `${planeRot.toFixed(2)}deg`);
    s.setProperty("--p-plane-s", planeS.toFixed(4));
  };

  // Reduced motion: render crisp static peak poster (vp = 0.50), zero pin travel, zero rAF loop
  if (reduced) {
    startPreload();
    root.dataset.scVp = "0.5000";
    return () => {};
  }

  // Mount untouched nateherkai/scroll-craft engine strictly on [data-sc-scope]
  let sc: ScrollCraftInstance | null = null;
  let act: ScrollCraftInstance["acts"][number] | null = null;

  const mountEngine = () => {
    sc?.destroy();
    sc = null;
    syncSpan();
    if (window.ScrollCraft) {
      sc = window.ScrollCraft.mount(scope);
    }
    act = sc?.acts[0] ?? null;
  };
  mountEngine();

  let curP = act ? act.vp : 0;
  let curLeanX = 0;
  let curLeanY = 0;
  let velTarget = 0;
  let velSmooth = 0;
  let needsDraw = true;
  let rafId = 0;
  let pendingFrames = 0;
  let dead = false;
  let lastWidth = window.innerWidth;

  const syncLiveClass = (live: boolean) => {
    if (live !== isLiveClass) {
      isLiveClass = live;
      root.classList.toggle("is-live", live);
      if (live) startPreload();
    }
  };

  const readPointerLean = (): [number, number] => {
    if (coarse || !fineMQ.matches) return [0, 0];
    const mx = parseFloat(stage.style.getPropertyValue("--sc-mx"));
    const my = parseFloat(stage.style.getPropertyValue("--sc-my"));
    if (Number.isNaN(mx) || Number.isNaN(my)) return [0, 0];
    return [(mx - 0.5) * 2, (my - 0.5) * 2];
  };

  // On-demand rAF loop: sleeps completely (0% CPU) once settled or offscreen!
  const loop = () => {
    rafId = 0;
    if (dead || !act) return;
    if (pendingFrames > 0) pendingFrames -= 1;

    const live = act.live;
    syncLiveClass(live);

    const targetP = act.vp;
    const isNarrow = coarse || smallMQ.matches;
    const lerpRate = isNarrow ? 0.18 : 0.14;
    const [targetLX, targetLY] = live ? readPointerLean() : [0, 0];

    const dp = targetP - curP;
    const dlx = targetLX - curLeanX;
    const dly = targetLY - curLeanY;
    const dv = velTarget - velSmooth;

    const moving =
      Math.abs(dp) > 0.00015 ||
      Math.abs(dlx) > 0.0005 ||
      Math.abs(dly) > 0.0005 ||
      Math.abs(dv) > 0.0005 ||
      Math.abs(velTarget) > 0.0005;

    if (!live && !needsDraw && Math.abs(dp) <= 0.0002) {
      if (pendingFrames > 0) rafId = window.requestAnimationFrame(loop);
      return;
    }

    if (moving || needsDraw) {
      curP = Math.abs(dp) <= 0.00015 ? targetP : curP + dp * lerpRate;
      curLeanX = Math.abs(dlx) <= 0.0005 ? targetLX : curLeanX + dlx * 0.12;
      curLeanY = Math.abs(dly) <= 0.0005 ? targetLY : curLeanY + dly * 0.12;
      velSmooth = Math.abs(dv) <= 0.0005 ? velTarget : velSmooth + dv * 0.12;
      velTarget = Math.abs(velTarget) < 0.0005 ? 0 : velTarget * 0.9;

      if (live || needsDraw) {
        applyFrame(curP, curLeanX, curLeanY, velSmooth, isNarrow);
        root.dataset.scVp = curP.toFixed(4);
        needsDraw = false;
      }

      // Keep ticking only while still converging toward target
      if (
        pendingFrames > 0 ||
        Math.abs(targetP - curP) > 0.00015 ||
        Math.abs(targetLX - curLeanX) > 0.0005 ||
        Math.abs(targetLY - curLeanY) > 0.0005 ||
        Math.abs(velTarget - velSmooth) > 0.0005 ||
        Math.abs(velTarget) > 0.0005
      ) {
        rafId = window.requestAnimationFrame(loop);
      }
    } else if (pendingFrames > 0) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  const wake = () => {
    if (dead) return;
    // Always inspect at least 2 frames so scrollcraft.js's own rAF read() settles first
    // even after breakpoint remount changes listener registration order.
    pendingFrames = 2;
    if (!rafId) {
      rafId = window.requestAnimationFrame(loop);
    }
  };

  // Immediate first-frame sync so there is zero jump on entry
  syncLiveClass(Boolean(act?.live));
  applyFrame(curP, 0, 0, 0, coarse || smallMQ.matches);
  root.dataset.scVp = curP.toFixed(4);

  const onScroll = () => wake();
  window.addEventListener("scroll", onScroll, { passive: true });

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !act?.live) return;
    wake();
  };
  if (!coarse && fineMQ.matches) {
    window.addEventListener("pointermove", onPointerMove, { passive: true });
  }

  const unsubVel = onVelocity((v) => {
    if (!act?.live) return;
    velTarget = clamp(v / 45, -1, 1);
    wake();
  });

  const onRefresh = () => {
    const isNarrow = coarse || smallMQ.matches;
    if (isNarrow && Math.abs(window.innerWidth - lastWidth) <= 2) {
      return;
    }
    lastWidth = window.innerWidth;
    sc?.layout();
    needsDraw = true;
    wake();
  };
  ScrollTrigger.addEventListener("refresh", onRefresh);

  // scrollcraft.js parses data-sc-span only during mount(); remount cleanly when crossing 860px
  const onBreakpointChange = () => {
    lastWidth = window.innerWidth;
    mountEngine();
    if (act) {
      curP = act.vp;
      curLeanX = 0;
      curLeanY = 0;
    }
    needsDraw = true;
    wake();
    ScrollTrigger.refresh();
  };
  smallMQ.addEventListener("change", onBreakpointChange);

  // Ignore mobile URL-bar height-only changes (matches scrollcraft.js's own mobile guard
  // so the stage never jumps vertically under the user's thumb while scrolling).
  const ro = new ResizeObserver(() => {
    const isNarrow = coarse || smallMQ.matches;
    if (isNarrow && Math.abs(window.innerWidth - lastWidth) <= 2) {
      return;
    }
    lastWidth = window.innerWidth;
    sc?.layout();
    needsDraw = true;
    wake();
  });
  ro.observe(stage);

  // Approach observer: pre-decode poster WebP ~900px ahead & wake seamlessly on approach
  let approachIo: IntersectionObserver | null = null;
  if ("IntersectionObserver" in window) {
    approachIo = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          startPreload();
          needsDraw = true;
          wake();
        }
      },
      { rootMargin: "900px 0px" }
    );
    approachIo.observe(root);
  } else {
    startPreload();
  }

  return () => {
    dead = true;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("pointermove", onPointerMove);
    approachIo?.disconnect();
    ro.disconnect();
    smallMQ.removeEventListener("change", onBreakpointChange);
    ScrollTrigger.removeEventListener("refresh", onRefresh);
    unsubVel();
    root.classList.remove("is-live", "is-vignette-off");
    sc?.destroy();
    sc = null;
  };
}
