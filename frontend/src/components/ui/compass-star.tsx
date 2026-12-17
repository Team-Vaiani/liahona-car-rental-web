import { cn } from "@/lib/cn";

/**
 * The compass star from the Liahona logo, drawn as an SVG so it stays sharp at any size: four long points
 * (north, east, south, west) and four short diagonal ones, each split into a light and a shaded half.
 * Decorative only. The halves take their colours from `lightClassName` and `shadeClassName` (fill-* utilities).
 */
export function CompassStar({
  className,
  lightClassName = "fill-accent",
  shadeClassName = "fill-foreground",
}: {
  className?: string;
  lightClassName?: string;
  shadeClassName?: string;
}) {
  const halves = POINTS.flatMap(({ angle, length }) => [
    { d: triangle(angle, length, angle + 45), light: true },
    { d: triangle(angle, length, angle - 45), light: false },
  ]);
  return (
    <svg viewBox="-100 -100 200 200" aria-hidden="true" focusable="false" className={cn("block", className)}>
      {halves.map(({ d, light }, index) => (
        <path key={index} d={d} className={light ? lightClassName : shadeClassName} />
      ))}
    </svg>
  );
}

/** The long cardinal points reach the edge; the diagonals stop a little over halfway. */
const POINTS = [0, 90, 180, 270].flatMap((angle) => [
  { angle, length: 100 },
  { angle: angle + 45, length: 52 },
]);

/** Where the halves meet the centre: the base of each point, between two neighbouring points. */
const BASE = 13;

const at = (degrees: number, radius: number) => {
  const r = ((degrees - 90) * Math.PI) / 180;
  return `${(Math.cos(r) * radius).toFixed(2)} ${(Math.sin(r) * radius).toFixed(2)}`;
};

const triangle = (angle: number, length: number, side: number) => `M0 0L${at(angle, length)}L${at(side, BASE)}Z`;
