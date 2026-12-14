import type { Layout, Telescopic } from "../data";
import { DECK, frame, LEG_INSET, ROAD, stock, trolleyAisles, workAisles, type Goods, type Pallet } from "./model";

/**
 * Les mouvements de la scène, calculés une fois au chargement. Tout est une fonction du temps `t` en secondes :
 * on peut donc mettre en pause, revenir en arrière et tester les trajets sans rien afficher.
 * Repère du JSON : x le long des quais, y vers le fond, angle 0 vers +x.
 * Les gestes sont accélérés et les distances sont vraies. Les durées ne sont pas celles du classeur.
 */
export const DURATION = 150;
export type Kind = "truck" | "reach" | "jack" | "ejack";
export type ActId = "morning" | "afternoon";

/** Vitesses de la scène, en m/s. */
const SPEED = { jack: 2.1, ejack: 2.3, reach: 3.2, road: 11, back: 3.6 };
/** Rectangle au sol de chaque engin autour de son centre de rotation, opérateur compris : avant, arrière, demi-largeur. */
export const FOOT: Record<Kind, [number, number, number]> = { truck: [4.5, -12, 1.3], reach: [1.22, -1.2, 0.64], jack: [1.05, -1.25, 0.4], ejack: [1.05, -1.6, 0.42] };
/** Distance entre le centre de rotation et le centre de la palette portée. */
export const HOLD: Record<Kind, number> = { truck: 0, reach: 0.62, jack: 0.45, ejack: 0.45 };
/** Semi-remorque : pivot d'attelage vers arrière de caisse, et vers le milieu des essieux. */
export const REAR = 12, AXLE = 7.7;

export interface Pose { x: number; y: number; h: number; h2: number; lift: number; reach: number; step: number; s: number }
type Key = Pose & { t: number };
type P2 = [number, number];
const FIELDS = ["x", "y", "h", "h2", "lift", "reach", "step", "s"] as const;
const turnTo = (from: number, to: number) => { const d = (to - from) % (2 * Math.PI); return from + (d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d); };
const NORTH = Math.PI / 2, SOUTH = -Math.PI / 2;

/**
 * Une palette ou ce qu'elle porte. `fill` compte les boîtes. `film` : le moment où la filmeuse commence, `-Infinity` si la palette est arrivée filmée.
 * `deck` : le support, une palette EUR sauf indication. `slow` : un mouvement sur place, étalé sur une seconde.
 */
export interface Cargo {
  kind: Pallet["kind"]; tone: number; from: number; film: number; deck: "eur" | "wide" | "none";
  moves: { t: number; on: Track | null; x: number; y: number; z: number; h: number; spin?: boolean; slow?: boolean }[]; fill: { t: number; load: number }[];
}
/** Durée d'un filmage dans la scène, et part de la hauteur déjà filmée à l'instant t : le film monte, puis redescend. */
export const WRAP = 2 * Math.PI;
export const filmed = (c: Cargo, t: number) => { const run = t - c.film; return run >= Math.PI ? 1 : run <= 0 ? 0 : (1 - Math.cos(run)) / 2; };

export class Track {
  /** Un camion n'existe qu'entre son arrivée et son départ. */
  from = -Infinity; gone = Infinity;
  kind: Kind; keys: Key[]; ops: (() => void)[] = [];
  constructor(kind: Kind, t: number, x: number, y: number, h: number) { this.kind = kind; this.keys = [{ t, x, y, h, h2: h, lift: 0, reach: 0, step: 0, s: 0 }]; }
  get end() { return this.keys[this.keys.length - 1]; }
  get hold() { return HOLD[this.kind]; }
  push(dt: number, p: Partial<Pose>) { this.keys.push({ ...this.end, ...p, t: this.end.t + dt }); return this; }
  wait(s: number) { return s > 0 ? this.push(s, {}) : this; }
  until(t: number) { return this.wait(t - this.end.t); }
  face(h: number) { const g = turnTo(this.end.h, h), d = Math.abs(g - this.end.h); return d < 0.02 ? this : this.push(0.25 + d / 2.4, { h: g, h2: g }); }
  lift(z: number) { return this.push(0.2 + Math.abs(z - this.end.lift) / 1.3, { lift: z }); }
  extend(r: number) { return this.push(0.7, { reach: r }); }
  /** Suit des points en arrondissant les angles. En marche arrière, l'engin regarde à l'opposé. */
  go(points: P2[], back = false, r = 0.9) {
    const path = round([[this.end.x, this.end.y], ...points], r), flip = back ? Math.PI : 0;
    if (path.length < 2) return this;
    this.face(Math.atan2(path[1][1] - path[0][1], path[1][0] - path[0][0]) + flip);
    return this.ride(path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.max(1, i)]; const h = Math.atan2(b[1] - a[1], b[0] - a[0]) + flip; return [...p, h, h]; }), SPEED[this.kind === "truck" ? "road" : this.kind], 2.5);
  }
  /** Parcourt une liste [x, y, angle, angle de la remorque] avec un départ et un arrêt progressifs. */
  ride(path: number[][], top: number, acc: number) {
    const at = [0]; path.slice(1).forEach((p, i) => at.push(at[i] + Math.hypot(p[0] - path[i][0], p[1] - path[i][1])));
    const len = at[at.length - 1], v = (d: number) => Math.min(top, Math.sqrt(2 * acc * d + 0.16), Math.sqrt(2 * acc * (len - d) + 0.16));
    const s0 = this.end.s;
    path.slice(1).forEach((p, i) => {
      const d = at[i + 1] - at[i]; if (d < 1e-4) return;
      const h = turnTo(this.end.h, p[2]);
      this.push(d / v((at[i] + at[i + 1]) / 2), { x: p[0], y: p[1], h, h2: this.kind === "truck" ? turnTo(this.end.h2, p[3]) : h, s: s0 + at[i + 1] });
    });
    return this;
  }
  grab(c: Cargo) { const t = this.end.t; this.ops.push(() => c.moves.push({ t, on: this, x: 0, y: 0, z: 0, h: 0 })); return this; }
  drop(c: Cargo, o: { z?: number; spin?: boolean } = {}) {
    const { t, x, y, h, reach, lift } = this.end, d = this.hold + reach;
    this.ops.push(() => c.moves.push({ t, on: null, x: x + Math.cos(h) * d, y: y + Math.sin(h) * d, z: o.z ?? lift, h, spin: o.spin }));
    if (o.spin) this.ops.push(() => { c.film = t; });
    return this;
  }
  /** Ce que la machine fait d'une charge posée : la lever ou la descendre, sans que l'engin la touche. */
  hoist(c: Cargo, [x, y]: P2, z: number) { const t = this.end.t; this.ops.push(() => c.moves.push({ t, on: null, x, y, z, h: NORTH, slow: true })); return this; }
  at(t: number): Pose {
    const k = this.keys; let a = 0, b = k.length - 1;
    if (t <= k[0].t) return k[0]; if (t >= k[b].t) return k[b];
    while (b - a > 1) { const m = (a + b) >> 1; if (k[m].t <= t) a = m; else b = m; }
    const f = (t - k[a].t) / (k[b].t - k[a].t || 1), o = {} as Pose;
    for (const n of FIELDS) o[n] = k[a][n] + (k[b][n] - k[a][n]) * f;
    return o;
  }
}

