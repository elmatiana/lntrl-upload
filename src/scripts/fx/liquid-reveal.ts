import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
  wobble: number;
  wobbleSpeed: number;
  opacity: number;
}

export function initLiquidReveal(root: HTMLElement, lowMem = false): () => void {
  const canvas = root.querySelector<HTMLCanvasElement>(".liquid-reveal-canvas");
  const surface = root.querySelector<HTMLElement>(".liquid-reveal-surface");
  if (!canvas) return () => {};
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  let w = 0;
  let h = 0;
  const step = lowMem ? 8 : 4;
  const maxBubbles = lowMem ? 8 : 16;

  const state = {
    waterLevel: 0,
    waveAmplitude: 13,
    highlightOpacity: 1,
    time: 0,
  };

  const bubbles: Bubble[] = [];
  for (let i = 0; i < maxBubbles; i++) {
    bubbles.push({
      x: (i / maxBubbles) * 320,
      y: 40 + (i % 5) * 18,
      r: 1.5 + (i % 3) * 1.2,
      speed: 0.4 + (i % 4) * 0.25,
      wobble: i * 0.9,
      wobbleSpeed: 0.02,
      opacity: 0.55 + (i % 3) * 0.15,
    });
  }

  const syncSize = () => {
    const rect = root.getBoundingClientRect();
    w = Math.max(220, Math.round(rect.width));
    h = Math.max(80, Math.round(rect.height));
    // Cap DPR at 1 on lowMem, 1.5 on desktop to save mobile VRAM
    const dpr = lowMem ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const drawWave = (yBase: number, amp: number, freq: number, phase: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, yBase);
    for (let x = 0; x <= w; x += step) {
      const y =
        yBase +
        Math.sin(x * freq * 0.015 + phase) * amp +
        Math.sin(x * freq * 0.007 + phase * 1.2) * amp * 0.45 +
        Math.sin(x * freq * 0.025 + phase * 0.8) * amp * 0.2;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  const drawHighlight = (yBase: number, amp: number, freq: number, phase: number) => {
    ctx.save();
    ctx.globalAlpha = state.highlightOpacity;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step + 2) {
      const y =
        yBase +
        Math.sin(x * freq * 0.015 + phase) * amp +
        Math.sin(x * freq * 0.007 + phase * 1.2) * amp * 0.45 +
        Math.sin(x * freq * 0.025 + phase * 0.8) * amp * 0.2;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(255, 77, 141, 0.38)";
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  };

  const drawFrame = () => {
    ctx.clearRect(0, 0, w, h);
    if (state.waterLevel >= 1.04) return;

    const levelY = state.waterLevel * h;
    const t = state.time;

    drawWave(levelY + state.waveAmplitude * 1.4, state.waveAmplitude * 0.7, 1.3, t * 0.8, "#030303");
    drawWave(levelY + state.waveAmplitude * 0.6, state.waveAmplitude * 0.9, 1.1, t * 1.2 + 1.2, "#070707");
    drawWave(levelY, state.waveAmplitude * 1.1, 0.8, t * 1.5, "#0a0a0a");
    drawHighlight(levelY, state.waveAmplitude * 1.1, 0.8, t * 1.5);

    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      const by = ((b.y - t * 18 * b.speed) % h + h) % h;
      if (by < levelY + 4) continue;
      const bx = ((b.x % w) + Math.sin(t * 2 + b.wobble) * 4 + w) % w;

      ctx.beginPath();
      ctx.arc(bx, by, b.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(12, 12, 12, ${b.opacity * 0.9})`;
      ctx.strokeStyle = `rgba(255, 77, 141, ${b.opacity * 0.5})`;
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    }
  };

  syncSize();
  drawFrame();

  let drainTl: gsap.core.Timeline | null = null;
  let st: ScrollTrigger | null = null;

  const triggerDrainNow = () => {
    syncSize();
    if (surface) surface.style.opacity = "1";
    drainTl = gsap.timeline({
      onUpdate: drawFrame,
      onComplete: () => {
        ctx.clearRect(0, 0, w, h);
        // Release 2D canvas GPU backing texture once drain reveal finishes
        canvas.width = 0;
        canvas.height = 0;
        canvas.style.display = "none";
        if (surface) surface.style.opacity = "0";
      },
    });

    drainTl
      .to(
        state,
        {
          waterLevel: 1.06,
          time: 4.5,
          duration: 1.95,
          ease: "power2.inOut",
        },
        0
      )
      .to(
        state,
        {
          waveAmplitude: 2,
          duration: 1.8,
          ease: "power2.out",
        },
        0.15
      )
      .to(
        state,
        {
          highlightOpacity: 0,
          duration: 0.75,
          ease: "power2.out",
        },
        1.2
      );
  };

  const startDrainTrigger = () => {
    st = ScrollTrigger.create({
      trigger: root,
      start: "top 92%",
      once: true,
      onEnter: triggerDrainNow,
    });
  };

  let onBootComplete: (() => void) | null = null;
  const ptOverlay = document.getElementById("page-transition");
  if (ptOverlay && ptOverlay.style.display !== "none") {
    onBootComplete = () => {
      const rect = root.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        triggerDrainNow();
      } else {
        startDrainTrigger();
      }
    };
    document.addEventListener("boot-complete", onBootComplete, { once: true });
  } else {
    startDrainTrigger();
  }

  return () => {
    if (onBootComplete) {
      document.removeEventListener("boot-complete", onBootComplete);
    }
    st?.kill();
    drainTl?.kill();
  };
}
