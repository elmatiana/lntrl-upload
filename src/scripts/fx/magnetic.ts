import gsap from "gsap";

export function initMagnetic(coarse: boolean): () => void {
  if (coarse) return () => {};
  const elements = gsap.utils.toArray<HTMLElement>("[data-magnetic]");
  const cleanups: Array<() => void> = [];

  for (const el of elements) {
    let rect = { left: 0, top: 0, width: 1, height: 1 };
    const qx = gsap.quickTo(el, "x", { duration: 0.3, ease: "power3.out" });
    const qy = gsap.quickTo(el, "y", { duration: 0.3, ease: "power3.out" });

    const onEnter = () => {
      const r = el.getBoundingClientRect();
      rect = { left: r.left, top: r.top, width: r.width || 1, height: r.height || 1 };
    };

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - (rect.left + rect.width * 0.5);
      const dy = e.clientY - (rect.top + rect.height * 0.5);
      qx(dx * 0.35);
      qy(dy * 0.35);
    };

    const onLeave = () => {
      qx(0);
      qy(0);
    };

    el.addEventListener("pointerenter", onEnter, { passive: true });
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave, { passive: true });

    cleanups.push(() => {
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    });
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
