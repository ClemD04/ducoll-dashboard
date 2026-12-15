import type { Layout } from "../data";
import cfg from "../../config/structure.json";

/** Tout est calculé ici en mètres, dans le repère du JSON : x le long des quais, y vers le fond, z vers le haut. */
export type Box = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
export type V3 = [x: number, y: number, z: number];
export interface Bar { a: V3; b: V3; s: number }
/** `face` : la palette de canettes la plus proche de l'allée dans son couloir, et le côté par où l'on y accède. */
/** `open` : une palette entamée de picking, avec deux références côte à côte. Chaque nombre dit quelle part de la demi-palette reste. */
export interface Pallet { x: number; y: number; z: number; load: number; open?: [number, number]; kind: "box" | "can"; tone: number; face?: 1 | -1 }
export interface Opening { c: number; w: number; h: number }
export interface PalletSize { w: number; l: number; h: number }
/** Ce que le classeur dit des palettes : boîtes par palette complète et par palette mixte, et stock de palettes vides dans la cour. */
export interface Goods extends PalletSize { boxes: number; mixed: number; yard: { eur: number; wide: number; stack: number } }

export const DECK = 0.144;
/** La boîte de la scène, en mètres. Le classeur n'en donne pas la taille : celle-ci fait tenir 70 boîtes sur une palette de 1,60 m. */
export const BOX = { l: 0.4, w: 0.3, h: 0.16 };
/** Largeur d'une palette 100×120. */
export const WIDE = 1;
/** Retrait des pieds de la mezzanine côté quais, pour laisser passer les transpalettes. Le plan ne donne pas de pieds. */
export const LEG_INSET = 1.6;
export const WALL = 0.12;

/** Nombre stable entre 0 et 1 : le même stock s'affiche à chaque ouverture. */
const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const hit = (a: Box, b: Box) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2] && a[4] < b[5] && a[5] > b[4];
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** Poteaux et portiques. Les lignes intérieures suivent les racks : si le JSON bouge, elles bougent avec lui. */
export function frame(l: Layout) {
  const { width_x: W, depth_y: D, clear_height_m: H } = l.building;
  const els = [...l.racks.rows, ...l.mass_storage.lane_blocks.map((b, i) => ({ id: `M${i + 1}`, x0: b.x0, x1: b.x1 }))];
  const lines = cfg.column_lines_after.flatMap((id) => {
    const i = els.findIndex((e) => e.id === id);
    return i < 0 || !els[i + 1] ? [] : [{ x: (els[i].x1 + els[i + 1].x0) / 2, from: cfg.storage_only.includes(id) ? l.racks.row_y0 : 0 }];
  });
  const inner = lines.map((q) => q.x);
  const xs = [0, ...inner, W];
  // un portique tombe sur la limite entre la bande avant et l'allée, pour ne pas gêner la circulation
  const front = l.zones.find((z) => z.id === "cross_aisle")?.y0 ?? 0;
  const n = (d: number) => Math.max(1, Math.round(d / cfg.frame_spacing_m));
  const ys = front ? [...steps(0, front, n(front)), ...steps(front, D, n(D - front)).slice(1)] : steps(0, D, n(D));
  const c = cfg.column_width_m / 2;
  const column = (x: number, y: number): Box => [x - c, x + c, y - c, y + c, 0, H];
  // une ligne arrêtée aux racks est reprise par une poutre, de son premier poteau à la façade
  const girders = lines.filter((q) => q.from).map((q) => ({ x: q.x, y: ys.find((y) => y >= q.from) ?? D }));
  return { xs, ys, inner, girders, columns: lines.flatMap(({ x, from }) => ys.filter((y) => y >= from).map((y) => column(x, y))), edge: [0, W].flatMap((x) => ys.map((y) => column(x, y))) };
}

