import gsap from "gsap";

export type VelocitySubscriber = (velocity: number, rawVelocity: number) => void;

const subscribers = new Set<VelocitySubscriber>();
let smoothedVelocity = 0;

export function onVelocity(fn: VelocitySubscriber): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function feedVelocity(raw: number): void {
  const clamped = gsap.utils.clamp(-45, 45, raw);
  smoothedVelocity += (clamped - smoothedVelocity) * 0.22;
  if (Math.abs(smoothedVelocity) < 0.01) {
    smoothedVelocity = 0;
  }
  subscribers.forEach((fn) => fn(smoothedVelocity, raw));
}

export function decayVelocity(): void {
  if (smoothedVelocity === 0) return;
  smoothedVelocity *= 0.88;
  if (Math.abs(smoothedVelocity) < 0.02) {
    smoothedVelocity = 0;
  }
  subscribers.forEach((fn) => fn(smoothedVelocity, 0));
}
