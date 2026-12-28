import { createAutoplay } from "./autoplay";
import { createCompass, LETTERS } from "./compass";
import { journeyLegs } from "./legs";
import { clamp, ease, mix, Needle, REDUCED_MOTION, span, whileOnScreen } from "./motion";
import type { Spot } from "./places";
import { TOUR_LIST_ID } from "../links";

/**
 * Runs the Tours page's opening (tours-journey.tsx): scrolling carries the compass from the navy headline to each
 * tour in turn. The star swings to the tour's direction, the view closes in on the place, its photos open, and it
 * swings on to the next. With reduced motion the page shows only the opening, with the star at rest (tours-compass.css).
 * It scrolls by itself until the visitor takes over (autoplay.ts); `onPlaying` hears when that changes.
 */
export function runJourney(track: HTMLElement, tours: (Spot & { known: boolean; photos: unknown[] })[], onPlaying: (playing: boolean) => void) {
  const find = <T extends HTMLElement>(part: string) => track.querySelector<T>(`[data-part="${part}"]`)!;
  const all = <T extends HTMLElement>(part: string) => Array.from(track.querySelectorAll<T>(`[data-part="${part}"]`));
  const stage = find("stage");
  const side = find("side");
  const names = find("tabs");
  const cover = find("cover");
  const canvas = find<HTMLCanvasElement>("compass");
  const tape = find<HTMLCanvasElement>("tape");
  const views = all("view");
  const panels = all("panel");
  const closing = find("closing");
  const controls = find("controls");
  const tabs = Array.from(names.children) as HTMLElement[];
  const header = document.querySelector<HTMLElement>("header");
  const flights = views.map((view) => Array.from(view.querySelectorAll<HTMLElement>("figure")));

  const compass = createCompass(canvas);
  if (!compass) return null;
  const still = window.matchMedia(REDUCED_MOTION);
  const upright = window.matchMedia("(max-width: 1023px) and (max-aspect-ratio: 1/1)");
  const needle = new Needle();
  const { legs, outro: OUTRO, total: TOTAL, stops } = journeyLegs(tours.map((tour) => tour.photos.length));
  const last = legs[legs.length - 1];

  let W = 0;
  let H = 0;
  let headerHeight = 0;
  let phone = false;
  /** The rounded frame the photos open in; the compass rests in its middle. */
  let box = { x: 0, y: 0, w: 1, h: 1 };
  /** How far the page has scrolled, in screens, following the scrollbar softly. Null until the first frame. */
  let reached: number | null = null;
  let currentTab = -2;

  const autoplay = createAutoplay({
    stage,
    controls,
    position: () => -top() / screen(),
    scrollTo: (s) => window.scrollTo({ top: window.scrollY + top() + s * screen(), behavior: "instant" }),
    // Slower while there are photos to look at.
    pace(s) {
      const n = legs.findIndex(({ open, close }) => s > open - 0.2 && s < close);
      return n < 0 ? 0.5 : tours[n].photos.length > 1 ? 0.25 : 0.3;
    },
    end: OUTRO + 0.2,
    onEnd: () => toList(),
    onChange: onPlaying,
  });

  function resize() {
    headerHeight = header?.offsetHeight ?? 0;
    track.style.setProperty("--head", `${headerHeight}px`);
    W = stage.clientWidth;
    H = stage.clientHeight;
    phone = upright.matches;
    const outer = stage.getBoundingClientRect().left;
    const { left, right } = side.getBoundingClientRect();
    if (phone) {
      const y = names.offsetHeight + 12;
      // Whatever the longest tour's words and the buttons at the foot leave free.
      const words = Math.max(...panels.map((panel) => panel.offsetHeight), closing.offsetHeight);
      const foot = H - controls.offsetTop;
      box = { x: left - outer, y, w: right - left, h: Math.max(120, Math.min(H * 0.54, H - words - foot - 32) - y) };
    } else {
      const w = (right - left) * 0.62;
      const gap = H < 420 ? 12 : 28;
      box = { x: right - outer - w, y: gap, w, h: H - gap * 2 };
    }
    for (const [key, value] of Object.entries(box)) stage.style.setProperty(`--box-${key}`, `${value}px`);
    compass!.resize(W, H, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, Math.min(box.w, box.h) * 0.485);
    const k = Math.min(devicePixelRatio, 2);
    tape.width = tape.clientWidth * k;
    tape.height = tape.clientHeight * k;
    autoplay.resync();
  }

  const screen = () => (track.offsetHeight - H) / TOTAL;
  /** How far down the page the journey starts being scrolled. */
  const top = () => track.getBoundingClientRect().top - headerHeight;

  function show(element: HTMLElement, amount: number) {
    element.style.opacity = amount.toFixed(3);
    element.style.visibility = amount > 0.01 ? "visible" : "hidden";
    element.style.translate = `0 ${((1 - amount) * 20).toFixed(1)}px`;
    element.style.pointerEvents = amount > 0.6 ? "" : "none";
  }

  function frame(time: number, dt: number) {
    const calm = still.matches;
    if (!calm) autoplay.tick(dt);
    const goal = calm ? 0 : clamp(-top() / screen(), 0, TOTAL);
    // Coming back to the page half way down starts there, instead of racing through the tours.
    reached = reached === null || calm ? goal : mix(reached, goal, 1 - Math.exp(-dt * 8));
    const s = reached;

    const found = legs.findIndex((leg) => s < leg.end);
    const outro = found < 0;
    const i = outro ? legs.length - 1 : found;
    const leg = legs[i];
    const place = tours[i];
    const intro = 1 - ease(span(s, 0.1, 1));
    const end = ease(span(s, last.end - 0.1, OUTRO + 0.15));
    const opening = s < leg.close;
    const dive = outro ? 0 : opening ? ease(span(s, leg.dive, leg.open + 0.05)) : 1 - ease(span(s, leg.close, leg.end));
    const open = outro
      ? 0
      : opening
        ? ease(span(s, mix(leg.dive, leg.open, 0.45), leg.open + 0.05))
        : 1 - ease(span(s, leg.close, mix(leg.close, leg.end, 0.62)));

    controls.style.setProperty("--done", (s / TOTAL).toFixed(4));
    controls.toggleAttribute("data-started", s > 0.3);

    // Leaving a tour, the star already turns to the next one, and to north after the last.
    const leaving = !outro && s > mix(leg.close, leg.end, 0.45);
    const next = leaving ? tours[i + 1] : undefined;
    let heading = place.bearing;
    if (s < 0.45) heading = 12 + (calm ? 0 : time * 5);
    else if (outro || leaving) heading = next?.bearing ?? 0;
    needle.turnTo(heading, dt, calm);

    /* The navy opening scrolls away like the top of any page (still there for screen readers); the compass stays. */
    cover.style.translate = `0 ${(-ease(span(s, 0, 1)) * 101).toFixed(2)}%`;
    side.style.visibility = s > 0.01 ? "" : "hidden";

    const marked = place.known && !leaving && !outro;
    const spot = compass!.pose({
      x: (phone ? W * 0.16 : 45) * intro,
      y: (phone ? H * (H < 640 ? 0.44 : 0.34) : 0) * intro + (calm ? 0 : Math.sin(time * 0.9) * 4 * (1 - dive)),
      size: mix(1, 1.12, intro),
      star: mix(0.5, 0.8, intro),
      chart: ease(span(s, 0.12, 0.95)),
      // The line to the place draws once the star has nearly settled on it.
      mark: marked ? ease(span(s, leg.start - 0.05, leg.start + 0.35)) * (1 - end) : 0,
      dive,
      angle: needle.angle,
      speed: s < 0.45 ? 0 : needle.speed,
      place,
      beat: calm ? 0.4 : (time * 0.55) % 1,
    });

    /* As the view closes in, the frame closes around the compass; then the photo opens out of the place on the chart. */
    const cx = spot.x - box.x;
    const cy = spot.y - box.y;
    const reach = Math.hypot(Math.max(cx, box.w - cx), Math.max(cy, box.h - cy));
    const crop = clamp(dive * 5);
    const inset = [box.y, W - box.x - box.w, H - box.y - box.h, box.x].map((side) => `${(side * crop).toFixed(1)}px`).join(" ");
    canvas.style.clipPath = crop > 0 ? `inset(${inset} round ${24 * crop}px)` : "none";
    canvas.style.visibility = open >= 1 ? "hidden" : "";
    views.forEach((view, n) => {
      const on = n === i && open > 0;
      view.style.visibility = on ? "visible" : "hidden";
      if (on) view.style.clipPath = open >= 1 ? "none" : `circle(${(open * reach).toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`;
    });
    if (open > 0) {
      const count = flights[i].length;
      if (count > 0) {
        // Each photo holds still for a moment before the next one comes.
        const p = span(s, leg.open - 0.1, leg.close) * count - 0.5;
        const n = Math.floor(p);
        fly(flights[i], Math.min(count - 1, n + ease((p - n - 0.2) / 0.6)));
      } else {
        const photo = views[i].firstElementChild as HTMLElement;
        photo.style.scale = mix(1.3, 1.02, ease(span(s, leg.dive, leg.close))).toFixed(4);
      }
    }

    panels.forEach((panel, n) => {
      const l = legs[n];
      const arrive = ease(span(s, l.start - (n ? 0.25 : 0.4), l.start + (n ? 0.15 : 0)));
      show(panel, Math.min(arrive, 1 - ease(span(s, l.close, l.close + 0.3))));
    });
    show(closing, ease(span(s, OUTRO - 0.25, OUTRO + 0.15)));

    const tab = s < 0.6 || end > 0.5 ? -1 : next && s > mix(leg.close, leg.end, 0.5) ? i + 1 : i;
    if (tab !== currentTab) {
      currentTab = tab;
      tabs.forEach((button, n) => button.toggleAttribute("data-current", n === tab));
      // On a narrow screen a long row of names scrolls along with the tours.
      if (tab >= 0) names.scrollTo({ left: tabs[tab].offsetLeft - names.clientWidth / 3, behavior: "smooth" });
    }
    if (s > 0.2) drawTape();
    if (open < 1) compass!.draw();
  }

  /** A tour of several places: their photos come out of the distance, one after another. `p` is the photo in front. */
  function fly(figures: HTMLElement[], p: number) {
    figures.forEach((figure, n) => {
      const d = n - p;
      const past = Math.max(0, -d);
      const way = n % 2 ? 1 : -1;
      const x = way * box.w * 0.2 * (d > 0 ? Math.min(2.4, d * 2.4) : past * 1.6);
      const y = Math.cos(n * 1.7) * box.h * 0.08 * Math.min(1.5, Math.abs(d));
      const z = -d * (d > 0 ? 720 : 480);
      figure.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${(clamp(d, -1, 1) * way * 16).toFixed(2)}deg)`;
      figure.style.opacity = (d > 0 ? clamp(1.2 - d * 0.36) : clamp(1 - (past - 0.42) * 2.6)).toFixed(3);
      figure.style.visibility = d > 3.2 || past > 0.85 ? "hidden" : "";
      figure.style.zIndex = String(100 - n);
      (figure.lastElementChild as HTMLElement).style.opacity = clamp(1 - (Math.abs(d) - 0.35) * 4).toFixed(3);
    });
  }

  /** The strip under the words: the degrees the star is passing over, live. */
  function drawTape() {
    const g = tape.getContext("2d");
    const k = Math.min(devicePixelRatio, 2);
    const w = tape.width / k;
    const h = tape.height / k;
    if (!g || !w) return;
    const css = getComputedStyle(tape);
    const degrees = ((needle.angle % 360) + 360) % 360;
    const step = w / 80;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    g.textAlign = "center";
    g.strokeStyle = g.fillStyle = css.color;
    g.lineWidth = 1;
    for (let d = Math.ceil((degrees - 40) / 2) * 2; d <= degrees + 40; d += 2) {
      const x = w / 2 + (d - degrees) * step;
      const value = (d + 360) % 360;
      const ten = d % 10 === 0;
      g.globalAlpha = Math.max(0, Math.cos(((d - degrees) / 40) * (Math.PI / 2))) * (ten ? 0.95 : 0.45);
      g.beginPath();
      g.moveTo(x, h - 1);
      g.lineTo(x, h - (ten ? 11 : 6));
      g.stroke();
      if (value % 30 === 0 && Math.abs(d - degrees) > 9) {
        g.font = `500 13px ${css.fontFamily}`;
        g.fillText(LETTERS[value] ?? String(value), x, h - 17);
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = css.accentColor;
    g.beginPath();
    g.moveTo(w / 2, h - 1);
    g.lineTo(w / 2 - 5, h - 13);
    g.lineTo(w / 2 + 5, h - 13);
    g.fill();
    g.fillStyle = css.color;
    g.font = `600 24px ${css.fontFamily}`;
    g.fillText(`${Math.round(degrees) % 360}°`, w / 2 + 3, h - 20);
  }

  const scrollToScreen = (s: number) => window.scrollTo({ top: window.scrollY + top() + s * screen(), behavior: "smooth" });

  function onTab(event: Event) {
    scrollToScreen(legs[tabs.indexOf(event.currentTarget as HTMLElement)].start + 0.3);
  }

  const toList = () => document.getElementById(TOUR_LIST_ID)?.scrollIntoView({ behavior: "smooth" });

  /** "Keep Scrolling" scrolls to the next thing to see, and from the last one to the list of tours. */
  function onMore() {
    const s = -top() / screen();
    const next = stops.find((stop) => stop > s + 0.05);
    if (next) scrollToScreen(next);
    else toList();
  }

  /** Tabbing back to the link in the opening brings the opening back into view. */
  function onCoverFocus() {
    if ((reached ?? 0) > 0.3) window.scrollTo({ top: window.scrollY + top() });
  }

  tabs.forEach((button) => button.addEventListener("click", onTab));
  cover.addEventListener("focusin", onCoverFocus);
  const sizes = new ResizeObserver(resize);
  sizes.observe(stage);
  if (header) sizes.observe(header);
  resize();
  track.dataset.ready = "";
  const stop = whileOnScreen(track, frame, () => {
    // Jumped past it: go straight to where the page is, rather than stop between two photos.
    reached = null;
    frame(performance.now() / 1000, 0);
  });
  return {
    /** Autoplay on or off. */
    play: autoplay.set,
    /** "Keep Scrolling" was tapped. */
    next: onMore,
    stop() {
      stop();
      autoplay.stop();
      sizes.disconnect();
      tabs.forEach((button) => button.removeEventListener("click", onTab));
      cover.removeEventListener("focusin", onCoverFocus);
    },
  };
}