/** Une ferme par portée et par portique : deux membrures et des diagonales en W. */
export function trusses(l: Layout, f = frame(l)): { chords: Box[]; webs: Bar[]; purlins: Box[]; braces: Bar[] } {
  const H = l.building.clear_height_m, T = H + cfg.truss_depth_m, chords: Box[] = [], webs: Bar[] = [], purlins: Box[] = [], braces: Bar[] = [];
  const last = f.ys.length - 1;
  for (const y of f.ys) {
    chords.push([0, l.building.width_x, y - 0.08, y + 0.08, H, H + 0.16], [0, l.building.width_x, y - 0.08, y + 0.08, T - 0.16, T]);
    f.xs.slice(1).forEach((x1, i) => {
      const p = steps(f.xs[i], x1, 2 * Math.round((x1 - f.xs[i]) / 3));
      p.slice(1).forEach((x, k) => webs.push({ a: [p[k], y, k % 2 ? H + 0.08 : T - 0.08], b: [x, y, k % 2 ? T - 0.08 : H + 0.08], s: 0.09 }));
    });
  }
  for (const { x, y } of f.girders) chords.push([x - 0.12, x + 0.12, 0, y, H, H + 0.3], [x - 0.12, x + 0.12, 0, y, T - 0.16, T]);
  f.xs.slice(1).forEach((x1, i) => steps(f.xs[i], x1, Math.round((x1 - f.xs[i]) / 3)).forEach((x) => purlins.push([x - 0.06, x + 0.06, 0, l.building.depth_y, T, T + 0.18])));
  // contreventements en croix, comme sur le modèle : dans les deux pignons, sur une travée vers le milieu
  const k = Math.min(Math.floor(last / 2) + 1, last - 1);
  for (const x of [0, l.building.width_x]) {
    braces.push({ a: [x, f.ys[k], 0.1], b: [x, f.ys[k + 1], H], s: 0.09 }, { a: [x, f.ys[k + 1], 0.1], b: [x, f.ys[k], H], s: 0.09 });
  }
  return { chords, webs, purlins, braces };
}

type Row = Layout["racks"]["rows"][number];
/** Nombre de palettes dans la profondeur : deux pour les racks à gravité. */
const depth = (row: Row) => (row.kind === "gravity" ? 2 : 1);
/** Travées le long de l'allée. Le plan compte deux travées pour une rangée à gravité, une par palette de profondeur. */
const along = (row: Row) => row.bays / depth(row);
/** Le bord de la rangée qui touche une allée de tapis : le côté où l'on prélève. */
const front = (l: Layout, row: Row) => (l.belt_aisles.some((a) => Math.abs(a.x0 - row.x1) < 0.1) ? row.x1 : row.x0);

/**
 * La section à gravité au pied du tapis : ses travées par rangée, et ses couloirs par travée.
 * Le plan répartit les références sur toute la section (`lane_section_m`), des deux côtés de l'allée :
 * 23 références sur 2 rangées de 6 travées donnent 2 couloirs par travée.
 */
export function gravitySection(l: Layout) {
  const r = l.racks, rows = r.rows.filter((q) => q.kind === "gravity").length || 1;
  const bays = Math.max(1, Math.round(r.gravity_lanes.lane_section_m / r.bay_width));
  return { bays, lanes: Math.min(r.pallets_per_bay_per_level, Math.ceil(r.gravity_lanes.references / rows / bays)) };
}

/** Le centre d'une place au sol, dans sa travée : `n` places par travée, régulièrement espacées. */
const slotY = (l: Layout, y0: number, bay: number, i: number, n: number) =>
  y0 + (bay + 0.5) * l.racks.bay_width + (i - (n - 1) / 2) * (n === l.racks.pallets_per_bay_per_level ? 0.9 : l.racks.bay_width / n);

/** Les couloirs à gravité des références de classe A, remplis depuis l'avant : même nombre par rangée, à un près. Deux palettes de profondeur par couloir. */
export function gravityLanes(l: Layout) {
  const r = l.racks, rows = r.rows.filter((q) => q.kind === "gravity"), n = r.gravity_lanes.references, per = gravitySection(l).lanes;
  return rows.flatMap((row, i) => Array.from({ length: Math.floor(n / rows.length) + (i < n % rows.length ? 1 : 0) }, (_, k) => {
    const bay = Math.floor(k / per), face = front(l, row);
    return { row: row.id, k, face, rear: face === row.x1 ? row.x0 : row.x1, y: slotY(l, row.y0, bay, k % per, per) };
  }));
}

