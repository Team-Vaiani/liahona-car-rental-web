/** When each part of the Tours page's compass journey happens, measured in screens scrolled. */
const HOLD = 0.5;
const DIVE = 0.7;
const STAY = 0.8;
const PER_PHOTO = 0.4;
const BACK = 0.6;

export interface Leg {
  start: number;
  /** The compass closes in on the place… */
  dive: number;
  /** …its photo is open… */
  open: number;
  /** …the photo closes again… */
  close: number;
  /** …and the star has turned to the next tour. */
  end: number;
}

/** One leg for each tour, by how many photos it has, then the closing list of tours (`outro`). */
export function journeyLegs(photoCounts: number[]) {
  let at = 1;
  const legs = photoCounts.map((count): Leg => {
    const start = at;
    const open = start + HOLD + DIVE;
    const close = open + (count > 1 ? count * PER_PHOTO : STAY);
    at = close + BACK;
    return { start, dive: start + HOLD, open, close, end: at };
  });
  const outro = at + 0.3;
  // Where "Keep Scrolling" goes, tap by tap: each tour's direction, each of its photos, and the closing list.
  const stops = legs.flatMap(({ start, open, close }, n) => {
    const count = photoCounts[n];
    return [start + 0.4, ...Array.from({ length: count }, (_, i) => open + ((i + 0.5) / count) * (close - open))];
  });
  return { legs, outro, total: at + 0.75, stops: [...stops, outro + 0.2] };
}
