import { createCompass } from "./compass";
import { clamp, ease, mix, Needle, REDUCED_MOTION, span, whileOnScreen } from "./motion";
import type { Spot } from "./places";

/** Seconds into a tour: the star has turned, the photo is open, it starts to close, the next tour's turn. */
const TURN = 1.7;
const OPEN = 3;
const CLOSE = 6.4;
const END = 7.4;
/** Just past OPEN, where a paused compass stays: on the photo. */
const REST = OPEN + 0.4;

/**
 * Runs the small compass on the home page (tour-compass.tsx) on its own clock: it turns to a tour, opens its
 * photo, closes it and turns to the next. With reduced motion it shows the chosen tour's photo.
 */
export function runHomePanel(root: HTMLElement, tours: (Spot & { known: boolean })[], onTour: (index: number) => void) {
  const canvas = root.querySelector("canvas")!;
  const views = Array.from(root.querySelectorAll<HTMLElement>('[data-part="view"]'));
  const compass = createCompass(canvas);
  const still = window.matchMedia(REDUCED_MOTION);
  const needle = new Needle();
  let tour = 0;
  let clock = 0;
  let paused = false;
  let W = 1;
  let H = 1;

  function resize() {
    W = root.clientWidth;
    H = root.clientHeight;
    compass?.resize(W, H, { x: W / 2, y: H / 2 }, Math.min(W, H) * 0.485);
  }

  function frame(time: number, dt: number) {
    const calm = still.matches || !compass;
    clock = calm ? REST : paused ? Math.min(clock + dt, Math.max(clock, REST)) : clock + dt;
    const next = (tour + 1) % tours.length;
    if (clock >= END) {
      clock = 0;
      tour = next;
      onTour(tour);
      return;
    }
    const place = tours[tour];
    const opening = clock < CLOSE;
    const dive = opening ? ease(span(clock, TURN, OPEN)) : 1 - ease(span(clock, CLOSE, END));
    const open = opening ? ease(span(clock, mix(TURN, OPEN, 0.45), OPEN + 0.1)) : 1 - ease(span(clock, CLOSE, mix(CLOSE, END, 0.62)));
    const leaving = clock > mix(CLOSE, END, 0.5);
    needle.turnTo(tours[leaving ? next : tour].bearing, dt, calm);
    const spot = compass?.pose({
      y: calm ? 0 : Math.sin(time * 0.9) * 3 * (1 - dive),
      angle: needle.angle,
      speed: needle.speed,
      place,
      dive,
      mark: leaving || !place.known ? 0 : ease(span(clock, 0.5, 1.4)),
      beat: (time * 0.55) % 1,
    }) ?? { x: W / 2, y: H / 2 };
    const reach = Math.hypot(Math.max(spot.x, W - spot.x), Math.max(spot.y, H - spot.y));
    views.forEach((view, n) => {
      const on = n === tour && open > 0;
      view.style.visibility = on ? "visible" : "hidden";
      if (on) view.style.clipPath = open >= 1 ? "none" : `circle(${(open * reach).toFixed(1)}px at ${spot.x.toFixed(1)}px ${spot.y.toFixed(1)}px)`;
    });
    (views[tour].firstElementChild as HTMLElement).style.scale = mix(1.25, 1.02, ease(span(clock, TURN, CLOSE))).toFixed(4);
    root.style.setProperty("--open", clamp((open - 0.6) / 0.4).toFixed(3));
    if (open < 1) compass?.draw();
  }

  const sizes = new ResizeObserver(resize);
  sizes.observe(root);
  resize();
  root.dataset.ready = "";
  const stop = whileOnScreen(root, frame);
  return {
    stop() {
      stop();
      sizes.disconnect();
    },
    /** Goes straight to a tour. */
    choose(index: number) {
      tour = index;
      clock = 0;
    },
    /** Paused: finishes opening the photo, then stays on it. */
    pause(on: boolean) {
      paused = on;
    },
  };
}
