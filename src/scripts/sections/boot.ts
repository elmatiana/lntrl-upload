import gsap from "gsap";
import { scrambleByProgress } from "../fx/scramble";

type LineAnim = {
  chars: HTMLElement[];
  initVars: gsap.TweenVars;
  enterVars: gsap.TweenVars;
  offset: string;
};

function setupHeroCharLines(): LineAnim[] {
  const lineAnims: LineAnim[] = [
    {
      chars: [],
      initVars: { yPercent: -150, rotation: -10, skewX: -8, opacity: 1 },
      enterVars: { yPercent: 0, rotation: 0, skewX: 0, stagger: 0.05, duration: 0.95, ease: "expo.out" },
      offset: "<0.08",
    },
    {
      chars: [],
      initVars: { yPercent: 150, skewX: 18, opacity: 1 },
      enterVars: { yPercent: 0, skewX: 0, stagger: 0.05, duration: 0.9, ease: "expo.out" },
      offset: "<0.06",
    },
    {
      chars: [],
      initVars: { yPercent: 130, scale: 0.35, rotation: -16, opacity: 1 },
      enterVars: { yPercent: 0, scale: 1, rotation: 0, stagger: 0.1, duration: 0.85, ease: "back.out(1.65)" },
      offset: "<0.05",
    },
  ];

  const lines = gsap.utils.toArray<HTMLElement>("[data-split-text] .reveal-line");
  lines.forEach((line, i) => {
    const cfg = lineAnims[Math.min(i, lineAnims.length - 1)];
    if (!line.querySelector(".char")) {
      const text = line.textContent ?? "";
      line.textContent = "";
      for (const ch of text) {
        const span = document.createElement("span");
        span.className = "char";
        span.textContent = ch === " " ? "\u00A0" : ch;
        line.appendChild(span);
      }
    }
    cfg.chars = Array.from(line.querySelectorAll<HTMLElement>(".char"));
    gsap.set(cfg.chars, cfg.initVars);
  });

  return lineAnims;
}