export function rackSteel(l: Layout) {
  const r = l.racks, posts: Box[] = [], beams: { box: Box; picking: boolean }[] = [], braces: Bar[] = [];
  const top = r.beam_heights[r.beam_heights.length - 1] + 1, p = 0.05;
  for (const row of r.rows) {
    const picking = row.kind === "gravity" || row.ground_level.startsWith("picking"), n = depth(row), wide = (row.x1 - row.x0) / n;
    for (let d = 0; d < n; d++) {
      const x0 = row.x0 + d * wide, x1 = x0 + wide;
      for (const y of steps(row.y0, row.y1, along(row))) {
        posts.push([x0, x0 + 2 * p, y - p, y + p, 0, top], [x1 - 2 * p, x1, y - p, y + p, 0, top]);
        steps(0.2, top - 0.2, 5).forEach((z, i, a) => { if (i) braces.push({ a: [i % 2 ? x0 + p : x1 - p, y, a[i - 1]], b: [i % 2 ? x1 - p : x0 + p, y, z], s: 0.035 }); });
      }
      for (const z of r.beam_heights) if (z > 0) for (const x of [x0, x1 - 0.05]) beams.push({ box: [x, x + 0.05, row.y0, row.y1, z - 0.1, z], picking });
    }
  }
  return { posts, beams, braces };
}

/** Les deux allées où travaille le chariot des racks : celle qui recharge les couloirs à gravité par l'arrière, libre à l'avant, et la plus proche à l'ouest où personne ne prépare de commandes. */
export function workAisles(l: Layout) {
  const { aisles, rows } = l.racks, i = aisles.findIndex((a) => rows.some((r) => r.kind === "gravity" && Math.abs(r.x0 - a.x1) < 0.1));
  const picked = trolleyAisles(l);
  return [aisles[i], aisles.slice(0, i).reverse().find((a) => !picked.includes(a) && Math.abs(a.x1 - aisles[i].x0) > 3)].filter((a) => a != null);
}

/** Les allées entre deux rangées de picking qui n'ont pas de tapis : on y prépare les commandes au chariot. */
export function trolleyAisles(l: Layout) {
  const ground = l.racks.rows.filter((r) => r.ground_level.startsWith("picking"));
  return l.racks.aisles.filter((a) => ground.some((r) => Math.abs(r.x1 - a.x0) < 0.1) && ground.some((r) => Math.abs(r.x0 - a.x1) < 0.1) && !l.conveyors.belt_modules.items.some((b) => b.x_center > a.x0 && b.x_center < a.x1));
}

