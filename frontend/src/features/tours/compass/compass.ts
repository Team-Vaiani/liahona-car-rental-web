import { COAST } from "./coast";
import { clamp, mix } from "./motion";
import type { Spot } from "./places";

const rad = Math.PI / 180;
const KM = 0.78 / 300;   // 300 km reach 0.78 of the chart's radius
const ZOOM = 3.4;        // how close the dive gets
/** The letters on the ring, by degree. */
export const LETTERS: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
type Point = [number, number];
const at = (angle: number, r: number): Point => [Math.sin(angle * rad) * r, -Math.cos(angle * rad) * r];

/** The star of the Liahona logo, as components/ui/compass-star.tsx draws it: each point a light and a shaded half. */
const half = (side: 1 | -1) => {
  const path = new Path2D();
  for (let a = 0; a < 360; a += 45) {
    path.moveTo(0, 0);
    path.lineTo(...at(a, a % 90 ? 0.52 : 1));
    path.lineTo(...at(a + side * 45, 0.13));
    path.closePath();
  }
  return path;
};

interface Pose {
  /** Pixels away from the resting place. */
  x?: number;
  y?: number;
  /** 1 = as set by resize. */
  size?: number;
  /** The star's heading in degrees, and how fast it turns. */
  angle: number;
  speed?: number;
  /** The length of the star's points; 1 = the chart's edge. */
  star?: number;
  /** 0 = the star alone, 1 = with the chart drawn in around it. */
  chart?: number;
  /** The tour it points to. */
  place: Spot;
  /** How far the line to the place is drawn, 0…1. */
  mark?: number;
  /** 0 at rest, 1 close up on the place. */
  dive?: number;
  /** Where the light on the line is, 0…1. */
  beat?: number;
}

/**
 * The compass, drawn on `canvas`: the logo's star over a chart of Palawan. Its colours are the --compass-*
 * properties in styles/tours-compass.css, so it follows the theme. Null in a browser without canvas.
 */
