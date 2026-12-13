import map from "@svg-maps/france.departments";
import { key } from "./scale";

export type P = [x: number, y: number];
export interface Dept { key: string; name: string; rings: P[][]; center: P; box: [x0: number, y0: number, x1: number, y1: number] }

const [, , W, H] = map.viewBox.split(" ").map(Number);
export const SIZE = { w: W, h: H };

/** Les tracés du fond de carte n'utilisent que `m` (points relatifs) et `z`. L'origine passe au centre de la France. */
function rings(path: string): P[][] {
  const out: P[][] = []; let x = -W / 2, y = -H / 2;
  for (const part of path.split("z")) {
    const n = part.replace("m", "").trim(); if (!n) continue;
    const ring: P[] = [];
    for (const pair of n.split(/\s+/)) {
      const [dx, dy] = pair.split(",").map(Number); x += dx; y += dy;
      if (!ring.length || Math.hypot(dx, dy) > 0.01) ring.push([x, y]);
    }
    [x, y] = ring[0]; // après `z`, on repart du début de la forme
    out.push(ring);
  }
  return out;
}

function centroid(ring: P[]): { a: number; c: P } {
  let a = 0, cx = 0, cy = 0;
  ring.forEach(([x0, y0], i) => { const [x1, y1] = ring[(i + 1) % ring.length], k = x0 * y1 - x1 * y0; a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k; });
  return { a: Math.abs(a / 2), c: [cx / (3 * a), cy / (3 * a)] };
}

export const DEPTS: Dept[] = map.locations.map((l) => {
  const r = rings(l.path), main = r.map(centroid).sort((a, b) => b.a - a.a)[0], all = r.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  return { key: key(l.name), name: l.name.replace("Ville de ", ""), rings: r, center: main.c, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
});

const inside = ([x, y]: P, ring: P[]) => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
};
/** Le département sous un point, ou -1 en mer et à l'étranger. */
export const under = (p: P) => DEPTS.findIndex((d) => p[0] >= d.box[0] && p[0] <= d.box[2] && p[1] >= d.box[1] && p[1] <= d.box[3] && d.rings.some((r) => inside(p, r)));

export const SAMPLES = 64;
export interface Route { points: P[]; below: number[] }
/** Un trajet dessiné, légèrement courbe pour séparer les routes de même direction. Ce n'est pas un itinéraire routier. */
export function route(a: P, b: P): Route {
  const dx = b[0] - a[0], dy = b[1] - a[1], side = dx * dy > 0 ? 1 : -1, m: P = [(a[0] + b[0]) / 2 - dy * 0.1 * side, (a[1] + b[1]) / 2 + dx * 0.1 * side];
  const points = Array.from({ length: SAMPLES }, (_, i): P => {
    const t = i / (SAMPLES - 1), u = 1 - t;
    return [u * u * a[0] + 2 * u * t * m[0] + t * t * b[0], u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]];
  });
  return { points, below: points.map(under) };
}