function round(p: P2[], r: number): P2[] {
  const q = p.filter((v, i) => !i || Math.hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1]) > 0.01), out: P2[] = [q[0]];
  const line = (b: P2) => { const a = out[out.length - 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)); for (let i = 1; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };
  for (let i = 1; i < q.length; i++) {
    if (i === q.length - 1) { line(q[i]); break; }
    const [a, b, c] = [q[i - 1], q[i], q[i + 1]], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), d = Math.min(r, la * 0.48, lc * 0.48);
    const s: P2 = [b[0] + ((a[0] - b[0]) * d) / la, b[1] + ((a[1] - b[1]) * d) / la], e: P2 = [b[0] + ((c[0] - b[0]) * d) / lc, b[1] + ((c[1] - b[1]) * d) / lc];
    line(s);
    for (let k = 1; k <= 8; k++) { const u = k / 8, v = 1 - u; out.push([v * v * s[0] + 2 * u * v * b[0] + u * u * e[0], v * v * s[1] + 2 * u * v * b[1] + u * u * e[1]]); }
  }
  return out;
}

/** Deux rectangles orientés se touchent-ils ? (axes séparateurs) */
export function corners(p: { x: number; y: number }, h: number, [f, b, w]: [number, number, number], pad = 0): P2[] {
  const c = Math.cos(h), s = Math.sin(h);
  return ([[f + pad, w + pad], [f + pad, -w - pad], [b - pad, -w - pad], [b - pad, w + pad]] as P2[]).map(([u, v]) => [p.x + u * c - v * s, p.y + u * s + v * c]);
}
export function touch(a: P2[], b: P2[]) {
  // appelée des centaines de milliers de fois à l'ouverture de la scène : aucun tableau n'est créé ici
  for (let k = 0; k < 8; k++) {
    const q = k < 4 ? a : b, i = k % 4, p0 = q[i], p1 = q[(i + 1) % 4], nx = p1[1] - p0[1], ny = p0[0] - p1[0];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let n = 0; n < 4; n++) {
      const u = a[n][0] * nx + a[n][1] * ny, v = b[n][0] * nx + b[n][1] * ny;
      if (u < a0) a0 = u; if (u > a1) a1 = u; if (v < b0) b0 = v; if (v > b1) b1 = v;
    }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
/** Deux points sont-ils à moins de `r` l'un de l'autre ? */
const near = (dx: number, dy: number, r: number) => dx * dx + dy * dy < r * r;
/** Le cercle autour d'un rectangle : un test rapide avant `touch`. */
const around = (q: P2[]) => { const x = (q[0][0] + q[2][0]) / 2, y = (q[0][1] + q[2][1]) / 2; return { q, x, y, r: Math.hypot(q[0][0] - x, q[0][1] - y) + 0.01 }; };

/**
 * Un opérateur monte deux palettes à tour de rôle, au bout d'un tapis : la palette n est finie à `(n + 1) * every - ahead`.
 * Le rythme est celui de la scène, pas celui du classeur.
 */
export interface Builder { x: number; y: number; every: number; ahead: number; /** Écart entre le milieu et chaque palette, `SIDE` par défaut. */ side?: number }
export const SIDE = 1.1;
export const builderAt = (b: Builder, t: number) => { const n = Math.floor((t + b.ahead) / b.every); return { n, side: n % 2 ? 1 : -1 }; };

export interface Truck { track: Track; load: "bulk" | "loose" | "none"; box: boolean; dock: number; docked: number; leaves: number; opens: number }
export interface Act { id: ActId; trucks: Truck[]; movers: Track[]; cargo: Cargo[]; people: { x: number; y: number; h: number; /** Superviseur : autre gilet, autre casque. */ boss?: boolean }[]; table: P2; builders: Builder[]; changer: Changer }
/** Le changeur de palettes : sa place, et pour chaque charge les moments où il serre, lève, redescend et lâche. */
export interface Changer { at: P2; grips: { close: number; rise: number; fall: number; open: number }[] }
export const RISE = 0.3;

/** Sortie d'un quai vers l'est : le pivot suit une ligne droite puis un quart de cercle, la remorque suit l'attelage. */
function exitPath(x0: number, road: number, upTo: number) {
  const R = 9, ds = 0.4, out: number[][] = []; let x = x0, y = -0.65 - REAR, h = SOUTH, t = SOUTH;
  for (;;) {
    out.push([x, y, h, t]);
    if (x >= upTo) return out;
    if (y <= road + R && h < 0) h = Math.min(0, h + ds / R);
    if (h === 0) y += (road - y) * 0.1;
    x += Math.cos(h) * ds; y += Math.sin(h) * ds; t += (ds / AXLE) * Math.sin(h - t);
  }
}

export function plan(l: Layout, size: Goods, tele: Telescopic | null = null): Record<ActId, Act> {
  const zone = (id: string) => l.zones.find((z) => z.id === id)!, recep = zone("recep"), ship = zone("ship"), wrap = zone("wrap"), cross = zone("cross_aisle"), bulk = zone("pallet");
  const doors = l.dock_doors.map((d) => d.x_center), road = l.outside.truck_apron.y0 + ROAD.access, full = size.boxes, f = frame(l);
  const { free, refill } = stock(l, size, f), rowsY = [0, 1, 2, 3, 4].map((i) => cross.y0 - 1.75 - i * 1.35); // du nord au sud, au bout des voies de quai
  const home = l.racks.row_y0 + 1.6, east = cross.y0 + 1.05, west = cross.y1 - 1.45, strip = 3.5; // voie nord : assez loin du collecteur pour tourner
  // le couloir des quais passe entre les portes et les palettes en attente. La filmeuse et le poste des commandes s'ouvrent vers les quais :
  // on les sert depuis `pause`, et qui ne s'y arrête pas les contourne par `low`, plus près de la façade
  const hall = 6.1, pause = wrap.y0, low = 3, table: P2 = [(wrap.x0 + wrap.x1) / 2, (wrap.y0 + wrap.y1) / 2];
  const mid = (a: { x0: number; x1: number }) => (a.x0 + a.x1) / 2;
  const cargo = (kind: Pallet["kind"], at: Partial<Cargo["moves"][number]>, load = full, tone = 0.5, deck: Cargo["deck"] = "eur"): Cargo => ({ kind, tone, from: -1e9, film: -Infinity, deck, moves: [{ t: -1e9, on: null, x: 0, y: 0, z: 0, h: NORTH, ...at }], fill: [{ t: -1e9, load }] });

  // obstacles fixes au sol : poteaux et pieds de la mezzanine
  const m = l.mezzanine, legs = [m.x0 + 0.2, (2 * m.x0 + m.x1) / 3, (m.x0 + 2 * m.x1) / 3, m.x1 - 0.2].flatMap((x) => [m.y0 + LEG_INSET, m.y1 - 0.2].map((y): P2 => [x, y]));
  const fixed = [...f.columns.map((c): P2 => [(c[0] + c[1]) / 2, (c[2] + c[3]) / 2]), ...legs].map(([x, y]) => corners({ x, y }, 0, [0.15, -0.15, 0.15]));
  // au sol, les tapis sont des obstacles. Le collecteur traverse l'allée principale au passage marqué : le matin, les tapis sont
  // à l'arrêt et la partie relevable est levée, les chariots passent. L'après-midi elle est baissée, et chacun reste de son côté.
  const { items: belts, collector } = l.conveyors.belt_modules;
  for (const b of belts) fixed.push(corners({ x: b.x_center, y: b.y0 }, NORTH, [b.y1 - b.y0, 0, b.width / 2]));
  const gate = collector.gated_crossing, [start, turn, tail] = collector.path, half = collector.width / 2;
  fixed.push(corners({ x: start[0], y: start[1] }, 0, [turn[0] - start[0] + half, -half, half]), corners({ x: tail[0], y: tail[1] }, NORTH, [gate.y0 - tail[1], 0, half]));
  const shut = corners({ x: gate.x, y: gate.y0 }, NORTH, [gate.y1 - gate.y0, 0, half + 0.6]);

  const slotsFor = (kind: Pallet["kind"]) => kind === "can" ? free.cans : (() => {
    const order = workAisles(l), near = (s: Pallet) => order.findIndex((a) => Math.abs(s.x - mid(a)) < 2.3);
    return [...free.racks].sort((a, b) => near(a) - near(b) || a.y - b.y);
  })();
  const aisles = [...l.racks.aisles, ...l.mass_storage.access_aisles].map(mid);
  const aisleOf = (s: Pallet) => aisles.reduce((a, b) => (Math.abs(b - s.x) < Math.abs(a - s.x) ? b : a));

  function act(id: ActId): Act {
    const movers: Track[] = [], trucks: Truck[] = [], all: Cargo[] = [], people: Act["people"] = [], builders: Builder[] = [];
    const add = (c: Cargo) => { all.push(c); return c; };
    const walls = (id === "morning" ? fixed : [...fixed, shut]).map(around);
    // la palette qui recharge un couloir à gravité : elle attend en hauteur le matin, et descend l'après-midi
    const feed = refill && add(cargo("box", { x: refill.from.x, y: refill.from.y, z: refill.from.z, h: 0 }));
    /** Ajoute une mission en attendant, si besoin, que le chemin soit libre. Refusée si elle dépasse la fin de la scène. */
    const mission = (k: Track, run: () => void, limit = DURATION - 1) => {
      const n = k.keys.length, [front, rear, half] = FOOT[k.kind], reach = Math.hypot(Math.max(front, -rear) + 0.06, half + 0.06);
      for (let w = 0; w <= 70; w += 1.5) {
        k.keys.length = n; k.ops = [];
        const t0 = k.end.t; k.wait(w); run();
        if (k.end.t > limit) break;
        let ok = true;
        // un premier passage large écarte vite les départs impossibles, le second est fin
        for (const dt of [0.6, 0.1]) for (let t = Math.max(t0, 0); ok && t <= k.end.t; t += dt) {
          const p = k.at(t), me = corners(p, p.h, FOOT[k.kind], 0.06);
          ok = !walls.some((w) => near(w.x - p.x, w.y - p.y, w.r + reach) && touch(me, w.q)) && !movers.some((o) => { if (o === k) return false; const q = o.at(t); return near(q.x - p.x, q.y - p.y, 3.6) && touch(me, corners(q, q.h, FOOT[o.kind])); });
        }
        if (ok) { k.ops.forEach((o) => o()); k.ops = []; return true; }
      }
      k.keys.length = n; k.ops = []; return false;
    };
    /** Un camion : il arrive de l'ouest, recule à quai, puis repart vers l'est. `null` = déjà là au début, ou encore là à la fin. */
    const truck = (dock: number, docked: number | null, leaves: number | null, load: Truck["load"], box = false) => {
      const x = doors[dock], out = exitPath(x, road, 230), back = exitPath(x, road, x + 42).reverse();
      let k: Track, opens = -1e3;
      if (docked == null) k = new Track("truck", -1e3, x, out[0][1], SOUTH);
      else {
        const start = back[0]; k = new Track("truck", 0, -150, start[1], 0);
        back[0][3] = 0;
        k.go([[start[0], start[1]]]); opens = k.end.t; k.wait(1.6).ride(back, SPEED.back, 1.4);
        const shift = docked - k.end.t; for (const q of k.keys) q.t += shift;
        opens += shift; k.from = k.keys[0].t;
      }
      if (leaves != null) { k.until(leaves).ride(out, SPEED.road, 1.8); k.gone = k.end.t; }
      const t: Truck = { track: k, load, box, dock, docked: docked ?? -1e3, leaves: leaves ?? 1e4, opens };
      trucks.push(t); return t;
    };
    /** Place d'une palette dans la remorque : 3 de front, en partant des portes. Repère de la remorque, tournée vers l'avant. */
    const inside = (row: number, col: number) => ({ x: -REAR + 0.75 + row * 1.25, y: (col - 1) * 0.81, z: 0, h: 0 });
    const real = (dock: number, row: number, col: number): P2 => [doors[dock] + (col - 1) * 0.81, -0.65 - 0.75 - row * 1.25];
    const reachTruck = (x: number) => { const k = new Track("reach", 0, x, west, Math.PI); movers.push(k); return k; };
    const lane = (k: Track, x: number) => (x > k.end.x ? east : west);
    /** Prend ou pose au sol, face au sud, depuis l'allée principale. */
    /** Entre dans une allée ; à la fin de chaque mission, l'engin attend là, hors du passage. */
    const enter = (k: Track, a: number, y: number) => k.go(Math.abs(k.end.x - a) < 0.1 && k.end.y > cross.y1 ? [[a, y]] : [[k.end.x, lane(k, a)], [a, lane(k, a)], [a, y]]);
    const floor = (k: Track, x: number, y: number) => { const c = (cross.y0 + cross.y1) / 2; k.go([[k.end.x, lane(k, x)], [x, lane(k, x)], [x, c - 0.4]].filter((q, i) => i || Math.abs(q[1] - k.end.y) > 0.3) as P2[]).face(SOUTH).go([[x, y + k.hold]]); };
    const leave = (k: Track) => { k.lift(0.12).go([[k.end.x, (cross.y0 + cross.y1) / 2]], true); };
    /** Va à une place de stockage, monte, avance, puis `what` prend ou pose, et l'engin revient à l'entrée de l'allée. */
    const shelf = (k: Track, s: Pallet, put: boolean, what: () => void) => {
      const a = aisleOf(s), side = s.x > a ? 0 : Math.PI, dir = Math.sign(s.x - a), need = Math.abs(s.x - a) - k.hold - 0.6;
      enter(k, a, s.y).face(side).lift(s.z + (put ? 0.14 : 0)).go([[a + dir * need, s.y]]).extend(0.6);
      if (put) k.lift(s.z);
      what();
      if (!put) k.lift(s.z + 0.14);
      k.extend(0).go([[a, s.y]], true).lift(0.12).face(SOUTH).go([[a, home]]);
    };

    /** Palettes vides en pile, puis deux palettes en cours au bout du tapis. `next` rend la palette finie n, `refill` en remet une vide à sa place. */
    const station = (b: Builder, stack: P2, goal: number) => {
      const spot = (n: number): P2 => [b.x + (n % 2 ? 1 : -1) * (b.side ?? SIDE), b.y], slots = new Map<number, Cargo>();
      const fill = (c: Cargo, n: number) => { const t0 = n * b.every - b.ahead; for (let i = 1; i <= goal; i++) c.fill.push({ t: t0 + (i * b.every) / goal, load: i }); c.film = Infinity; slots.set(n, c); };
      for (let i = 0; i < 9; i++) add(cargo("box", { x: stack[0], y: stack[1], z: i * DECK }, 0));
      for (const n of [0, 1]) { const [x, y] = spot(n); fill(add(cargo("box", { x, y }, 0)), n); }
      return {
        spot, ready: (n: number) => (n + 1) * b.every - b.ahead, get: (n: number) => slots.get(n),
        /** `from` : 1 si l'engin vient du nord, -1 s'il vient du sud ; `side` : pareil, pour la pile de palettes vides. `lane` : la ligne où il tourne. */
        refill: (k: Track, n: number, from: 1 | -1, lane: number, limit = DURATION, side: 1 | -1 = from) => {
          const e = cargo("box", {}, 0), [x, y] = spot(n); let got = 0;
          if (!mission(k, () => {
            k.go([[k.end.x, lane], [stack[0], lane], [stack[0], stack[1] + side * k.hold]]).wait(0.3); got = k.end.t;
            k.grab(e).lift(0.06).go([[stack[0], lane]], true).go([[x, lane], [x, y + from * k.hold]]).lift(0).drop(e).go([[x, lane]], true);
            if (side !== from) k.go([[b.x, lane]]).face(SOUTH);
          }, limit)) return false;
          e.from = got; fill(add(e), n); return true;
        },
      };
    };

    // zone de transfert : le changeur, les palettes EUR vides et les palettes 100×120 libérées. Les positions sont notre choix.
    const T = zone("transfer"), changer: Changer = { at: [T.x0 + 3.4, 10.2], grips: [] }, eurs: P2 = [T.x0 + 0.7, 3], wides: P2 = [T.x0 + 0.9, 9.6];
    for (let i = 0; i < size.yard.stack; i++) { add(cargo("box", { x: eurs[0], y: eurs[1] - 1.35, z: i * DECK }, 0)); add(cargo("box", { x: wides[0], y: wides[1] + 1.35, z: i * DECK }, 0, 0.5, "wide")); }
    // le classeur prévoit le transpalette électrique pour le changement de palettes (Chosen Tasks). Il n'y en a qu'un : l'après-midi, il charge les camions
    const transfer = () => {
      const aisle = 6.2, M = changer.at, k = new Track("ejack", 0, M[0], aisle, SOUTH), spare = [0, 1, 2, 3].map((i) => add(cargo("box", { x: eurs[0], y: eurs[1], z: i * DECK }, 0))); movers.push(k);
      // des charges reçues sur palettes 100×120 : la palette et la marchandise sont deux objets
      const wait = [3.2, 4.5, 5.8].map((x): P2 => [T.x0 + x, 2.6]), jobs = wait.map(([x, y], i) => ({ x, y, goods: add(cargo("box", { x, y }, full, i / 3, "none")), old: add(cargo("box", { x, y }, 0, 0.5, "wide")) }));
      jobs.forEach(({ x, y, goods, old }, i) => {
        const fresh = spare[spare.length - 1 - i], grip = { close: 0, rise: 0, fall: 0, open: 0 };
        mission(k, () => {
          k.go([[k.end.x, aisle], [x, aisle], [x, y + k.hold]]).wait(0.3).grab(old).grab(goods).lift(0.06).go([[x, aisle]], true).go([[M[0], aisle], [M[0], M[1] - k.hold]]).lift(0).drop(old).drop(goods);
          grip.close = k.end.t; k.wait(1); grip.rise = k.end.t; k.hoist(goods, M, RISE).wait(1.1);
          k.grab(old).lift(0.06).go([[M[0], aisle]], true).go([[wides[0], aisle]]).face(NORTH).lift(i * DECK + 0.03).go([[wides[0], wides[1] - k.hold]]).lift(i * DECK).drop(old).go([[wides[0], aisle]], true);
          k.go([[eurs[0], aisle], [eurs[0], eurs[1] + k.hold]]).lift((spare.length - 1 - i) * DECK).grab(fresh).go([[eurs[0], aisle]], true).lift(0.06).go([[M[0], aisle], [M[0], M[1] - k.hold]]).lift(0).drop(fresh);
          grip.fall = k.end.t; k.hoist(goods, M, 0).wait(1.1); grip.open = k.end.t; k.wait(1);
          const out: P2 = [T.x0 + 5.6, 12.4 - i * 1.4];
          k.grab(fresh).grab(goods).lift(0.06).go([[M[0], aisle]], true).go([[out[0], aisle], [out[0], out[1] - k.hold]]).lift(0).drop(fresh).drop(goods).go([[out[0], aisle]], true);
          k.ops.push(() => changer.grips.push(grip));
        });
      });
    };

    if (id === "morning") {
      transfer();
      // deux camions portent un conteneur : notre hypothèse, le dossier ne dit pas d'où viennent les fournisseurs
      // 7 quais en réception. Les 3 derniers reçoivent les canettes, pour le stockage de masse à l'est.
      const CANS = 4, kindOf = (d: number): Pallet["kind"] => (d >= CANS ? "can" : "box");
      const arms = new Set((tele?.items ?? []).map((i) => l.dock_doors.findIndex((d) => d.id === i.door)));
      // avec l'option, les quais 1 à 3 gardent toute la matinée une remorque de colis en vrac
      if (tele) { for (const d of arms) truck(d, null, null, "loose"); truck(3, 42, null, "bulk", true); }
      else { truck(0, null, null, "bulk"); truck(1, 42, null, "bulk", true); truck(2, null, 123, "bulk"); truck(3, null, null, "bulk"); }
      truck(4, null, 62, "bulk"); truck(4, 120, null, "bulk"); truck(5, null, null, "bulk", true); truck(6, 12, null, "bulk");
      const staged: { c: Cargo; x: number; y: number; row: number; dock: number; t: number; raw?: boolean; gone?: boolean }[] = []; // `raw` : montée ici, pas encore filmée
      // où attendent les palettes d'un quai. Le quai 1 remplit la zone de réception, les quais 2 et 3 leur propre voie.
      // Le matin, le passage du collecteur est ouvert : les canettes attendent dans leur voie, et un chariot les emmène à l'est.
      const pair = [-0.62, 0.62], place = (d: number): number[] => {
        if (arms.has(d)) return [doors[d] - 0.1, doors[d] + 1.2];
        return pair.map((o) => (d ? doors[d] : recep.x1 - 2.6) + o);
      };
      const spots = (d: number) => rowsY.flatMap((y, row) => place(d).map((x) => ({ x, y, row, dock: d })));
      const hold = new Map<Truck, Cargo[]>(), next = doors.map(() => 0);
      for (const t of trucks) {
        const first = t.docked < 0 ? 2 : 0, list: Cargo[] = [];
        // déjà à quai au début : les 2 premières palettes sont sorties et attendent en zone de réception
        for (let i = 0; i < first; i++) { const s = spots(t.dock)[next[t.dock]++]; staged.push({ ...s, c: add(cargo(kindOf(t.dock), { x: s.x, y: s.y })), t: -1 }); }
        if (t.load !== "loose") for (let i = first; i < l_pallets(l); i++) list.push(add(cargo(kindOf(t.dock), { on: t.track, ...inside(Math.floor(i / 3), i % 3) }, full, (i * 7) % 10 / 10)));
        hold.set(t, list);
      }
      const crew = doors.map((x, d) => { const k = new Track("jack", 0, x, arms.has(d) ? 4.9 : strip, SOUTH); movers.push(k); return k; });
      // les trois postes avancent au même rythme : une palette chacun, à tour de rôle
      const posts = [...arms].map((d, i) => {
        const b: Builder = { x: doors[d], y: 2.4, every: 27, ahead: 21 - i * 8 }; builders.push(b);
        return { d, k: crew[d], s: station(b, [doors[d] - 1.35, 8.4], full), on: true }; // la pile de palettes vides est de l'autre côté du passage
      });
      for (let n = 0; posts.some((q) => q.on); n++) for (const post of posts) {
        const { d, k, s } = post, c = s.get(n), q = spots(d)[next[d]]; post.on &&= !!c && !!q; if (!post.on || !c) continue;
        const [x, y] = s.spot(n); let at = 0;
        post.on = mission(k, () => {
          k.until(s.ready(n) + 0.8).go([[k.end.x, 4.9], [x, 4.9], [x, y + k.hold]]).wait(0.3).grab(c).lift(0.06).go([[x, 4.9]], true);
          k.go([[q.x, 5.5], [q.x, q.y - k.hold]]).lift(0).drop(c); at = k.end.t; k.go([[q.x, 4.9]], true).go([[doors[d], 4.9]]).face(SOUTH);
        });
        if (!post.on) continue;
        staged.push({ ...q, c, t: at, raw: true }); next[d]++;
        post.on = s.refill(k, n + 2, 1, 4.9, DURATION, -1);
      }
      // filmeuse : les palettes montées ici y passent avant le stockage. Celles des fournisseurs arrivent déjà filmées.
      const built: typeof staged = [];
      const wrapping = () => {
        const w = new Track("jack", 0, table[0], pause, NORTH), way = 6.65, turn = table[0] - 4, exit = rowsY.slice(0, 4).map((y, row) => ({ x: bulk.x0 + 1.9, y, row, dock: -1 })); movers.push(w);
        let on = add({ ...cargo("box", { x: table[0], y: table[1], z: 0.08, spin: true }), film: 0 }), since = 0;
        for (const p of exit) {
          let at = 0; const done = on;
          if (!mission(w, () => { w.until(since + 7).go([[table[0], table[1] - w.hold]]).grab(done).lift(0.06).go([[table[0], pause]], true).go([[p.x, pause], [p.x, p.y - w.hold]]).lift(0).drop(done); at = w.end.t; w.go([[p.x, pause]], true); })) break;
          staged.push({ ...p, c: done, t: at });
          // avec l'option, les palettes montées aux quais attendent en zone de réception : on va au quai le plus proche
          const next = tele ? staged.filter((s) => s.raw && !s.gone).sort((a, b) => b.dock - a.dock || +(a.t > w.end.t) - +(b.t > w.end.t) || (a.t > w.end.t ? a.t - b.t : b.row - a.row)) : built.filter((s) => !s.gone);
          const q = next.slice(0, 9).find((q) => mission(w, () => {
            // avec l'option, le poste de filmage est loin des palettes : on passe derrière les transpalettes des quais
            w.until(q.t + 1).go([...(tele ? [[turn, pause], [turn - 3, way], [q.x, way]] : [[q.x, pause]]) as P2[], [q.x, q.y - w.hold]]).wait(0.3).grab(q.c).lift(0.06);
            w.go([[q.x, tele ? way : pause]], true).go([...(tele ? [[turn - 3, way], [turn, pause]] : []) as P2[], [table[0], pause], [table[0], table[1] - w.hold]]).drop(q.c, { z: 0.08, spin: true });
            at = w.end.t; w.go([[table[0], pause]], true);
          }));
          if (!q) break;
          q.gone = true; on = q.c; since = at;
        }
      };
      if (!tele) {
        // zone de montage : deux personnes montent des palettes avec les colis en vrac, les palettes finies attendent la filmeuse
        people.push({ x: bulk.x0 + 2.9, y: 8.4, h: 0 }, { x: bulk.x0 + 2.9, y: 12.2, h: 0 });
        [0.2, 0.45].forEach((p, i) => { const c = add(cargo("box", { x: bulk.x0 + 4, y: 8.4 + i * 3.8 }, Math.round(full * p))); c.film = Infinity; for (let n = 1; n * 4 < DURATION; n++) c.fill.push({ t: n * 4, load: Math.min(full, c.fill[0].load + n) }); });
        for (let i = 0; i < 4; i++) { const p = { x: bulk.x0 + 5.75, y: 7.6 + i * 1.5 }, c = add(cargo("box", p, full, i / 4)); c.film = Infinity; built.push({ ...p, c, row: i, dock: -1, t: -1 }); }
        wrapping();
      }
      for (const t of trucks) {
        const k = crew[t.dock]; let i = t.docked < 0 ? 2 : 0;
        if (t.docked > 0) k.until(t.docked + 1.5);
        for (const c of hold.get(t)!) {
          const n = next[t.dock], s = spots(t.dock)[n]; if (!s) break;
          const [px, py] = real(t.dock, Math.floor(i / 3), i % 3), far = Math.abs(s.x - doors[t.dock]) > 2; let at = 0;
          const ok = mission(k, () => {
            k.go([[px, 0.9], [px, py + k.hold]]).wait(0.5).grab(c).lift(0.06).go([[px, 0.9], [doors[t.dock], strip]], true);
            if (far) k.go([[doors[t.dock], hall], [s.x, hall]]);
            k.go([[s.x, strip + 2], [s.x, s.y - k.hold]].slice(far ? 1 : 0) as P2[]).lift(0).drop(c); at = k.end.t;
            if (far) k.go([[s.x, hall]], true).go([[doors[t.dock], hall], [doors[t.dock], strip]]);
            else k.go([[s.x, strip + 2], [doors[t.dock], strip]], true).face(SOUTH);
          }, Math.min(t.leaves - 2.5, DURATION));
          if (!ok) break;
          staged.push({ ...s, c, t: at }); next[t.dock]++; i++;
        }
      }
      if (tele) wrapping();
      // un chariot pour les racks, l'autre pour le stockage de masse : il prend le passage du collecteur
      for (const [x, docks, kind] of [[34, [0, 1, 2, 3, -1], "box"], [72, [6, 5, 4], "can"]] as [number, number[], Pallet["kind"]][]) {
        const k = reachTruck(x); let turn = 0, missed = 0;
        for (const s of slotsFor(kind)) {
          // la palette la plus proche de l'allée, en alternant les quais
          const pickFrom = (d: number) => staged.filter((q) => q.dock === d && !q.raw && !q.gone && q.t < k.end.t).sort((a, b) => a.row - b.row || a.x - b.x)[0];
          const q = docks.map((_, i) => pickFrom(docks[(turn + i) % docks.length])).find(Boolean); if (!q) break;
          turn++;
          if (!mission(k, () => { floor(k, q.x, q.y); k.wait(0.3).grab(q.c); leave(k); shelf(k, s, true, () => k.drop(q.c, { z: s.z })); })) { if (++missed > docks.length) break; continue; }
          q.gone = true;
        }
      }
    } else {
      // les mêmes quais en expédition : on montre les trois plus proches de la zone d'expédition
      const docks = [4, 5, 6], made = [28, 13, 0], kindOf = (d: number): Pallet["kind"] => (d === 5 ? "can" : "box");
      const list = [truck(4, null, 78, "none"), truck(5, null, null, "none"), truck(6, 16, null, "none"), truck(4, 128, null, "none")];
      const deep = 10; // rangée la plus au fond : 11 rangées de 3, soit 33 places
      docks.forEach((_, i) => { for (let n = 0; n < made[i]; n++) add(cargo(kindOf(docks[i]), { on: list[i].track, ...inside(deep - Math.floor(n / 3), n % 3) }, full, (n * 3) % 10 / 10)); });
      // au début, la voie des canettes n'est qu'à moitié pleine : le reste arrive de la zone d'expédition pendant la scène
      type Wait = { c: Cargo; x: number; y: number; t: number; gone?: boolean };
      const south = [...rowsY].reverse(), ready = docks.map((d, i): Wait[] => south.slice(0, 4).flatMap((y) => (i === 1 ? [-0.62] : [-0.62, 0.62]).map((o) => ({ x: doors[d] + o, y, t: -1, c: add(cargo(kindOf(d), { x: doors[d] + o, y })) }))));
      // les chariots sortent du stock les palettes rangées le matin. Le passage est fermé : celles des racks vont droit dans les voies,
      // celles du stockage de masse attendent en zone d'expédition
      const relay: Wait[] = [], drops = (x: number[]) => x.flatMap((c) => [c - 0.62, c + 0.62]).map((c): P2 => [c, rowsY[0]]);
      for (const [x, kind, to] of [[34, "box", drops([doors[4], doors[6]])], [72, "can", drops([10.2, 12.6, 15].map((q) => ship.x0 + q))]] as [number, Pallet["kind"], P2[]][]) {
        const k = reachTruck(x), from = slotsFor(kind).slice(0, 6);
        const boxes = from.map((s) => add(cargo(kind, { x: s.x, y: s.y, z: s.z, h: s.x > aisleOf(s) ? 0 : Math.PI })));
        // une pile se vide par le haut
        const order = from.map((s, i) => ({ s, c: boxes[i] })).sort((a, b) => (kind === "can" ? a.s.y - b.s.y || b.s.z - a.s.z : 0));
        order.forEach(({ s, c }, i) => {
          // entre deux sorties, le chariot recharge un couloir à gravité par l'arrière : le tapis est de l'autre côté
          if (kind === "box" && i === 1 && feed && refill) mission(k, () => { shelf(k, refill.from, false, () => k.grab(feed)); shelf(k, refill.to, true, () => k.drop(feed, { z: 0 })); });
          const p = to[i]; let t = 0;
          if (p && mission(k, () => { shelf(k, s, false, () => k.grab(c)); floor(k, p[0], p[1]); k.lift(0).drop(c); t = k.end.t; leave(k); enter(k, aisleOf(s), home); }) && kind === "can") relay.push({ c, x: p[0], y: p[1], t });
        });
      }
      // un seul transpalette électrique charge les camions à tour de rôle
      const near = 1.5, middle = pause;
      const e = new Track("ejack", 0, doors[4], near, NORTH); movers.push(e);
      const count = [...made];
      // la palette la plus proche des quais, dans l'une ou l'autre file d'une voie
      const pick = (i: number) => ready[i].filter((q) => !q.gone && q.t < e.end.t && !ready[i].some((o) => !o.gone && o.x === q.x && o.y < q.y)).sort((a, b) => a.y - b.y || a.x - b.x)[0];
      for (let n = 0; n < 12; n++) {
        const open = docks.map((_, i) => i).filter((i) => e.end.t > list[i].docked + 1 && e.end.t + 20 < list[i].leaves && pick(i) && count[i] < 33);
        const i = open.sort((a, b) => list[a].leaves - list[b].leaves || count[b] - count[a])[0]; if (i == null) break;
        const q = pick(i), { c, x: px, y: py } = q, d = docks[i], [tx, ty] = real(d, deep - Math.floor(count[i] / 3), count[i] % 3);
        if (!mission(e, () => {
          if (Math.abs(e.end.x - doors[d]) > 1) e.go([[doors[d], near]]);
          e.face(NORTH).go([[px, near + 1.6], [px, py - e.hold]]).wait(0.3).grab(c).lift(0.06).go([[px, near + 1.6], [doors[d], near]], true);
          e.go([[tx, 0.9], [tx, ty + e.hold]]).lift(0).drop(c).go([[tx, 0.9], [doors[d], near]], true);
        }, Math.min(list[i].leaves - 2.5, DURATION - 1))) break;
        // la palette posée part avec le camion
        const lay = inside(deep - Math.floor(count[i] / 3), count[i] % 3); c.moves.push({ t: e.end.t - 0.05, on: list[i].track, ...lay });
        q.gone = true; count[i]++;
      }
      // les commandes arrivent par le tapis dans la zone de palettisation. Les palettes montées et la pile de vides sont à l'est du tapis, comme sur le plan
      const end = collector.end_station, b: Builder = { x: end.x + 1.6, y: end.y - 0.6, every: 54, ahead: 40, side: 0.55 }, s = station(b, [end.x + 3.5, end.y - 0.6], size.mixed); builders.push(b);
      const w = new Track("jack", 0, table[0], middle, NORTH); movers.push(w);
      const park = [6.6, 8].map((q) => ship.x0 + q).flatMap((x) => [rowsY[0], rowsY[1], rowsY[2]].map((y): P2 => [x, y]));
      // deux personnes contrôlent et étiquettent les palettes prêtes à partir, hors du passage des engins
      people.push({ x: ship.x0 + 5.3, y: rowsY[1], h: 0 }, { x: doors[6] + 1.55, y: rowsY[2], h: Math.PI });
      // un superviseur suit les préparateurs : le briefing au poste fixe est sa première tâche dans le classeur. Il est au nord du poste, hors du passage des engins
      people.push({ x: end.x + 1.5, y: end.y + 2.4, h: -1.8, boss: true });
      let on = add({ ...cargo("box", { x: table[0], y: table[1], z: 0.08, spin: true }, size.mixed), film: 0 }), since = 0;
      for (let n = 0; n < park.length && s.get(n); n++) {
        const p = park[n], prev = on, turned = since + 7, c = s.get(n)!, [x, y] = s.spot(n); let t = 0;
        if (!mission(w, () => { w.until(turned).go([[table[0], middle], [table[0], table[1] - w.hold]]).grab(prev).go([[table[0], middle]], true); w.go([[p[0], middle], [p[0], p[1] - w.hold]]).drop(prev, { z: 0 }).go([[p[0], middle]], true); })) break;
        if (!mission(w, () => { w.until(s.ready(n) + 0.5).go([[x, middle], [x, y - w.hold]]).grab(c).go([[x, middle]], true).go([[table[0], middle], [table[0], table[1] - w.hold]]).drop(c, { z: 0.08, spin: true }); t = w.end.t; w.go([[table[0], middle]], true); })) break;
        on = c; since = t;
        if (!s.refill(w, n + 2, -1, middle)) break;
      }
      // les canettes vont aux quais au transpalette, par la bande avant : elles contournent le poste des commandes et la filmeuse
      const bend: P2[] = [[table[0] + 5.4, hall], [table[0] + 3.4, low], [end.x + 0.4, low], [end.x - 1.6, hall]], back = ship.x0 + 17, h = new Track("jack", 0, back, hall, Math.PI); movers.push(h);
      relay.sort((a, c) => a.t - c.t).forEach((q, i) => {
        const x = doors[docks[1]] + 0.62, y = rowsY[i];
        if (y != null) mission(h, () => {
          h.until(q.t + 4).go([[q.x, hall], [q.x, q.y - h.hold]]).wait(0.3).grab(q.c).lift(0.06).go([[q.x, hall]], true).go([...bend, [x, hall], [x, y - h.hold]]).lift(0).drop(q.c);
          const t = h.end.t; h.go([[x, hall]], true).go([...[...bend].reverse(), [back, hall]]); h.ops.push(() => ready[1].push({ c: q.c, x, y, t }));
        });
      });
      // hors des deux allées à tapis, le picking se fait au chariot : un préparateur monte sa palette en passant d'une travée à l'autre
      const bay = l.racks.bay_width;
      trolleyAisles(l).forEach((a, i) => {
        const k = new Track("jack", 0, mid(a), l.racks.row_y0 + bay * (1.5 + 2 * i), NORTH); movers.push(k);
        const c = add({ ...cargo("box", { on: k }, 4 + i * 6), film: Infinity }), top = l.racks.row_y1 - bay * 1.5;
        for (let n = 1, up = 1, held = c.fill[0].load; k.end.t < DURATION; n++) {
          k.push(0.7, { step: n % 2 ? 1 : -1 }).wait(1.6); held = Math.min(size.mixed, held + 2); c.fill.push({ t: k.end.t, load: held }); k.push(0.7, { step: 0 });
          if ((up > 0 && k.end.y + bay > top) || (up < 0 && k.end.y - bay < home + 3)) { up = -up; k.face(up * NORTH); }
          k.go([[k.end.x, k.end.y + up * bay]]);
        }
      });
    }
    return { id, trucks, movers, cargo: all, people, table, builders, changer };
  }
  return { morning: act("morning"), afternoon: act("afternoon") };
}
export const ease = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v * v * (3 - 2 * v); };
const l_pallets = (l: Layout) => l.operations.pallets_per_inbound_truck;

/** Où est une palette à l'instant t, et avec combien de boîtes. */
export function cargoAt(c: Cargo, t: number) {
  if (t < c.from) return null;
  let m = c.moves[0], was = m; for (const n of c.moves) if (n.t <= t) { was = m; m = n; }
  let load = c.fill[0].load; for (const n of c.fill) if (n.t <= t) load = n.load;
  if (!m.on) return { x: m.x, y: m.y, z: m.slow ? was.z + (m.z - was.z) * ease(t - m.t) : m.z, h: m.spin ? m.h + Math.min(t - Math.max(m.t, 0), WRAP) * 3 : m.h, load };
  if (t < m.on.from || t > m.on.gone) return null;
  const p = m.on.at(t);
  if (m.on.kind === "truck") { const c2 = Math.cos(p.h2), s = Math.sin(p.h2); return { x: p.x + m.x * c2 - m.y * s, y: p.y + m.x * s + m.y * c2, z: m.z, h: p.h2 + m.h, load }; }
  const d = m.on.hold + p.reach;
  return { x: p.x + Math.cos(p.h) * d, y: p.y + Math.sin(p.h) * d, z: p.lift, h: p.h, load };
}