export function createCompass(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const g = context;
  const LAND = new Path2D(COAST);
  const LIGHT = half(1);
  const SHADE = half(-1);
  let W = 1;
  let H = 1;
  let R = 1;
  let centre = { x: 0, y: 0 };
  let now: (Required<Omit<Pose, "x" | "y" | "size">> & { ox: number; oy: number; scale: number }) | null = null;
  let theme: string | undefined;
  let ink: Record<"face" | "line" | "ink" | "gold" | "shade" | "openShade" | "head" | "body", string> | null = null;

  function colours() {
    const mode = document.documentElement.dataset.theme;
    if (ink && theme === mode) return ink;
    theme = mode;
    const css = getComputedStyle(canvas);
    const v = (name: string) => css.getPropertyValue(name).trim();
    ink = {
      face: v("--compass-face"),
      line: v("--compass-line"),
      ink: v("--compass-ink"),
      gold: v("--compass-gold"),
      shade: v("--compass-shade"),
      openShade: v("--compass-open-shade"),
      head: v("--font-heading"),
      body: v("--font-body"),
    };
    return ink;
  }

  return {
    /** `middle`: where on the canvas the compass rests. `radius`: its size there, in pixels. */
    resize(width: number, height: number, middle: { x: number; y: number }, radius: number) {
      const k = Math.min(devicePixelRatio, 2);
      W = width;
      H = height;
      centre = middle;
      R = radius;
      canvas.width = W * k;
      canvas.height = H * k;
    },
    /** Sets what draw() shows. Returns the place's spot on the canvas. */
    pose({ x = 0, y = 0, size = 1, angle, speed = 0, star = 0.5, chart = 1, place, mark = 1, dive = 0, beat = 0.4 }: Pose) {
      const scale = R * size * ZOOM ** dive;
      const px = place.x * KM;
      const py = place.y * KM;
      const spot = {
        x: mix(centre.x + x + px * R * size, centre.x, dive),
        y: mix(centre.y + y + py * R * size, centre.y, dive),
      };
      now = { ox: spot.x - px * scale, oy: spot.y - py * scale, scale, angle, speed, star, chart, mark, beat, place, dive };
      return spot;
    },
    draw() {
      if (!now) return;
      const ink = colours();
      const { ox, oy, scale: s, chart, mark, beat, place, dive } = now;
      const k = canvas.width / W;
      const line = (w: number) => w / s; // a width in pixels, whatever the zoom
      const circle = (r: number, a = 1) => { g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a); };
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(k * s, 0, 0, k * s, k * ox, k * oy);

      if (chart > 0.001) {
        const wide = Math.sqrt(ZOOM ** dive);
        g.globalAlpha = clamp(chart * 4);
        g.fillStyle = ink.face;
        circle(1);
        g.fill();
        /* The chart: distance rings and the coast, held inside the degrees. */
        g.save();
        circle(0.83);
        g.clip();
        g.strokeStyle = ink.line;
        g.globalAlpha = 0.32 * chart;
        g.lineWidth = line(1);
        g.setLineDash([line(3), line(6)]);
        for (const km of [50, 100, 200]) { circle(km * KM * mix(0.7, 1, chart)); g.stroke(); }
        g.setLineDash([]);
        g.scale(KM / 10, KM / 10);
        g.fillStyle = ink.ink;
        g.globalAlpha = 0.16 * chart;
        g.fill(LAND);
        g.lineWidth = line(1.2 * wide) / (KM / 10);
        g.lineJoin = "round";
        g.globalAlpha = 0.9 * chart;
        // The coast draws itself in as the chart arrives.
        if (chart < 1) g.setLineDash([chart * 4000, 4000]);
        g.stroke(LAND);
        g.restore();
        /* The degrees, running round from north. */
        g.strokeStyle = g.fillStyle = ink.line;
        g.globalAlpha = 1;
        g.lineWidth = line(1.5);
        circle(0.985, chart);
        g.stroke();
        for (let d = 0; d < 360 * chart; d += 2) {
          const ten = d % 10 === 0;
          g.globalAlpha = ten ? 0.95 : 0.45;
          g.lineWidth = line((ten ? 1.6 : 1) * wide);
          g.beginPath();
          g.moveTo(...at(d, 0.962));
          g.lineTo(...at(d, d % 30 === 0 ? 0.915 : ten ? 0.93 : 0.945));
          g.stroke();
        }
        g.textAlign = "center";
        g.textBaseline = "middle";
        for (let d = 0; d < 360; d += 30) {
          const letter = LETTERS[d];
          g.globalAlpha = clamp((chart * 360 - d) / 30) * (letter ? 1 : 0.85);
          g.fillStyle = letter ? ink.ink : ink.line;
          text(letter || String(d), at(d, 0.86), letter ? 0.075 : 0.036, letter ? 600 : 500);
        }
        g.fillStyle = ink.line;
        for (const km of s < 180 ? [200] : [100, 200]) { g.globalAlpha = 0.8 * chart; text(`${km} km`, [km * KM * 0.72, km * KM * 0.695], 0.028, 500); }
        /* A sweep of light trails the star while it turns. */
        const glow = Math.min(0.5, Math.abs(now.speed) / 260) * chart;
        if (glow > 0.01 && "createConicGradient" in g) {
          const right = now.speed > 0;
          const sweep = g.createConicGradient((now.angle - 90) * rad, 0, 0);
          const clear = "transparent";
          if (right) { sweep.addColorStop(0, clear); sweep.addColorStop(0.75, clear); sweep.addColorStop(1, ink.gold); }
          else { sweep.addColorStop(0, ink.gold); sweep.addColorStop(0.25, clear); sweep.addColorStop(1, clear); }
          g.globalAlpha = glow;
          g.fillStyle = sweep;
          circle(0.9);
          g.fill();
        }
      }

      /* The star, exactly as in the logo. */
      g.save();
      g.rotate(now.angle * rad);
      g.scale(now.star, now.star);
      // Alone on the navy headline the star needs its light shade; on the chart it has the chart's.
      g.globalAlpha = 1;
      g.fillStyle = ink.openShade;
      g.fill(SHADE);
      g.globalAlpha = clamp(chart * 4);
      g.fillStyle = ink.shade;
      g.fill(SHADE);
      g.globalAlpha = 1;
      g.fillStyle = ink.gold;
      g.fill(LIGHT);
      g.restore();

      /* The way there: a line out to the place, a light running along it, and the heading marked on the degrees. */
      if (mark > 0.001) {
        const ex = place.x * KM * mark;
        const ey = place.y * KM * mark;
        g.globalAlpha = mark;
        g.fillStyle = g.strokeStyle = ink.ink;
        if (place.x || place.y) {
          g.lineWidth = line(2);
          g.setLineDash([line(2), line(6)]);
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(ex, ey);
          g.stroke();
          g.setLineDash([]);
          g.lineCap = "butt";
          g.beginPath();
          g.arc(ex * beat, ey * beat, line(3.5), 0, 7);
          g.fill();
        }
        g.beginPath();
        g.arc(ex, ey, line(6), 0, 7);
        g.fill();
        g.lineWidth = line(2);
        g.globalAlpha = mark * (1 - beat);
        g.beginPath();
        g.arc(ex, ey, line(8 + beat * 26), 0, 7);
        g.stroke();
        g.globalAlpha = mark;
        g.fillStyle = ink.gold;
        g.save();
        g.rotate(place.bearing * rad);
        g.beginPath();
        g.moveTo(0, -0.9);
        g.lineTo(-0.028, -0.975);
        g.lineTo(0.028, -0.975);
        g.closePath();
        g.fill();
        g.restore();
      }
      g.globalAlpha = 1;

      /** Text at `[x, y]`, `size` in chart units. Drawn in pixels, since browsers will not set type smaller than one. */
      function text(words: string, [tx, ty]: Point, size: number, weight: number) {
        g.save();
        g.translate(tx, ty);
        g.scale(1 / s, 1 / s);
        g.font = `${weight} ${Math.max(size * s, 9)}px ${weight === 600 || size > 0.03 ? ink.head : ink.body}`;
        g.fillText(words, 0, 0);
        g.restore();
      }
    },
  };
}
