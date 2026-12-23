import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { createSakuraPool } from "../fx/particles-pool";

export function initGallery(coarse: boolean, lowMem: boolean): () => void {
  const gallery = document.querySelector<HTMLElement>("[data-wife-gallery]");
  const currentEl = document.querySelector<HTMLElement>("[data-wife-current]");
  const segments = gsap.utils.toArray<HTMLElement>("[data-wife-segment]");
  const plane = document.querySelector<HTMLElement>("#wife-plane");
  const particlesEl = document.querySelector<HTMLElement>("#wife-particles");
  const items = gsap.utils.toArray<HTMLElement>(".wife-item");

  if (!gallery || items.length === 0) {
    return () => {};
  }

  const cleanups: Array<() => void> = [];
  // Lightweight pooled sakura (8 on mobile/low-mem, 12 on desktop — zero box-shadow)
  const pool = particlesEl ? createSakuraPool(particlesEl, lowMem ? 8 : 12) : null;

  const restAngles = [0, 4, -3.5, 5, -2.5];

  // Set initial resting deck formation (card 0 on top, cards 1..4 fanned behind)
  items.forEach((card, i) => {
    const img = card.querySelector<HTMLElement>(".wife-image");
    gsap.set(card, {
      xPercent: 0,
      yPercent: Math.min(i * 3.5, 12),
      scale: Math.max(0.84, 1 - i * 0.045),
      rotationZ: restAngles[i % restAngles.length],
      opacity: 1,
    });
    if (img) {
      gsap.set(img, { scale: i === 0 ? 1 : 1.15 });
    }
  });

  if (plane) {
    gsap.set(plane, { x: -80, y: 120, rotation: -12 });
  }

  let activeIdx = 0;
  const updateHeaderState = (idx: number) => {
    if (idx === activeIdx) return;
    activeIdx = idx;
    if (currentEl) {
      currentEl.textContent = `0${idx + 1}`;
      gsap.fromTo(
        currentEl,
        { yPercent: 35, opacity: 0.35 },
        { yPercent: 0, opacity: 1, duration: 0.25, ease: "back.out(2)", overwrite: true }
      );
    }
    for (let i = 0; i < segments.length; i++) {
      segments[i].classList.toggle("is-active", i <= idx);
    }
  };

  // Single timeline for the entire Deck Peel sequence (zero heavy per-frame DOM reads)
  const totalSteps = items.length - 1;
  const scrollMultiplier = coarse ? 1.55 : 2.3;
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: gallery,
      start: "top top",
      end: () => "+=" + Math.round(window.innerHeight * scrollMultiplier),
      pin: true,
      scrub: 0.45,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        const p = self.progress;
        const stepIdx = Math.min(
          items.length - 1,
          Math.max(0, Math.round(p * totalSteps))
        );
        updateHeaderState(stepIdx);
        pool?.update(p);
      },
    },
  });

  // Build sequential peel steps: only 1 outgoing card and 1 incoming card animate per step
  for (let i = 0; i < totalSteps; i++) {
    const currentCard = items[i];
    const nextCard = items[i + 1];
    const nextImg = nextCard.querySelector<HTMLElement>(".wife-image");
    const thirdCard = items[i + 2];
    const exitDir = i % 2 === 0 ? -1 : 1;
    const stepLabel = `step-${i}`;

    tl.addLabel(stepLabel, i);

    // 1. Outgoing top card peels & flies off diagonally like a manga tarot card
    tl.to(
      currentCard,
      {
        xPercent: exitDir * 115,
        yPercent: -110,
        rotationZ: exitDir * 18,
        scale: 1.06,
        opacity: 0,
        duration: 0.85,
        ease: "power2.in",
      },
      stepLabel
    );

    // 2. Next card rises to front focus and straightens out
    tl.to(
      nextCard,
      {
        xPercent: 0,
        yPercent: 0,
        scale: 1,
        rotationZ: 0,
        duration: 0.85,
        ease: "back.out(1.4)",
      },
      stepLabel + "+=0.08"
    );

    // 3. Inner image smooth zoom-out reveal
    if (nextImg) {
      tl.to(
        nextImg,
        {
          scale: 1,
          duration: 0.9,
          ease: "power2.out",
        },
        stepLabel + "+=0.05"
      );
    }

    // 4. Card behind next steps up slightly in the stack
    if (thirdCard) {
      tl.to(
        thirdCard,
        {
          yPercent: 3.5,
          scale: 0.955,
          duration: 0.8,
          ease: "power2.out",
        },
        stepLabel + "+=0.1"
      );
    }
  }

  // Paper plane glides smoothly across the stage over the full timeline
  if (plane) {
    tl.fromTo(
      plane,
      {
        x: () => -80,
        y: () => window.innerHeight * 0.72,
        rotation: -18,
      },
      {
        x: () => window.innerWidth + 80,
        y: () => window.innerHeight * 0.18,
        rotation: 14,
        duration: Math.max(1, totalSteps),
        ease: "none",
      },
      0
    );
  }

  cleanups.push(() => {
    tl.kill();
    pool?.destroy();
  });

  // Subtle pointer hover tilt on desktop only (cached rect + quickTo)
  if (!coarse && !lowMem) {
    const deck = document.querySelector<HTMLElement>(".wife-deck");
    if (deck) {
      let rect = { left: 0, top: 0, width: 1, height: 1 };
      const qX = gsap.quickTo(deck, "x", { duration: 0.3, ease: "power2.out" });
      const qY = gsap.quickTo(deck, "y", { duration: 0.3, ease: "power2.out" });

      const onEnter = () => {
        const r = deck.getBoundingClientRect();
        rect = { left: r.left, top: r.top, width: r.width || 1, height: r.height || 1 };
      };

      const onMove = (e: PointerEvent) => {
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        qX(nx * 18);
        qY(ny * 14);
      };

      const onLeave = () => {
        qX(0);
        qY(0);
      };

      deck.addEventListener("pointerenter", onEnter, { passive: true });
      deck.addEventListener("pointermove", onMove, { passive: true });
      deck.addEventListener("pointerleave", onLeave, { passive: true });

      cleanups.push(() => {
        deck.removeEventListener("pointerenter", onEnter);
        deck.removeEventListener("pointermove", onMove);
        deck.removeEventListener("pointerleave", onLeave);
      });
    }
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