/** Le stock au pic. Une place qui touche un poteau est perdue : elle reste vide et elle est comptée. */
export function stock(l: Layout, size: PalletSize, f = frame(l)) {
  const r = l.racks, m = l.mass_storage, lost = { racks: 0, picking: 0, mass: 0 };
  const blocked = (b: Box) => f.columns.some((c) => hit(b, c));
  type Slot = Pallet & { rank: number };
  const high: Slot[] = [], pick: Slot[] = [], perBay = r.pallets_per_bay_per_level, tierA = gravityLanes(l), section = gravitySection(l);
  let id = 0;
  // au sol de la section à gravité, les places suivent les couloirs ; ailleurs, `perBay` palettes par travée
  const slots = (row: Row, bay: number, z: number) => (row.kind === "gravity" && z === 0 && bay < section.bays ? section.lanes : perBay);
  for (const row of r.rows) for (let d = 0; d < depth(row); d++) for (let bay = 0; bay < along(row); bay++) for (const z of r.beam_heights) for (let i = 0, n = slots(row, bay, z); i < n; i++) {
    const wide = (row.x1 - row.x0) / depth(row), x = row.x0 + (d + 0.5) * wide, y = slotY(l, row.y0, bay, i, n);
    const ground = z === 0 && (row.kind === "gravity" || row.ground_level.startsWith("picking")), k = ++id;
    if (blocked([x - size.l / 2, x + size.l / 2, y - size.w / 2, y + size.w / 2, z, z + size.h])) { lost[ground ? "picking" : "racks"]++; continue; }
    const full = size.h - DECK, part = (n: number) => 0.15 + 0.75 * rnd(k + n), s = { x, y, z, kind: "box" as const, tone: rnd(k + 0.5), rank: rnd(k) };
    if (!ground) { high.push({ ...s, load: full }); continue; }
    // un couloir à gravité ne tient qu'une référence : une palette entamée devant, une pleine derrière
    const lane = row.kind === "gravity" && n === section.lanes && tierA.find((q) => q.row === row.id && q.k === bay * n + i), facing = Math.abs(x - (lane ? lane.face : 0)) < wide, left = part(0.2);
    if (lane) pick.push({ ...s, load: full, rank: -1, ...(facing ? { open: [left, left] as [number, number] } : {}) });
    else pick.push({ ...s, load: full, rank: row.kind === "gravity" ? 1 + s.rank : s.rank, open: [left, part(0.7)] });
  }
  const lanes = m.lane_blocks.flatMap((b, bi) => Array.from({ length: b.lanes }, (_, i) => ({ b, y: b.y0 + ((i + 0.5) * (b.y1 - b.y0)) / b.lanes, rank: rnd(bi * 100 + i + 0.3) })));
  const cans: Pallet[] = [];
  // deux couloirs gardent leur première pile vide : c'est là que le chariot de la scène animée range ses palettes
  const free: Pallet[] = [], view = m.access_aisles[0];
  const kept = lanes.filter(({ b, y }) => b.access_from === "east" && Math.abs(b.x1 - view.x0) < 0.1 && y > b.y0 + 3 && !f.ys.some((c) => Math.abs(c - y) < 1)).filter((_, i) => i === 0 || i === 4);
  for (const k of kept) k.rank = -1;
  for (const lane of [...lanes].sort((a, c) => a.rank - c.rank)) {
    const { b, y, rank } = lane, deep = (b.x1 - b.x0) / m.lane_depth_pallets, front = kept.includes(lane) ? m.lane_depth_pallets - 1 : -1;
    const last: Pallet[] = [];
    // on remplit un couloir depuis le fond, côté opposé à l'accès
    for (let d = 0; d < m.lane_depth_pallets; d++) {
      const x = b.access_from === "east" ? b.x0 + (d + 0.5) * deep : b.x1 - (d + 0.5) * deep;
      const stop = blocked([x - size.l / 2, x + size.l / 2, y - size.w / 2, y + size.w / 2, 0, 1]);
      for (let h = 0; h < m.stack_height; h++) {
        if (stop) lost.mass++;
        else if (d === front) free.push({ x, y, z: h * size.h, load: size.h - DECK, kind: "can", tone: 0.5 });
        else if (cans.length < l.needs_at_peak.cans_mass) cans.push((last[h] = { x, y, z: h * size.h, load: size.h - DECK, kind: "can", tone: rank }));
      }
    }
    for (const p of last) if (p) p.face = b.access_from === "east" ? 1 : -1;
  }
  // les places de picking d'abord. Au sol, celles qui restent servent au stockage, comme dans le calcul du classeur
  const need = l.needs_at_peak, order = (a: Slot[]) => a.sort((p, q) => p.rank - q.rank);
  order(pick); const spare: Slot[] = pick.slice(need.picking_slots).map((s) => ({ ...s, open: undefined })), picking = pick.slice(0, need.picking_slots);
  // une palette attend en hauteur, au-dessus du couloir à gravité qu'elle va recharger
  const work = workAisles(l).map((a) => (a.x0 + a.x1) / 2), near = (s: Pallet, i: number) => Math.abs(s.x - work[i]) < 2.3 && s.y < r.row_y0 + 22;
  const to = picking.find((s) => s.rank === -1 && !s.open && near(s, 0) && s.y > r.row_y0 + 6), from = to && high.filter((s) => s.x === to.x && s.z === r.beam_heights[1]).sort((a, b) => Math.abs(a.y - to.y) - Math.abs(b.y - to.y))[0];
  // les places libres au pic sont celles où le chariot de la scène range ses palettes
  const all = [...high, ...spare], empty = Math.max(0, all.length - need.rack_storage);
  const open = order(high.filter((s) => s !== from && s.z > 0 && (near(s, 0) || near(s, 1)))), half = Math.ceil(empty / 2);
  const free0 = [...open.filter((s) => near(s, 0)).slice(0, half), ...open.filter((s) => near(s, 1)).slice(0, empty - half)], skip = new Set<Slot | undefined>([...free0, from, to]);
  return {
    free: { racks: free0 as Pallet[], cans: free }, refill: from && to ? { from, to } as { from: Pallet; to: Pallet } : null,
    pallets: [...all.filter((s) => !skip.has(s)), ...picking.filter((s) => !skip.has(s)), ...cans] as Pallet[],
    lost, left: { racks: all.length, picking: picking.length, mass: m.capacity_positions - lost.mass },
  };
}

