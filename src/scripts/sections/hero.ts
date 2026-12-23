import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { onVelocity, decayVelocity } from "../core/velocity-bus";
import { initLiquidReveal } from "../fx/liquid-reveal";

type NekoController = {
  reactToAccessory: (accId: string) => void;
  reactToOverdrive: () => void;
  cleanup: () => void;
};

function initHeroNeko(reduced = false, coarse = false, lowMem = false): NekoController {
  const cleanups: Array<() => void> = [];
  const nekoBtn = document.querySelector<HTMLButtonElement>("[data-hero-neko]");
  const heroSection = document.querySelector<HTMLElement>("#top");

  if (!nekoBtn) {
    return {
      reactToAccessory: () => {},
      reactToOverdrive: () => {},
      cleanup: () => {},
    };
  }

  const tailEl = nekoBtn.querySelector<SVGGElement>("[data-neko-tail]");
  const bodyEl = nekoBtn.querySelector<SVGGElement>("[data-neko-body]");
  const headEl = nekoBtn.querySelector<SVGGElement>("[data-neko-head]");
  const earLEl = nekoBtn.querySelector<SVGGElement>("[data-neko-ear-l]");
  const earREl = nekoBtn.querySelector<SVGGElement>("[data-neko-ear-r]");
  const pupilsEl = nekoBtn.querySelector<SVGGElement>("[data-neko-pupils]");
  const eyesOpenEl = nekoBtn.querySelector<SVGGElement>("[data-neko-eyes-open]");
  const eyesHappyEl = nekoBtn.querySelector<SVGGElement>("[data-neko-eyes-happy]");
  const pawLEl = nekoBtn.querySelector<SVGGElement>("[data-neko-paw-l]");
  const pawREl = nekoBtn.querySelector<SVGGElement>("[data-neko-paw-r]");
  const speechEl = nekoBtn.querySelector<SVGGElement>("[data-neko-speech]");
  const speechTextEl = nekoBtn.querySelector<SVGTextElement>("[data-neko-speech-text]");
  const sparklesEl = nekoBtn.querySelector<SVGGElement>("[data-neko-sparkles]");

  const phrases = ["NYAA~ ✦", "PURRR~ ♥", "MEOW!! ✦", "ROMCOM? ♪"];
  let phraseIdx = 0;
  let speechTimer: number | undefined;
  let eyeTimer: number | undefined;
  let isHeroVisible = true;

  const showHappyEyes = (durationMs = 520) => {
    if (!eyesOpenEl || !eyesHappyEl) return;
    eyesOpenEl.style.opacity = "0";
    eyesHappyEl.style.opacity = "1";
    if (eyeTimer !== undefined) window.clearTimeout(eyeTimer);
    eyeTimer = window.setTimeout(() => {
      eyesOpenEl.style.opacity = "1";
      eyesHappyEl.style.opacity = "0";
    }, durationMs);
  };

  const popSpeech = (text: string, holdMs = 1150) => {
    if (!speechEl || !speechTextEl) return;
    speechTextEl.textContent = text;
    if (speechTimer !== undefined) window.clearTimeout(speechTimer);

    if (reduced) {
      speechEl.style.opacity = "1";
    } else {
      gsap.fromTo(
        speechEl,
        { opacity: 0, scale: 0.45, y: 10, svgOrigin: "104 60" },
        { opacity: 1, scale: 1, y: 0, svgOrigin: "104 60", duration: 0.34, ease: "back.out(2.2)", overwrite: true }
      );
    }

    speechTimer = window.setTimeout(() => {
      if (reduced) {
        speechEl.style.opacity = "0";
      } else {
        gsap.to(speechEl, { opacity: 0, scale: 0.8, y: 4, svgOrigin: "104 60", duration: 0.22, ease: "power2.in", overwrite: true });
      }
    }, holdMs);
  };

  const animateJumpAndWave = (strong = false) => {
    if (reduced) return;
    if (headEl && bodyEl) {
      gsap.fromTo(
        [bodyEl, headEl],
        { y: 0 },
        {
          y: strong ? -10 : -5,
          duration: 0.18,
          yoyo: true,
          repeat: 1,
          ease: "power2.out",
          overwrite: "auto",
        }
      );
    }
    if (earLEl && earREl) {
      gsap.fromTo(
        earLEl,
        { rotation: 0, svgOrigin: "172 78" },
        { rotation: -12, svgOrigin: "172 78", duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out", overwrite: "auto" }
      );
      gsap.fromTo(
        earREl,
        { rotation: 0, svgOrigin: "238 78" },
        { rotation: 12, svgOrigin: "238 78", duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out", overwrite: "auto" }
      );
    }
    if (pawREl) {
      gsap.fromTo(
        pawREl,
        { y: 0, rotation: 0, svgOrigin: "230 197" },
        { y: -8, rotation: -14, svgOrigin: "230 197", duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out", overwrite: "auto" }
      );
    }
  };

  const onNekoClick = () => {
    const msg = phrases[phraseIdx % phrases.length];
    phraseIdx += 1;
    popSpeech(msg, 1200);
    showHappyEyes(620);
    animateJumpAndWave(true);
  };

  nekoBtn.addEventListener("click", onNekoClick);
  cleanups.push(() => {
    nekoBtn.removeEventListener("click", onNekoClick);
    if (speechTimer !== undefined) window.clearTimeout(speechTimer);
    if (eyeTimer !== undefined) window.clearTimeout(eyeTimer);
  });

  if (!reduced) {
    // Continuous idle tail sway & breathing
    const idleTweens: gsap.core.Tween[] = [];
    if (tailEl) {
      idleTweens.push(
        gsap.fromTo(
          tailEl,
          { rotation: -6, svgOrigin: "162 188" },
          { rotation: 8, svgOrigin: "162 188", duration: 1.9, ease: "sine.inOut", yoyo: true, repeat: -1 }
        )
      );
    }
    if (bodyEl) {
      idleTweens.push(
        gsap.fromTo(
          bodyEl,
          { scaleY: 0.985, svgOrigin: "205 196" },
          { scaleY: 1.02, svgOrigin: "205 196", duration: 1.55, ease: "sine.inOut", yoyo: true, repeat: -1 }
        )
      );
    }
    if (sparklesEl) {
      idleTweens.push(
        gsap.fromTo(
          sparklesEl,
          { y: -3 },
          { y: 4, duration: 1.7, ease: "sine.inOut", yoyo: true, repeat: -1 }
        )
      );
    }

    // Periodic natural blink & ear flick
    const blinkInterval = window.setInterval(() => {
      if (!isHeroVisible) return;
      showHappyEyes(140);
      if (earLEl && earREl) {
        const isLeft = Math.random() > 0.5;
        const targetEar = isLeft ? earLEl : earREl;
        const dir = isLeft ? -9 : 9;
        const origin = isLeft ? "172 78" : "238 78";
        gsap.fromTo(
          targetEar,
          { rotation: 0, svgOrigin: origin },
          { rotation: dir, svgOrigin: origin, duration: 0.12, yoyo: true, repeat: 1, ease: "power2.out", overwrite: "auto" }
        );
      }
    }, 3400);

    // Pause idle animations when hero is scrolled out of view
    let io: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window && heroSection) {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isHeroVisible = entry.isIntersecting;
          for (const tw of idleTweens) {
            if (isHeroVisible) tw.resume();
            else tw.pause();
          }
        },
        { threshold: 0.05 }
      );
      io.observe(heroSection);
    }

    // Desktop cursor tracking for cat pupils & head tilt (cached rect + quickTo)
    if (!coarse && !lowMem && heroSection && pupilsEl && headEl) {
      gsap.set(headEl, { svgOrigin: "205 124" });
      let rect = { cx: 0, cy: 0 };
      const qPupilX = gsap.quickTo(pupilsEl, "x", { duration: 0.25, ease: "power2.out" });
      const qPupilY = gsap.quickTo(pupilsEl, "y", { duration: 0.25, ease: "power2.out" });
      const qHeadRot = gsap.quickTo(headEl, "rotation", { duration: 0.35, ease: "power2.out" });

      const cacheRect = () => {
        const r = nekoBtn.getBoundingClientRect();
        rect = { cx: r.left + r.width * 0.62, cy: r.top + r.height * 0.44 };
      };

      const onHeroEnter = () => {
        cacheRect();
      };

      const onHeroMove = (e: PointerEvent) => {
        if (!rect.cx) cacheRect();
        const dx = (e.clientX - rect.cx) / 260;
        const dy = (e.clientY - rect.cy) / 220;
        qPupilX(gsap.utils.clamp(-4.8, 4.8, dx * 4.8));
        qPupilY(gsap.utils.clamp(-3.5, 3.5, dy * 3.5));
        qHeadRot(gsap.utils.clamp(-5, 5, dx * 4.5));
      };

      const onHeroLeave = () => {
        qPupilX(0);
        qPupilY(0);
        qHeadRot(0);
      };

      heroSection.addEventListener("pointerenter", onHeroEnter, { passive: true });
      heroSection.addEventListener("pointermove", onHeroMove, { passive: true });
      heroSection.addEventListener("pointerleave", onHeroLeave, { passive: true });

      cleanups.push(() => {
        heroSection.removeEventListener("pointerenter", onHeroEnter);
        heroSection.removeEventListener("pointermove", onHeroMove);
        heroSection.removeEventListener("pointerleave", onHeroLeave);
      });
    }

    cleanups.push(() => {
      window.clearInterval(blinkInterval);
      io?.disconnect();
      idleTweens.forEach((tw) => tw.kill());
    });
  }

  return {
    reactToAccessory: (accId: string) => {
      if (accId === "neko") {
        popSpeech("TWIN NEKO!! ♥", 1350);
        showHappyEyes(750);
        animateJumpAndWave(true);
      } else if (accId === "pout") {
        popSpeech("PIPI~?! ✦", 1200);
        animateJumpAndWave(false);
      } else {
        showHappyEyes(320);
        animateJumpAndWave(false);
        if (pawLEl && !reduced) {
          gsap.fromTo(
            pawLEl,
            { y: 0 },
            { y: -5, duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out", overwrite: "auto" }
          );
        }
      }
    },
    reactToOverdrive: () => {
      popSpeech("KYAAA?!! ✦", 1400);
      showHappyEyes(1200);
      animateJumpAndWave(true);
    },
    cleanup: () => {
      cleanups.forEach((fn) => fn());
    },
  };
}

export function initAvatarDressUp(reduced = false, coarse = false, lowMem = false): () => void {
  const cleanups: Array<() => void> = [];
  const nekoCtrl = initHeroNeko(reduced, coarse, lowMem);
  cleanups.push(nekoCtrl.cleanup);

  const stageBtn = document.querySelector<HTMLButtonElement>("[data-avatar-stage]");
  if (!stageBtn) {
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }

  const cardEl = document.querySelector<HTMLElement>("[data-hero-card]");
  const tiltEl = document.querySelector<HTMLElement>("[data-hero-tilt]");
  const svgEl = stageBtn.querySelector<SVGSVGElement>("[data-avatar-svg]");
  const frameEl = stageBtn.querySelector<HTMLElement>(".hero-avatar__frame");
  const accEls = gsap.utils.toArray<SVGGElement>(".avatar-acc", stageBtn);
  const overdriveEl = stageBtn.querySelector<SVGGElement>("[data-avatar-overdrive]");
  const burstGroup = stageBtn.querySelector<SVGGElement>("[data-avatar-burst]");

  if (accEls.length === 0) {
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }

  // Build 6 pooled SVG star particles once (zero DOM churn on click)
  const burstNodes: SVGPolygonElement[] = [];
  const ns = "http://www.w3.org/2000/svg";
  if (burstGroup && burstGroup.children.length === 0) {
    const colors = ["#ff4d8d", "#7ce8ff", "#ffd166", "#ffffff", "#ff4d8d", "#7ce8ff"];
    for (let i = 0; i < 6; i++) {
      const poly = document.createElementNS(ns, "polygon");
      poly.setAttribute("points", "0,-12 3.5,-3.5 12,0 3.5,3.5 0,12 -3.5,3.5 -12,0 -3.5,-3.5");
      poly.setAttribute("fill", colors[i % colors.length]);
      poly.style.opacity = "0";
      burstGroup.appendChild(poly);
      burstNodes.push(poly);
    }
  }

  const total = accEls.length;
  let currentIdx = 0;
  let bag: number[] = [];
  let rapidCount = 0;
  let lastClickTime = 0;
  let inOverdrive = false;
  let overdriveTimer: number | undefined;

  const refillBag = (excludeIdx: number) => {
    const indices: number[] = [];
    for (let i = 0; i < total; i++) {
      if (i !== excludeIdx) indices.push(i);
    }
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }
    bag = indices;
  };
  refillBag(0);

  const fireBurst = () => {
    if (reduced || burstNodes.length === 0) return;
    burstNodes.forEach((node, i) => {
      const angle = (i / burstNodes.length) * Math.PI * 2 + (Math.random() * 0.4 - 0.2);
      const dist = 145 + (i % 2) * 32;
      const tx = 200 + Math.cos(angle) * dist;
      const ty = 190 + Math.sin(angle) * dist;

      gsap.fromTo(
        node,
        {
          attr: { transform: "translate(200, 190) scale(0.2) rotate(0)" },
          opacity: 1,
        },
        {
          attr: { transform: `translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(1.15) rotate(${90 + i * 30})` },
          opacity: 0,
          duration: 0.52,
          ease: "power2.out",
          overwrite: true,
        }
      );
    });
  };

  const equipAccessory = (nextIdx: number, animate = true) => {
    currentIdx = nextIdx;
    accEls.forEach((el, i) => {
      const active = i === nextIdx;
      el.classList.toggle("is-active", active);
      gsap.set(el, { autoAlpha: active ? 1 : 0 });
    });

    const activeEl = accEls[nextIdx];
    const accId = activeEl.getAttribute("data-acc-id") ?? "";
    nekoCtrl.reactToAccessory(accId);

    if (animate && !reduced) {
      const inner = activeEl.querySelector<SVGGElement>(".avatar-acc__inner") ?? activeEl;
      gsap.fromTo(
        inner,
        { scale: 0.45, y: -22, rotation: nextIdx % 2 === 0 ? -9 : 9, transformOrigin: "200px 180px" },
        {
          scale: 1,
          y: 0,
          rotation: 0,
          duration: 0.46,
          ease: "back.out(2.3)",
          overwrite: true,
        }
      );

      if (frameEl) {
        gsap.fromTo(
          frameEl,
          { scaleX: 1.05, scaleY: 0.95 },
          { scaleX: 1, scaleY: 1, duration: 0.36, ease: "elastic.out(1.1, 0.45)", overwrite: true }
        );
      }

      fireBurst();
    }
  };

  const triggerOverdrive = () => {
    inOverdrive = true;
    accEls.forEach((el) => {
      el.classList.remove("is-active");
      gsap.set(el, { autoAlpha: 0 });
    });
    if (overdriveEl) {
      overdriveEl.classList.add("is-active");
      gsap.set(overdriveEl, { autoAlpha: 1 });
      if (!reduced) {
        gsap.fromTo(
          overdriveEl,
          { scale: 0.5, rotation: -8, transformOrigin: "200px 200px" },
          { scale: 1, rotation: 0, duration: 0.4, ease: "back.out(2.5)", overwrite: true }
        );
      }
    }
    tiltEl?.classList.add("is-overdrive");
    nekoCtrl.reactToOverdrive();

    if (!reduced && tiltEl) {
      gsap.fromTo(
        tiltEl,
        { x: -9 },
        { x: 0, duration: 0.45, ease: "elastic.out(1.5, 0.18)", overwrite: "auto" }
      );
      fireBurst();
    }

    if (overdriveTimer !== undefined) window.clearTimeout(overdriveTimer);
    overdriveTimer = window.setTimeout(() => {
      inOverdrive = false;
      rapidCount = 0;
      if (overdriveEl) {
        overdriveEl.classList.remove("is-active");
        gsap.set(overdriveEl, { autoAlpha: 0 });
      }
      tiltEl?.classList.remove("is-overdrive");
      if (bag.length === 0) refillBag(currentIdx);
      const next = bag.pop() ?? 0;
      equipAccessory(next, true);
    }, 1450);
  };

  const onAvatarClick = () => {
    if (inOverdrive) return;
    const now = performance.now();
    if (now - lastClickTime < 380) {
      rapidCount += 1;
    } else {
      rapidCount = 1;
    }
    lastClickTime = now;

    if (rapidCount >= 12) {
      triggerOverdrive();
      return;
    }

    if (bag.length === 0) {
      refillBag(currentIdx);
    }
    const nextIdx = bag.pop() ?? ((currentIdx + 1) % total);
    equipAccessory(nextIdx, true);
  };

  stageBtn.addEventListener("click", onAvatarClick);
  cleanups.push(() => {
    stageBtn.removeEventListener("click", onAvatarClick);
    if (overdriveTimer !== undefined) window.clearTimeout(overdriveTimer);
  });

  // Desktop 3D Card Tilt & Layered Accessory Depth Parallax (cached rect + quickTo)
  if (!reduced && !coarse && !lowMem && cardEl && tiltEl && svgEl) {
    let rect = { left: 0, top: 0, width: 1, height: 1 };
    const qRotX = gsap.quickTo(tiltEl, "rotationX", { duration: 0.4, ease: "power2.out" });
    const qRotY = gsap.quickTo(tiltEl, "rotationY", { duration: 0.4, ease: "power2.out" });
    const qSvgX = gsap.quickTo(svgEl, "x", { duration: 0.35, ease: "power2.out" });
    const qSvgY = gsap.quickTo(svgEl, "y", { duration: 0.35, ease: "power2.out" });

    const onEnter = () => {
      const r = cardEl.getBoundingClientRect();
      rect = { left: r.left, top: r.top, width: r.width || 1, height: r.height || 1 };
    };

    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      qRotY(gsap.utils.clamp(-6, 6, nx * 9));
      qRotX(gsap.utils.clamp(-6, 6, ny * -9));
      qSvgX(gsap.utils.clamp(-7, 7, nx * 12));
      qSvgY(gsap.utils.clamp(-7, 7, ny * 12));
    };

    const onLeave = () => {
      qRotX(0);
      qRotY(0);
      qSvgX(0);
      qSvgY(0);
    };

    cardEl.addEventListener("pointerenter", onEnter, { passive: true });
    cardEl.addEventListener("pointermove", onMove, { passive: true });
    cardEl.addEventListener("pointerleave", onLeave, { passive: true });

    cleanups.push(() => {
      cardEl.removeEventListener("pointerenter", onEnter);
      cardEl.removeEventListener("pointermove", onMove);
      cardEl.removeEventListener("pointerleave", onLeave);
    });
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export function initHero(lowMem: boolean, coarse = false): () => void {
  const cleanups: Array<() => void> = [];

  cleanups.push(initAvatarDressUp(false, coarse, lowMem));

  // 1. Multi-layer 3D Hero Disassembly on Scroll + Velocity Skew
  const lineA = document.querySelector<HTMLElement>(".hero-line--a");
  const lineB = document.querySelector<HTMLElement>(".hero-line--b");
  const lineC = document.querySelector<HTMLElement>(".hero-line--c");
  const heroTitle = document.querySelector<HTMLElement>("[data-velocity-type]");

  if (lineA && lineB && lineC) {
    const heroScrubTl = gsap.timeline({
      scrollTrigger: {
        trigger: "#top",
        start: "top top",
        end: "bottom top",
        scrub: 0.65,
      },
    });

    heroScrubTl
      .to(lineA, { xPercent: -18, yPercent: -25, rotateZ: -3, ease: "none" }, 0)
      .to(lineB, { xPercent: 22, skewX: -14, ease: "none" }, 0)
      .to(lineC, { yPercent: 32, scale: 1.12, rotateZ: 2, ease: "none" }, 0);

    cleanups.push(() => heroScrubTl.kill());
  }

  // Track whether #top is near the viewport so offscreen marquee & velocity skew use 0% CPU
  const heroSection = document.querySelector<HTMLElement>("#top");
  let heroActive = true;

  if (heroTitle) {
    const setSkew = gsap.quickSetter(heroTitle, "skewX", "deg");
    const unsub = onVelocity((v) => {
      if (!heroActive) return;
      setSkew(gsap.utils.clamp(-12, 12, v * -0.28));
    });
    cleanups.push(unsub);
  }

  // 2. Hero grid parallax
  const grid = document.querySelector<HTMLElement>(".hero-grid-lines");
  if (grid) {
    const tween = gsap.to(grid, {
      y: 150,
      ease: "none",
      scrollTrigger: {
        trigger: "#top",
        start: "top top",
        end: "bottom top",
        scrub: 0.5,
      },
    });
    cleanups.push(() => tween.kill());
  }

  // 3. Marquee with velocity inertia & tilt (pauses automatically when #top leaves viewport)
  const ticker = document.querySelector<HTMLElement>(".skill-ticker");
  const tickerTrack = document.querySelector<HTMLElement>(".skill-ticker__track");
  if (tickerTrack) {
    // Prevent allocating a 9,500px-wide (~28,000px @ DPR 3x) hardware texture on low-RAM phones
    if (coarse || lowMem) {
      gsap.set(tickerTrack, { force3D: false });
    }
    let xPercent = 0;
    let direction = -1;
    let currentBoost = 0;

    const setTrackX = gsap.quickSetter(tickerTrack, "xPercent");
    const setTickerSkew = ticker ? gsap.quickSetter(ticker, "skewX", "deg") : null;

    const unsubVel = onVelocity((v) => {
      if (Math.abs(v) > 0.2) {
        direction = v > 0 ? -1 : 1;
      }
      currentBoost = Math.min(4.0, Math.abs(v) * 0.09);
      if (heroActive && setTickerSkew) {
        setTickerSkew(gsap.utils.clamp(-10, 10, v * 0.2));
      }
    });

    const tickMarquee = () => {
      decayVelocity();
      if (!heroActive) return;
      const speed = 0.05 + currentBoost * 0.1;
      xPercent += speed * direction;
      if (xPercent <= -50) xPercent += 50;
      if (xPercent > 0) xPercent -= 50;
      setTrackX(xPercent);
      currentBoost *= 0.92;
    };

    gsap.ticker.add(tickMarquee);
    cleanups.push(() => {
      unsubVel();
      gsap.ticker.remove(tickMarquee);
    });
  }

  if ("IntersectionObserver" in window && heroSection) {
    const heroIo = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        heroActive = entry.isIntersecting;
        if (!heroActive) {
          if (heroTitle) gsap.set(heroTitle, { skewX: 0 });
          if (ticker) gsap.set(ticker, { skewX: 0 });
        }
      },
      { rootMargin: "200px 0px" }
    );
    heroIo.observe(heroSection);
    cleanups.push(() => heroIo.disconnect());
  }

  // 4. Water Drain Liquid Reveal (3 waves + glossy highlight + bubbles, zero SVG filter)
  const liquidContainer = document.querySelector<HTMLElement>("[data-liquid-reveal]");
  if (liquidContainer) {
    cleanups.push(initLiquidReveal(liquidContainer, lowMem));
  }

  // 5. Extreme Parallax on [data-parallax]
  const parallaxItems = gsap.utils.toArray<HTMLElement>("[data-parallax]");
  const parallaxRange = lowMem ? 26 : 64;
  for (const el of parallaxItems) {
    const tween = gsap.fromTo(
      el,
      { y: parallaxRange },
      {
        y: -parallaxRange,
        ease: "none",
        scrollTrigger: {
          trigger: el,
          start: "top bottom",
          end: "bottom top",
          scrub: 0.75,
        },
      }
    );
    cleanups.push(() => tween.kill());
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
