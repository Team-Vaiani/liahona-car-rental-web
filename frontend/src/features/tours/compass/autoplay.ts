import { mix } from "./motion";

/** How long the headline stays before the page sets off by itself, and the closing list before the page goes on (seconds). */
const WAIT = 2.5;

interface Page {
  stage: HTMLElement;
  /** The Autoplay and Manual buttons, which may be used without ending autoplay. */
  controls: HTMLElement;
  /** Where the page is and how to put it somewhere, in screens scrolled. */
  position: () => number;
  scrollTo: (screens: number) => void;
  /** Screens a second at this point. */
  pace: (screens: number) => number;
  /** Where autoplay is done, and what happens then. */
  end: number;
  onEnd: () => void;
  /** Autoplay went on or off. */
  onChange: (playing: boolean) => void;
}

/**
 * Scrolls the page along by itself, from the headline to the closing list. The visitor always wins: scrolling,
 * touching, clicking or pressing a key turns it off. It holds still while the mouse is on a link, so the link
 * does not slip away.
 */
export function createAutoplay({ stage, controls, position, scrollTo, pace, end, onEnd, onChange }: Page) {
  let playing = true;
  /** Where autoplay has put the page. Null until it first moves it. */
  let at: number | null = null;
  let speed = 0;
  let waited = 0;
  let startedAt = 0;
  let windowSize = "";

  function set(on: boolean) {
    if (playing === on) return;
    playing = on;
    at = null;
    speed = 0;
    waited = on ? WAIT : 0;
    startedAt = performance.now();
    onChange(on);
  }

  function onVisitor(event: Event) {
    if (!playing || (event.target instanceof Node && controls.contains(event.target))) return;
    // A trackpad keeps sending scrolling for a moment after the fingers have left it.
    if (event.type === "wheel" && performance.now() - startedAt < 500) return;
    set(false);
  }
  const events = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
  events.forEach((name) => window.addEventListener(name, onVisitor, { passive: true }));

  return {
    set,
    /** The page's measurements changed, so where it is now is no sign of the visitor scrolling. */
    resync() {
      if (at !== null) scrollTo(at);
    },
    tick(dt: number) {
      if (!playing) return;
      const size = `${window.innerWidth}x${window.innerHeight}`;
      if (size !== windowSize) {
        // Turning the phone moves the page too; resync() puts it back once it is measured again.
        windowSize = size;
        return;
      }
      const now = position();
      // Opened part way down, or moved by something else, such as the scrollbar.
      if (Math.abs(now - (at ?? (waited < WAIT ? 0 : now))) > 0.08) return set(false);
      if (document.querySelector("[data-splash]") || stage.querySelector("a:hover")) {
        speed = 0;
        return;
      }
      if (waited < WAIT) {
        waited += dt;
        return;
      }
      at ??= now;
      if (at >= end) {
        waited += dt;
        if (waited < WAIT * 2) return;
        set(false);
        onEnd();
        return;
      }
      speed = mix(speed, pace(at), 1 - Math.exp(-dt * 3));
      at = Math.min(end, at + speed * dt);
      scrollTo(at);
    },
    stop() {
      events.forEach((name) => window.removeEventListener(name, onVisitor));
    },
  };
}