export interface Slab { u0: number; u1: number; v0: number; v1: number; z0: number; z1: number; film: boolean }
/**
 * Range `n` boîtes sur une surface de `cols` × `rows` boîtes : les couches pleines, puis la couche entamée.
 * u suit le grand côté de la palette (30 cm par boîte), v le petit (40 cm). `cut` : nombre de couches déjà filmées, qui forment un bloc à part.
 */
export function pile(n: number, cols = 4, rows = 2, cut = 0): Slab[] {
  const per = cols * rows, layers = Math.floor(n / per), rest = n - layers * per, U = (cols * BOX.w) / 2, V = (rows * BOX.l) / 2, out: Slab[] = [];
  const add = (c0: number, c1: number, r0: number, r1: number, k0: number, k1: number) => { if (c1 > c0 && k1 > k0) out.push({ u0: c0 * BOX.w - U, u1: c1 * BOX.w - U, v0: r0 * BOX.l - V, v1: r1 * BOX.l - V, z0: k0 * BOX.h, z1: k1 * BOX.h, film: k1 <= cut }); };
  add(0, cols, 0, rows, 0, Math.min(cut, layers)); add(0, cols, 0, rows, Math.min(cut, layers), layers);
  const whole = Math.floor(rest / rows);
  add(0, whole, 0, rows, layers, layers + 1); if (rest % rows) add(whole, whole + 1, 0, rest % rows, layers, layers + 1);
  return out;
}

/**
 * Les piles de la cour : trois rangs de chaque côté d'un passage qui mène à la porte ouest.
 * Toutes les piles du classeur n'y tiennent pas : on garde la proportion entre palettes EUR et 100×120.
 */
export function yardStacks(l: Layout, g: Goods) {
  const Y = l.outside.pallet_yard, edge = 0.25, gap = 0.05, long = Y.x1 - Y.x0 - 2 * edge + gap, deep = g.l + gap, mid = (Y.y0 + Y.y1) / 2;
  const need = { eur: Math.ceil(g.yard.eur / g.yard.stack), wide: Math.ceil(g.yard.wide / g.yard.stack) }, share = need.wide / (need.eur + need.wide);
  const fit = (b: number) => Math.floor((long - b * (WIDE + gap)) / (g.w + gap) + 1e-6), rows = Math.floor(((Y.y1 - Y.y0) / 2 - edge - 1.5 + gap) / deep);
  const stacks: { x: number; y: number; wide: boolean }[] = [], n = { eur: 0, wide: 0 };
  for (let r = 0; r < rows; r++) for (const side of [-1, 1]) {
    const miss = (b: number) => Math.abs((n.wide + b) / (n.wide + b + n.eur + fit(b)) - share);
    let b = 0; for (let k = 1; fit(k) > 0; k++) if (miss(k) < miss(b)) b = k;
    const y = side < 0 ? Y.y0 + edge + r * deep + g.l / 2 : Y.y1 - edge - r * deep - g.l / 2, a = fit(b);
    for (let i = 0; i < b; i++) stacks.push({ x: Y.x0 + edge + i * (WIDE + gap) + WIDE / 2, y, wide: true });
    for (let i = 0; i < a; i++) stacks.push({ x: Y.x1 - edge - i * (g.w + gap) - g.w / 2, y, wide: false });
    n.wide += b; n.eur += a;
  }
  return { stacks, shown: n, need, passage: 2 * ((Y.y1 - Y.y0) / 2 - edge - rows * deep + gap), middle: mid };
}