export function initBoot(reduced: boolean): () => void {
  const overlay = document.getElementById("page-transition");

  if (reduced || !overlay) {
    if (overlay) {
      overlay.style.display = "none";
      overlay.innerHTML = "";
    }
    document.dispatchEvent(new CustomEvent("boot-complete"));
    return () => {};
  }

  const lineAnims = setupHeroCharLines();
  const statNums = gsap.utils.toArray<HTMLElement>(".editorial-stat-num");
  const content = overlay.querySelector<HTMLElement>(".pt-content");
  const mascotWrap = overlay.querySelector<HTMLElement>("#pt-mascot");
  const footerBar = overlay.querySelector<HTMLElement>(".pt-footer-bar");
  const labelTxt = overlay.querySelector<HTMLElement>("#pt-label-text");
  const counterNum = overlay.querySelector<HTMLElement>("#pt-counter-num");

  // Vector rig sub-parts inside MascotVector.astro
  const haloArc = overlay.querySelector<SVGPathElement>(".mv-halo-arc");
  const haloStar = overlay.querySelector<SVGGElement>(".mv-halo-star");
  const handPlane = overlay.querySelector<SVGGElement>(".mv-paper-plane");
  const windArcs = overlay.querySelectorAll<SVGPathElement>(".mv-wind-arc");
  const wuussh = overlay.querySelector<SVGGElement>(".mv-wuussh");
  const heartGem = overlay.querySelector<SVGPathElement>(".mv-heart-gem");

  // Portal SVG stage elements
  const flightPath = overlay.querySelector<SVGPathElement>("#pt-flight-path");
  const flightCore = overlay.querySelector<SVGPathElement>("#pt-flight-core");
  const flyingPlane = overlay.querySelector<SVGGElement>("#pt-flying-plane");
  const backdropPath = overlay.querySelector<SVGPathElement>("#pt-backdrop");
  const portalRing = overlay.querySelector<SVGGElement>("#pt-portal-ring");

  const pathLen = flightPath ? Math.ceil(flightPath.getTotalLength()) : 1200;

  if (mascotWrap) gsap.set(mascotWrap, { opacity: 0, scale: 0.78, y: 35, rotation: -6 });
  if (footerBar) gsap.set(footerBar, { opacity: 0, y: 24 });
  if (haloArc) gsap.set(haloArc, { strokeDashoffset: 280 });
  if (haloStar) gsap.set(haloStar, { scale: 0, transformOrigin: "center center" });
  if (wuussh) gsap.set(wuussh, { opacity: 0, scale: 0.6, y: 10 });
  if (handPlane) gsap.set(handPlane, { x: 18, y: -14, rotation: -6, scale: 0.92 });
  if (windArcs.length) gsap.set(windArcs, { opacity: 0 });
  if (statNums.length) gsap.set(statNums, { y: 30, opacity: 0 });

  if (flightPath) {
    gsap.set(flightPath, {
      strokeDasharray: pathLen,
      strokeDashoffset: pathLen,
      opacity: 1,
    });
  }
  if (flightCore) {
    gsap.set(flightCore, { opacity: 0 });
  }
  if (flyingPlane) {
    gsap.set(flyingPlane, { opacity: 0, scale: 1.15 });
  }

  const progressState = { p: 0 };
  const flightState = { t: 0 };
  const portalState = { s: 0, rot: 0 };
  let lastCounterStr = "";
  let lastLabelStr = "";

  // Evenodd path cutout replaces heavy fullscreen SVG <mask> (saves ~12MB mobile VRAM, pixel-identical)
  const OUTER_RECT = "M -2000 -2000 H 3000 V 3000 H -2000 Z";
  const setPortalScale = (scaleVal: number, rotVal: number) => {
    if (backdropPath) {
      if (scaleVal <= 0.002) {
        backdropPath.setAttribute("d", OUTER_RECT);
      } else {
        const rad = (rotVal * Math.PI) / 180;
        const c = Math.cos(rad) * scaleVal;
        const s = Math.sin(rad) * scaleVal;
        const tx = (x: number, y: number) => (500 + x * c - y * s).toFixed(1);
        const ty = (x: number, y: number) => (500 + x * s + y * c).toFixed(1);
        backdropPath.setAttribute(
          "d",
          `${OUTER_RECT} M ${tx(0, -100)} ${ty(0, -100)} Q ${tx(18, -18)} ${ty(18, -18)} ${tx(100, 0)} ${ty(100, 0)} Q ${tx(18, 18)} ${ty(18, 18)} ${tx(0, 100)} ${ty(0, 100)} Q ${tx(-18, 18)} ${ty(-18, 18)} ${tx(-100, 0)} ${ty(-100, 0)} Q ${tx(-18, -18)} ${ty(-18, -18)} ${tx(0, -100)} ${ty(0, -100)} Z`
        );
      }
    }
    if (portalRing) {
      portalRing.setAttribute(
        "transform",
        `translate(500, 500) rotate(${rotVal.toFixed(1)}) scale(${scaleVal.toFixed(3)})`
      );
    }
  };

  const tl = gsap.timeline({
    defaults: { ease: "expo.inOut" },
    onComplete: () => {
      if (counterNum) counterNum.textContent = "100";
      if (labelTxt) labelTxt.textContent = "LINATURIAL";
      overlay.style.display = "none";
      // Free full boot SVG + mascot DOM & infinite CSS animations immediately after reveal
      overlay.innerHTML = "";
      document.dispatchEvent(new CustomEvent("boot-complete"));
    },
  });

  // 1. Vector Chibi Mascot pops in + Halo draws itself + Counter 00 -> 100
  if (mascotWrap) {
    tl.to(
      mascotWrap,
      { opacity: 1, scale: 1, y: 0, rotation: 0, duration: 0.65, ease: "back.out(1.6)" },
      0.05
    );
  }
  if (footerBar) {
    tl.to(footerBar, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }, 0.12);
  }
  if (haloArc) {
    tl.to(haloArc, { strokeDashoffset: 0, duration: 0.78, ease: "power2.out" }, 0.15);
  }
  if (haloStar) {
    tl.to(haloStar, { scale: 1, rotation: 360, duration: 0.6, ease: "back.out(2)" }, 0.3);
  }
  if (heartGem) {
    tl.fromTo(
      heartGem,
      { scale: 0.7, transformOrigin: "center center" },
      { scale: 1.15, duration: 0.36, yoyo: true, repeat: 1, ease: "sine.inOut" },
      0.35
    );
  }

  // Smooth 00 -> 100% progress + LINATURIAL decode
  tl.to(
    progressState,
    {
      p: 1,
      duration: 1.1,
      ease: "power2.inOut",
      onUpdate: () => {
        if (counterNum) {
          const val = Math.round(progressState.p * 100);
          const nextStr = val < 10 ? `0${val}` : String(val);
          if (nextStr !== lastCounterStr) {
            lastCounterStr = nextStr;
            counterNum.textContent = nextStr;
          }
        }
        if (labelTxt) {
          const nextLabel = scrambleByProgress("LINATURIAL", progressState.p);
          if (nextLabel !== lastLabelStr) {
            lastLabelStr = nextLabel;
            labelTxt.textContent = nextLabel;
          }
        }
      },
      onComplete: () => {
        if (counterNum) counterNum.textContent = "100";
        if (labelTxt) labelTxt.textContent = "LINATURIAL";
      },
    },
    0.1
  );

  // 2. Wind-up & "wuussh~" on Mascot's hand plane
  if (handPlane) {
    tl.to(
      handPlane,
      { x: 24, y: -18, rotation: -10, scale: 1, duration: 0.34, ease: "power2.out" },
      0.7
    );
  }
  if (wuussh) {
    tl.to(
      wuussh,
      { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: "back.out(2)" },
      0.75
    );
  }
  if (windArcs.length) {
    tl.to(windArcs, { opacity: 1, stagger: 0.05, duration: 0.22 }, 0.8);
  }

  // 3. Hand plane releases into the curved SVG flight path -> loops to center (500, 500)
  tl.addLabel("flight", 1.12);

  if (handPlane) {
    tl.to(
      handPlane,
      { x: -75, y: 55, opacity: 0, duration: 0.16, ease: "power2.in" },
      "flight"
    );
  }

  if (content) {
    tl.to(
      content,
      { scale: 0.9, opacity: 0, duration: 0.38, ease: "power2.inOut" },
      "flight+=0.12"
    );
  }

  if (flightPath && flyingPlane) {
    tl.set(flyingPlane, { opacity: 1 }, "flight+=0.06");
    if (flightCore) {
      tl.to(flightCore, { opacity: 0.75, duration: 0.2 }, "flight+=0.1");
    }

    tl.to(
      flightState,
      {
        t: 1,
        duration: 0.68,
        ease: "power2.inOut",
        onUpdate: () => {
          const curLen = flightState.t * pathLen;
          const pt = flightPath.getPointAtLength(curLen);
          const nextPt = flightPath.getPointAtLength(Math.min(pathLen, curLen + 4));
          const angle = Math.atan2(nextPt.y - pt.y, nextPt.x - pt.x) * (180 / Math.PI);

          flightPath.style.strokeDashoffset = String(Math.max(0, pathLen - curLen));
          flyingPlane.setAttribute(
            "transform",
            `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${angle.toFixed(1)}) scale(1.25)`
          );
        },
      },
      "flight+=0.06"
    );
  }

  // 4. Plane hits center (500, 500) -> 4-Point Celestial Star Portal bursts open revealing Hero!
  tl.addLabel("portal", "flight+=0.7");

  if (flyingPlane && flightPath && flightCore) {
    tl.to(
      [flyingPlane, flightPath, flightCore],
      { opacity: 0, duration: 0.18, ease: "power2.out" },
      "portal"
    );
  }

  if (portalRing) {
    tl.set(portalRing, { opacity: 1 }, "portal");
  }

  tl.to(
    portalState,
    {
      s: 18,
      rot: 45,
      duration: 0.88,
      ease: "expo.inOut",
      onUpdate: () => {
        setPortalScale(portalState.s, portalState.rot);
      },
    },
    "portal"
  );

  // 5. Hero 3-line character entrance synchronized as the Star Portal opens
  lineAnims.forEach((cfg) => {
    if (!cfg.chars.length) return;
    tl.to(cfg.chars, cfg.enterVars, cfg.offset);
  });

  if (statNums.length) {
    tl.to(
      statNums,
      { y: 0, opacity: 1, duration: 0.8, stagger: 0.1, ease: "power3.out" },
      "-=0.6"
    );
  }

  return () => {
    tl.kill();
    if (overlay) {
      overlay.style.display = "none";
      overlay.innerHTML = "";
    }
  };
}
