import gsap from "gsap";

export type SakuraPool = {
  update: (progress: number) => void;
  destroy: () => void;
};

type PetalSeed = {
  setX: (v: number) => void;
  setY: (v: number) => void;
  setRot: (v: number) => void;
  baseX: number;
  baseY: number;
  speedX: number;
  speedY: number;
  swayAmp: number;
  rotSpeed: number;
};

export function createSakuraPool(container: HTMLElement, count = 10): SakuraPool {
  const seeds: PetalSeed[] = [];
  const frag = document.createDocumentFragment();

  for (let i = 0; i < count; i++) {
    const el = document.createElement("span");
    el.className = "sakura-petal";
    frag.appendChild(el);

    const scale = 0.7 + (i % 4) * 0.14;
    gsap.set(el, { scale, opacity: 0.75 });

    seeds.push({
      setX: gsap.quickSetter(el, "x", "px") as (v: number) => void,
      setY: gsap.quickSetter(el, "y", "px") as (v: number) => void,
      setRot: gsap.quickSetter(el, "rotation", "deg") as (v: number) => void,
      baseX: (i / count) * 100,
      baseY: (i * 37) % 100,
      speedX: 40 + (i % 4) * 15,
      speedY: 70 + (i % 5) * 18,
      swayAmp: 14 + (i % 3) * 8,
      rotSpeed: 200 + (i % 5) * 60,
    });
  }

  container.innerHTML = "";
  container.appendChild(frag);

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  const onResize = () => {
    vw = window.innerWidth;
    vh = window.innerHeight;
  };
  window.addEventListener("resize", onResize, { passive: true });

  const update = (progress: number) => {
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const px = ((s.baseX - progress * s.speedX + 200) % 100) * 0.01 * vw;
      const py =
        ((s.baseY + progress * s.speedY) % 100) * 0.01 * vh +
        Math.sin(progress * Math.PI * 4 + i) * s.swayAmp;

      s.setX(px);
      s.setY(py);
      s.setRot(progress * s.rotSpeed);
    }
  };

  const destroy = () => {
    window.removeEventListener("resize", onResize);
    container.innerHTML = "";
  };

  return { update, destroy };
}
