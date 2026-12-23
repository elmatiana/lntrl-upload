import gsap from "gsap";
import type Lenis from "lenis";

export function initProjectGate(coarse: boolean, lenis: Lenis | null = null): () => void {
  const gate = document.querySelector<HTMLElement>("[data-project-gate]");
  if (!gate) {
    return () => {};
  }

  const panels = gsap.utils.toArray<HTMLElement>("[data-gate-panel]", gate);
  const screens = gsap.utils.toArray<HTMLElement>("[data-gate-screen]", gate);
  const shutterTop = gate.querySelector<HTMLElement>(".gate-shutter--top");
  const shutterBottom = gate.querySelector<HTMLElement>(".gate-shutter--bottom");
  const indexNums = gsap.utils.toArray<HTMLElement>("[data-gate-index]", gate);
  const categories = gsap.utils.toArray<HTMLElement>("[data-gate-category]", gate);
  const segments = gsap.utils.toArray<HTMLButtonElement>("[data-gate-segment]", gate);
  const specRows = gsap.utils.toArray<HTMLElement>("[data-gate-specs-row]", gate);
  const sheens = gsap.utils.toArray<HTMLElement>("[data-gate-sheen]", gate);
  const tilt = gate.querySelector<HTMLElement>("[data-gate-tilt]");
  const frame = gate.querySelector<HTMLElement>("[data-gate-frame]");

  const count = Math.min(
    panels.length,
    screens.length,
    indexNums.length,
    categories.length
  );

  if (count < 1 || !shutterTop || !shutterBottom) {
    return () => {};
  }

  const mm = gsap.matchMedia();

  mm.add(
    { desktop: "(min-width: 1024px)", mobile: "(max-width: 1023px)" },
    (context) => {
      const isDesktop = Boolean(context.conditions?.desktop);
      const useFooterSpecs = isDesktop && specRows.length >= count;

      const linesOf = (panel: HTMLElement) => gsap.utils.toArray<HTMLElement>("[data-gate-line]", panel);
      const extrasOf = (panel: HTMLElement) => gsap.utils.toArray<HTMLElement>("[data-gate-copy]", panel);
      const tagsOf = (panel: HTMLElement) => gsap.utils.toArray<HTMLElement>(".project-tags li", panel);
      const specsOf = (container: HTMLElement) => gsap.utils.toArray<HTMLElement>(".project-spec", container);

      // ---------- initial state ----------
      gsap.set([shutterTop, shutterBottom], { yPercent: 0, force3D: true });

      panels.forEach((panel, i) => {
        gsap.set(panel, { autoAlpha: i === 0 ? 1 : 0, clipPath: "inset(0% 0 0 0)" });
        gsap.set(linesOf(panel), { yPercent: 112 });
        gsap.set(extrasOf(panel), { autoAlpha: 0, y: 18 });
        gsap.set(tagsOf(panel), { autoAlpha: 0, y: 12 });
        if (!useFooterSpecs) {
          gsap.set(specsOf(panel), { autoAlpha: 0, y: 14 });
        }
      });

      if (useFooterSpecs) {
        specRows.forEach((row, i) => {
          gsap.set(row, { autoAlpha: i === 0 ? 1 : 0, y: 0 });
          gsap.set(specsOf(row), { autoAlpha: 0, y: 12 });
        });
      }

      screens.forEach((screen, i) => {
        gsap.set(screen, { autoAlpha: i === 0 ? 1 : 0, yPercent: 0, scale: 1 });
      });

      indexNums.forEach((num, i) => gsap.set(num, { rotateX: 0, autoAlpha: i === 0 ? 1 : 0 }));
      categories.forEach((cat, i) => gsap.set(cat, { yPercent: 0, autoAlpha: i === 0 ? 1 : 0 }));
      sheens.forEach((sheen) => gsap.set(sheen, { xPercent: -130 }));
      if (frame) gsap.set(frame, { scale: 1, yPercent: 0 });

      let activeIdx = 0;
      const setActive = (idx: number) => {
        panels.forEach((panel, i) => {
          const on = i === idx;
          panel.classList.toggle("is-active", on);
          panel.setAttribute("aria-hidden", on ? "false" : "true");
          panel.toggleAttribute("inert", !on);
        });
        screens.forEach((screen, i) => {
          const on = i === idx;
          screen.classList.toggle("is-active", on);
          screen.setAttribute("aria-hidden", on ? "false" : "true");
          screen.tabIndex = on ? 0 : -1;
        });
        specRows.forEach((row, i) => {
          const on = i === idx;
          row.classList.toggle("is-active", on);
          row.setAttribute("aria-hidden", on ? "false" : "true");
        });
        indexNums.forEach((num, i) => num.classList.toggle("is-active", i === idx));
        categories.forEach((cat, i) => cat.classList.toggle("is-active", i === idx));
        segments.forEach((seg, i) => {
          const on = i === idx;
          seg.classList.toggle("is-active", on);
          seg.classList.toggle("is-passed", i < idx);
          seg.setAttribute("aria-pressed", on ? "true" : "false");
          if (on) {
            seg.setAttribute("aria-current", "step");
          } else {
            seg.removeAttribute("aria-current");
          }
        });
      };
      setActive(0);

      // reveal the gate only once every initial state is applied
      const stage = gate.closest<HTMLElement>("[data-project-stage]") ?? gate.parentElement;
      const section = stage?.closest<HTMLElement>("#projects");
      stage?.classList.add("is-ready");
      if (isDesktop) {
        section?.classList.add("is-gate-ready");
      }

      const transitions: number[] = [];
      const holdTargets: number[] = [];
      const HOLD = 0.85;
      const CLOSE = 0.4;
      const COVER = 0.55;
      const OPEN = 0.45;

      const tl = gsap.timeline({
        defaults: { ease: "power2.out" },
        scrollTrigger: {
          trigger: gate,
          start: "top top",
          end: () => "+=" + Math.round(window.innerHeight * (count > 1 ? 2 : 1.4)),
          pin: true,
          scrub: 0.55,
          invalidateOnRefresh: true,
          refreshPriority: 1,
          onUpdate: (self) => {
            const total = tl.duration() || 1;
            const time = self.progress * total;
            let idx = 0;
            for (const threshold of transitions) {
              if (time >= threshold) idx += 1;
            }
            idx = Math.min(idx, count - 1);
            if (idx !== activeIdx) {
              activeIdx = idx;
              setActive(idx);
            }
          },
        },
      });

      // ---------- intro ----------
      tl.to(shutterTop, { yPercent: -101, duration: 0.6, ease: "power3.inOut" }, 0);
      tl.to(shutterBottom, { yPercent: 101, duration: 0.6, ease: "power3.inOut" }, 0);
      tl.fromTo(screens[0], { scale: 1.07 }, { scale: 1, duration: 0.9, ease: "power3.out" }, 0);
      tl.to(linesOf(panels[0]), { yPercent: 0, duration: 0.55, stagger: 0.07, ease: "expo.out" }, 0.14);
      tl.to(extrasOf(panels[0]), { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.06, ease: "power3.out" }, 0.3);
      tl.to(tagsOf(panels[0]), { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.05, ease: "power2.out" }, 0.36);
      if (useFooterSpecs) {
        tl.to(specsOf(specRows[0]), { autoAlpha: 1, y: 0, duration: 0.42, stagger: 0.055, ease: "power3.out" }, 0.4);
      } else {
        tl.to(specsOf(panels[0]), { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.06, ease: "power3.out" }, 0.42);
      }
      if (isDesktop) {
        tl.to(sheens[0], { xPercent: 130, duration: 1, ease: "none" }, 0.25);
      }
      holdTargets.push(1.02);

      // ---------- project steps ----------
      for (let i = 0; i < count - 1; i += 1) {
        const next = i + 1;

        // hold: slow drift of the active screen
        tl.to(screens[i], { yPercent: -2, duration: HOLD, ease: "none" }, ">");

        // close the shutters over the frame
        tl.to(shutterTop, { yPercent: 0, duration: CLOSE, ease: "power2.inOut" }, ">");
        tl.to(shutterBottom, { yPercent: 0, duration: CLOSE, ease: "power2.inOut" }, "<");

        // everything below happens while the frame is fully covered
        const tCover = tl.duration();
        transitions.push(tCover + COVER * 0.5);

        // screens swap under cover
        tl.set(screens[i], { autoAlpha: 0 }, tCover + 0.04);
        tl.set(screens[next], { autoAlpha: 1, yPercent: 8, scale: 1.04 }, tCover + 0.04);
        tl.to(screens[next], { yPercent: 0, scale: 1, duration: COVER * 0.8, ease: "power3.out" }, tCover + 0.06);

        // copy panels: mask wipe out / in
        tl.to(panels[i], { clipPath: "inset(0% 0 100% 0)", duration: COVER * 0.5, ease: "power2.in" }, tCover + 0.02);
        tl.set(panels[i], { autoAlpha: 0 }, tCover + COVER * 0.5);
        tl.set(panels[next], { autoAlpha: 1, clipPath: "inset(100% 0 0 0)" }, tCover + COVER * 0.35);
        tl.to(
          panels[next],
          { clipPath: "inset(0% 0 0 0)", duration: COVER * 0.55, ease: "power3.out" },
          tCover + COVER * 0.42
        );
        tl.to(linesOf(panels[next]), { yPercent: 0, duration: 0.45, stagger: 0.06, ease: "expo.out" }, tCover + COVER * 0.5);
        tl.to(extrasOf(panels[next]), { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.05, ease: "power3.out" }, tCover + COVER * 0.55);
        tl.to(tagsOf(panels[next]), { autoAlpha: 1, y: 0, duration: 0.35, stagger: 0.045, ease: "power2.out" }, tCover + COVER * 0.6);

        if (useFooterSpecs) {
          tl.to(specRows[i], { autoAlpha: 0, y: -6, duration: 0.22, ease: "power2.in" }, tCover + 0.04);
          tl.set(specRows[next], { autoAlpha: 1, y: 0 }, tCover + COVER * 0.4);
          tl.to(
            specsOf(specRows[next]),
            { autoAlpha: 1, y: 0, duration: 0.38, stagger: 0.05, ease: "power3.out" },
            tCover + COVER * 0.52
          );
        } else {
          tl.to(specsOf(panels[next]), { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.05, ease: "power3.out" }, tCover + COVER * 0.65);
        }

        // index flip + category badge swap under cover
        tl.to(indexNums[i], { rotateX: -90, autoAlpha: 0, duration: 0.3, ease: "power2.in" }, tCover + 0.04);
        tl.fromTo(
          indexNums[next],
          { rotateX: 90, autoAlpha: 0 },
          { rotateX: 0, autoAlpha: 1, duration: 0.35, ease: "power3.out" },
          tCover + COVER * 0.35
        );
        tl.to(categories[i], { yPercent: -110, autoAlpha: 0, duration: 0.28, ease: "power2.in" }, tCover + 0.04);
        tl.fromTo(
          categories[next],
          { yPercent: 110, autoAlpha: 0 },
          { yPercent: 0, autoAlpha: 1, duration: 0.32, ease: "power2.out" },
          tCover + COVER * 0.35
        );

        // keep the frame covered until the swap settles
        tl.to({}, { duration: COVER }, tCover);

        // reopen the shutters
        tl.to(shutterTop, { yPercent: -101, duration: OPEN, ease: "power3.inOut" }, tCover + COVER);
        tl.to(shutterBottom, { yPercent: 101, duration: OPEN, ease: "power3.inOut" }, "<");

        // sheen across the incoming screen (desktop only)
        if (isDesktop) {
          tl.to(sheens[next], { xPercent: 130, duration: 1, ease: "none" }, tCover + COVER + 0.1);
        }

        holdTargets.push(tCover + COVER + OPEN + 0.18);
      }

      // ---------- last hold + outro ----------
      tl.to(screens[count - 1], { yPercent: -2, duration: HOLD, ease: "none" }, ">");
      if (frame) {
        tl.to(frame, { scale: 0.985, yPercent: -2, duration: 0.6, ease: "power2.inOut" }, ">");
      }

      // ---------- clickable progress segments (desktop jump) ----------
      const removeSegmentListeners: Array<() => void> = [];
      if (isDesktop && segments.length > 0) {
        segments.forEach((seg, idx) => {
          const onClick = () => {
            const st = tl.scrollTrigger;
            if (!st) return;
            const total = tl.duration() || 1;
            const targetTime = holdTargets[Math.min(idx, holdTargets.length - 1)] ?? 0;
            const progress = gsap.utils.clamp(0, 1, targetTime / total);
            const targetY = st.start + progress * (st.end - st.start);
            if (lenis) {
              lenis.scrollTo(targetY, { duration: 0.9 });
            } else {
              window.scrollTo({ top: targetY, behavior: "smooth" });
            }
          };
          seg.addEventListener("click", onClick);
          removeSegmentListeners.push(() => seg.removeEventListener("click", onClick));
        });
      }

      // ---------- pointer tilt (desktop only) ----------
      let removeTilt: (() => void) | null = null;
      if (isDesktop && !coarse && tilt && frame) {
        let rect = { left: 0, top: 0, width: 1, height: 1 };
        const qRotX = gsap.quickTo(tilt, "rotationX", { duration: 0.45, ease: "power2.out" });
        const qRotY = gsap.quickTo(tilt, "rotationY", { duration: 0.45, ease: "power2.out" });
        const qY = gsap.quickTo(tilt, "y", { duration: 0.45, ease: "power2.out" });

        const onEnter = () => {
          const r = frame.getBoundingClientRect();
          rect = { left: r.left, top: r.top, width: r.width || 1, height: r.height || 1 };
          qY(-4);
        };
        const onMove = (event: PointerEvent) => {
          const nx = (event.clientX - rect.left) / rect.width - 0.5;
          const ny = (event.clientY - rect.top) / rect.height - 0.5;
          qRotY(gsap.utils.clamp(-5, 5, nx * 7));
          qRotX(gsap.utils.clamp(-5, 5, ny * -7));
        };
        const onLeave = () => {
          qRotX(0);
          qRotY(0);
          qY(0);
        };

        frame.addEventListener("pointerenter", onEnter, { passive: true });
        frame.addEventListener("pointermove", onMove, { passive: true });
        frame.addEventListener("pointerleave", onLeave, { passive: true });

        removeTilt = () => {
          frame.removeEventListener("pointerenter", onEnter);
          frame.removeEventListener("pointermove", onMove);
          frame.removeEventListener("pointerleave", onLeave);
        };
      }

      return () => {
        removeTilt?.();
        removeSegmentListeners.forEach((fn) => fn());
        stage?.classList.remove("is-ready");
        section?.classList.remove("is-gate-ready");
        panels.forEach((panel) => {
          panel.classList.remove("is-active");
          panel.removeAttribute("aria-hidden");
          panel.removeAttribute("inert");
        });
        specRows.forEach((row) => {
          row.classList.remove("is-active");
          row.removeAttribute("aria-hidden");
        });
        segments.forEach((seg) => {
          seg.classList.remove("is-active", "is-passed");
          seg.removeAttribute("aria-current");
          seg.setAttribute("aria-pressed", "false");
        });
      };
    }
  );

  return () => mm.revert();
}
