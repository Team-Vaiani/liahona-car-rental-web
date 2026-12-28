/** The small maths the compass moves by (see compass.ts, journey.ts and home-panel.ts). */

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** How far `s` is from `a` to `b`, held to 0…1. */
export const span = (s: number, a: number, b: number) => clamp((s - a) / (b - a));
/** 0…1 with a soft start and a soft landing. */
export const ease = (value: number) => {
  const t = clamp(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** The star has weight: it swings past its heading and settles. */
export class Needle {
  angle = 30;
  speed = 0;

  /** Moves towards the heading `want` (degrees), the shorter way round, for `dt` seconds. */
  turnTo(want: number, dt: number, instant = false) {
    const off = ((((want - this.angle) % 360) + 540) % 360) - 180;
    if (instant) {
      this.angle += off;
      this.speed = 0;
      return;
    }
    this.speed += (off * 26 - this.speed * 4.4) * dt;
    this.angle += this.speed * dt;
  }
}

/** Calls `frame` before every repaint while `element` is on screen, and `onLeave` when it goes. Returns how to stop. */
export function whileOnScreen(element: Element, frame: (time: number, dt: number) => void, onLeave?: () => void) {
  let request = 0;
  let last = 0;
  const tick = (now: number) => {
    // A slow frame, or coming back to the page, must not fling the star.
    const dt = clamp((now - last) / 1000, 0, 1 / 30);
    last = now;
    frame(now / 1000, dt);
    request = requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(request);
    if (entry.isIntersecting) request = requestAnimationFrame(tick);
    else onLeave?.();
  });
  observer.observe(element);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(request);
  };
}
