import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { onVelocity } from "../core/velocity-bus";
import { scrambleByProgress } from "../fx/scramble";

export function initMangaStage(coarse: boolean): () => void {
  const cleanups: Array<() => void> = [];

  // 1. Section headings: dramatic elastic skew entrance + deterministic scramble decode
  const headings = gsap.utils.toArray<HTMLElement>(".section-heading");
  for (const wrap of headings) {
    const h2 = wrap.querySelector<HTMLElement>("h2[data-scramble]");
    const targetText = h2?.getAttribute("data-scramble") ?? h2?.textContent ?? "";
    let lastRendered = targetText;

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: wrap,
        start: "top 88%",
        end: "top 42%",
        scrub: 0.55,
        onLeave: () => {
          if (h2 && targetText && lastRendered !== targetText) {
            lastRendered = targetText;
            h2.textContent = targetText;
          }
        },
        onLeaveBack: () => {
          if (h2 && targetText && lastRendered !== targetText) {
            lastRendered = targetText;
            h2.textContent = targetText;
          }
        },
      },
    });

    tl.fromTo(
      wrap,
      { opacity: 0, y: 80, skewY: 6 },
      {
        opacity: 1,
        y: 0,
        skewY: 0,
        duration: 1,
        ease: "power3.out",
        onUpdate: () => {
          if (h2 && targetText) {
            const next = scrambleByProgress(targetText, tl.progress());
            if (next !== lastRendered) {
              lastRendered = next;
              h2.textContent = next;
            }
          }
        },
      }
    );

    cleanups.push(() => tl.kill());
  }

  // 2. Pin #skills heading on desktop while cards scroll
  const skillsSection = document.querySelector<HTMLElement>("#skills");
  const skillsHeading = document.querySelector<HTMLElement>("#skills .section-heading");
  if (skillsSection && skillsHeading && !coarse && window.innerWidth >= 1024) {
    const pinSt = ScrollTrigger.create({
      trigger: skillsSection,
      start: "top 90px",
      end: "bottom bottom",
      pin: skillsHeading,
      pinSpacing: false,
    });
    cleanups.push(() => pinSt.kill());
  }

  // 3. 3D Manga Deck Fan-Out on #skills cards + pill cascade + velocity skew
  const panels = gsap.utils.toArray<HTMLElement>(".skill-panel");
  if (panels.length > 0) {
    panels.forEach((panel, idx) => {
      const pills = panel.querySelectorAll<HTMLElement>(".skill-pills li");
      const indexBadge = panel.querySelector<HTMLElement>(".skill-panel__index");
      const startRotZ = coarse ? (idx % 2 === 0 ? -4 : 4) : idx === 0 ? -10 : idx === 1 ? 6 : -8;
      const startX = coarse ? 0 : idx === 0 ? -60 : idx === 2 ? 60 : 0;
      const startY = coarse ? 60 : 120;

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: panel,
          start: "top 92%",
          end: "top 48%",
          scrub: 0.5,
        },
      });

      tl.fromTo(
        panel,
        {
          y: startY,
          x: startX,
          rotationX: coarse ? -14 : -26,
          rotationZ: startRotZ,
          scale: 0.9,
          opacity: 0,
        },
        {
          y: 0,
          x: 0,
          rotationX: 0,
          rotationZ: 0,
          scale: 1,
          opacity: 1,
          duration: 0.75,
          ease: "back.out(1.4)",
        },
        0
      );

      if (indexBadge) {
        tl.fromTo(
          indexBadge,
          { scale: 0.3, rotation: -25, opacity: 0 },
          { scale: 1, rotation: 0, opacity: 1, duration: 0.5, ease: "back.out(2)" },
          0.2
        );
      }

      if (pills.length) {
        tl.fromTo(
          pills,
          { y: 28, scale: 0.8, opacity: 0 },
          { y: 0, scale: 1, opacity: 1, stagger: 0.05, duration: 0.45, ease: "back.out(1.6)" },
          0.25
        );
      }

      cleanups.push(() => tl.kill());
    });

    let skillsVisible = false;
    const skewSetters = panels.map((p) => gsap.quickSetter(p, "skewY", "deg"));
    const unsubSkew = onVelocity((v) => {
      if (!skillsVisible) return;
      const skew = gsap.utils.clamp(-14, 14, v * -0.25);
      for (const setSkew of skewSetters) {
        setSkew(skew);
      }
    });
    cleanups.push(unsubSkew);

    if ("IntersectionObserver" in window && skillsSection) {
      const skillsIo = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          skillsVisible = entry.isIntersecting;
          if (!skillsVisible) {
            for (const setSkew of skewSetters) setSkew(0);
          }
        },
        { rootMargin: "200px 0px" }
      );
      skillsIo.observe(skillsSection);
      cleanups.push(() => skillsIo.disconnect());
    } else {
      skillsVisible = true;
    }
  }

  // 4. Word-by-word Neon Scrub Highlight on #about text
  const aboutText = document.querySelector<HTMLElement>("[data-about-text]");
  if (aboutText) {
    const rawWords = (aboutText.textContent ?? "").trim().split(/\s+/);
    aboutText.textContent = "";
    const wordSpans: HTMLElement[] = [];

    for (const w of rawWords) {
      const span = document.createElement("span");
      span.className = "about-word";
      span.textContent = w;
      aboutText.appendChild(span);
      wordSpans.push(span);
    }

    const wordTl = gsap.timeline({
      scrollTrigger: {
        trigger: aboutText,
        start: "top 92%",
        end: "top 58%",
        scrub: 0.4,
      },
    });

    wordTl.fromTo(
      wordSpans,
      { opacity: 0.35, y: 8, color: "#a1a1aa" },
      {
        opacity: 1,
        y: 0,
        color: "#ffffff",
        stagger: 0.04,
        duration: 0.35,
        ease: "power2.out",
      }
    );

    cleanups.push(() => wordTl.kill());
  }

  // 5. Dramatic Clip Reveal on #about & #playlist cards
  // Release permanent fullscreen clip-path GPU surface once reveal settles at 100%.
  const clipCards = gsap.utils.toArray<HTMLElement>("[data-clip-reveal]");
  for (const card of clipCards) {
    const tween = gsap.fromTo(
      card,
      { clipPath: "inset(100% 0 0 0)", y: 36 },
      {
        clipPath: "inset(0% 0 0 0)",
        y: 0,
        ease: "expo.out",
        onComplete: () => {
          card.style.clipPath = "none";
        },
        scrollTrigger: {
          trigger: card,
          start: "top 94%",
          end: "top 58%",
          scrub: 0.45,
        },
      }
    );
    cleanups.push(() => tween.kill());
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