/** Un mur percé de portes, coupé en rectangles pleins. `s` court le long du mur, `z` est la hauteur. */
function panels(length: number, open: Opening[], z0: number, z1: number) {
  const out: { s0: number; s1: number; z0: number; z1: number }[] = [];
  let at = 0;
  for (const o of [...open].sort((a, b) => a.c - b.c)) {
    const a = Math.max(0, o.c - o.w / 2), b = Math.min(length, o.c + o.w / 2);
    if (a > at) out.push({ s0: at, s1: a, z0, z1 });
    if (o.h < z1) out.push({ s0: Math.max(a, at), s1: b, z0: Math.max(z0, o.h), z1 });
    at = Math.max(at, b);
  }
  if (at < length) out.push({ s0: at, s1: length, z0, z1 });
  return out;
}

export type Side = "south" | "north" | "west" | "east";
export function walls(l: Layout) {
  const { width_x: W, depth_y: D, clear_height_m: H } = l.building, T = H + cfg.truss_depth_m + 0.4, low = cfg.low_wall_m;
  const exit = { w: 1.2, h: 2.2 }, yard = l.outside.pallet_yard, e = l.fire_exits;
  const yardDoor: Opening = { c: (yard.y0 + yard.y1) / 2, w: 3, h: 3.5 };
  const open: Record<Side, Opening[]> = {
    south: [...l.dock_doors.map((d) => ({ c: d.x_center, w: d.width, h: d.height })), ...e.filter((p) => p.y === 0).map((p) => ({ c: p.x, ...exit }))],
    north: e.filter((p) => p.y === D).map((p) => ({ c: p.x, ...exit })),
    west: [yardDoor, ...e.filter((p) => p.x === 0 && p.y > 0 && p.y < D).map((p) => ({ c: p.y, ...exit }))],
    east: e.filter((p) => p.x === W && p.y > 0 && p.y < D).map((p) => ({ c: p.y, ...exit })),
  };
  const at = (side: Side, s0: number, s1: number, z0: number, z1: number, t = WALL, off = 0.15): Box =>
    side === "south" ? [s0, s1, -off - t, -off, z0, z1] : side === "north" ? [s0, s1, D + off, D + off + t, z0, z1]
      : side === "west" ? [-off - t, -off, s0, s1, z0, z1] : [W + off, W + off + t, s0, s1, z0, z1];
  const sides = (Object.keys(open) as Side[]).map((side) => {
    const len = side === "south" || side === "north" ? W : D;
    return {
      side,
      clad: panels(len, open[side], low, T).map((p) => at(side, p.s0, p.s1, p.z0, p.z1)),
      base: panels(len, open[side], 0, low).map((p) => at(side, p.s0, p.s1, p.z0, p.z1, 0.2)),
      exits: open[side].filter((o) => o.h === exit.h).map((o) => at(side, o.c - o.w / 2, o.c + o.w / 2, 0, o.h, 0.06, 0.18)),
    };
  });
  return { sides, top: T };
}

/** Ce que les poteaux proposés changent, pour l'afficher à côté de la scène. */
export function structureFacts(l: Layout, size: PalletSize) {
  const f = frame(l), s = stock(l, size, f), gaps = (a: number[]) => a.slice(1).map((v, i) => v - a[i]);
  return { lines: f.inner, spans: gaps(f.xs), spacing: gaps(f.ys), count: f.columns.length, lost: s.lost, left: s.left };
}
export const YARD = cfg.yard_level_m, TRUSS = cfg.truss_depth_m;
/** Les routes devant la cour : notre proposition, le JSON ne donne pas d'accès. Distances à la limite sud de la cour, en mètres. */
export const ROAD = { access: -3, accessWidth: 5.6, public: -11.8, lane: 3.6, width: 8.2 };
