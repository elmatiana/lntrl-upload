import gsap from "gsap";

export function initCursor(coarse: boolean): () => void {
  if (coarse) return () => {};
  const cursor = document.querySelector<HTMLElement>(".custom-cursor");
  if (!cursor) return () => {};

  const qx = gsap.quickTo(cursor, "x", { duration: 0.16, ease: "power3.out" });
  const qy = gsap.quickTo(cursor, "y", { duration: 0.16, ease: "power3.out" });
  const qScaleX = gsap.quickTo(cursor, "scaleX", { duration: 0.2, ease: "power2.out" });
  const qScaleY = gsap.quickTo(cursor, "scaleY", { duration: 0.2, ease: "power2.out" });
  const setScale = (value: number) => {
    qScaleX(value);
    qScaleY(value);
  };
  const qOpacity = gsap.quickTo(cursor, "opacity", { duration: 0.15, ease: "power2.out" });

  let visible = false;

  const hide = () => {
    if (!visible) return;
    visible = false;
    cursor.classList.remove("active");
    setScale(1);
    qOpacity(0);
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const x = e.clientX - 12;
    const y = e.clientY - 12;
    if (!visible) {
      visible = true;
      qx(x, x);
      qy(y, y);
      qOpacity(1);
      return;
    }
    qx(x);
    qy(y);
  };

  const onOver = (e: PointerEvent) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest("iframe")) {
      hide();
      return;
    }
    const target = el?.closest("a, button, [data-magnetic]");
    if (target) {
      cursor.classList.add("active");
      setScale(2.1);
    } else {
      cursor.classList.remove("active");
      setScale(1);
    }
  };

  const onMouseOut = (e: MouseEvent) => {
    if (!e.relatedTarget) {
      hide();
    }
  };

  const onVisibilityChange = () => {
    if (document.hidden) hide();
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerover", onOver, { passive: true });
  document.documentElement.addEventListener("pointerleave", hide, { passive: true });
  window.addEventListener("mouseout", onMouseOut, { passive: true });
  window.addEventListener("blur", hide, { passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange, { passive: true });

  return () => {
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerover", onOver);
    document.documentElement.removeEventListener("pointerleave", hide);
    window.removeEventListener("mouseout", onMouseOut);
    window.removeEventListener("blur", hide);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
