import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Layout } from "../data";
import raw from "../../config/surroundings.json";
import { body, liveries, own as plainPart, shell, VANS } from "./livery";
import { ROAD, YARD } from "./model";
import type { Models } from "./models";
import { box, join, tint, type Part } from "./parts";
import { SHADOW, sky } from "./sky";

/**
 * Le décor : une zone d'activités de l'Essonne autour de l'entrepôt.
 * Les bâtiments, les routes, les bois et les bassins suivent le plan réel du parc du Bois Chaland, à Lisses (OpenStreetMap).
 * Les hauteurs, les couleurs et le mobilier sont dessinés ici : la carte ne les donne pas.
 */
type P2 = [number, number];
interface Town { plot: number[]; buildings: P2[][]; roads: { w: number; k: string; p: P2[] }[]; woods: P2[][]; water: P2[][]; parking: P2[][]; rows: P2[]; forest: P2[]; motorway: { dir: number; p: P2[] }[]; pylons: P2[][] }
const town = raw as unknown as Town;
const FAR = 1300, [PX0, PX1, , PY1] = town.plot;

/** Nombre stable entre 0 et 1 : le même décor s'affiche à chaque visite. */
const rnd = (n: number) => { const v = Math.sin(n * 91.7 + 47.3) * 24634.6345; return v - Math.floor(v); };
const pick = <X,>(list: X[], n: number) => list[Math.floor(rnd(n) * list.length)];
const area = (p: P2[]) => p.reduce((s, [x, y], i) => { const [a, b] = p[(i + p.length - 1) % p.length]; return s + a * y - x * b; }, 0) / 2;
const mean = (p: P2[]): P2 => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
const within = (x: number, y: number, p: P2[]) => p.reduce((c, [ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length]; return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c; }, false);
/** Enveloppe convexe, dans le sens direct. */
function hull(points: P2[]): P2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P2[]) => { const h: P2[] = []; for (const q of list) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}

/** Niveau du sol : la route devant les quais est plus basse que la zone, avec un talus entre les deux. */
export const ground = (x: number, y: number, low: number) => {
  const high = -0.02; if (x > PX0 && x < PX1) return y < low ? YARD : high;
  const t = Math.min(1, Math.max(0, (y - low) / 20)); return YARD + (high - YARD) * t * t * (3 - 2 * t);
};

/** Assemble des faces, avec une couleur et une texture en mètres. */
class Faces {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private u: number[] = [];
  private k = new T.Color();
  tri(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: string, uv: number[] = [0, 0, 0, 0, 0, 0]) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); this.k.set(color);
    for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); this.c.push(this.k.r, this.k.g, this.k.b); }
    this.u.push(...uv);
  }
  /** Un mur entre deux points du plan. L'extérieur est à droite quand on va de a vers b. */
  wall(a: P2, b: P2, z0: number, z1: number, color: string, out = 0) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ox = ((b[1] - a[1]) / L) * out, oy = (-(b[0] - a[0]) / L) * out;
    const q = (p: P2, z: number) => new T.Vector3(p[0] + ox, z, -(p[1] + oy)), A = q(a, z0), B = q(b, z0), C = q(b, z1), D = q(a, z1);
    this.tri(A, B, C, color, [0, z0, L, z0, L, z1]); this.tri(A, C, D, color, [0, z0, L, z1, 0, z1]);
  }
  flat(p: P2[], z: number | ((x: number, y: number) => number), color: string) {
    const at = (q: P2) => new T.Vector3(q[0], typeof z === "number" ? z : z(...q), -q[1]);
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(p.map((q) => new T.Vector2(...q)), [])) {
      const t = [p[a], p[b], p[c]]; if (area(t) < 0) t.reverse(); this.tri(at(t[0]), at(t[1]), at(t[2]), color);
    }
  }
  /** Un ruban de largeur w le long d'une ligne, par exemple une route. */
  ribbon(p: P2[], w: number, z: (x: number, y: number) => number, color: string, shift = 0) {
    const side = p.map((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      const c: P2 = [q[0] + nx * shift, q[1] + ny * shift], h = z(...q);
      return [-1, 1].map((s) => new T.Vector3(c[0] + (s * nx * w) / 2, h, -(c[1] + (s * ny * w) / 2)));
    });
    for (let i = 1; i < side.length; i++) { const [r0, l0] = side[i - 1], [r1, l1] = side[i]; this.tri(r0, r1, l1, color); this.tri(r0, l1, l0, color); }
  }
  geometry() {
    const g = new T.BufferGeometry(), set = (n: string, a: number[], s: number) => g.setAttribute(n, new T.Float32BufferAttribute(a, s));
    set("position", this.p, 3); set("normal", this.n, 3); set("color", this.c, 3); set("uv", this.u, 2); return g;
  }
}
/** Ajoute des points sur une ligne, tous les `step` mètres au plus. */
const fine = (p: P2[], step: number): P2[] => p.flatMap((q, i): P2[] => {
  if (!i) return [q]; const a = p[i - 1], m = Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / step);
  return Array.from({ length: m }, (_, k): P2 => [a[0] + ((q[0] - a[0]) * (k + 1)) / m, a[1] + ((q[1] - a[1]) * (k + 1)) / m]);
});
const toward = (p: P2[], s: number): [P2, number] => {
  for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (s <= d || i === p.length - 1) { const t = s / d; return [[p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t], Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0])]; } s -= d; }
  return [p[0], 0];
};
const length = (p: P2[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

/** Nervures du bardage métallique : une texture grise, multipliée par la couleur du bâtiment. */
function ribs() {
  const e = document.createElement("canvas"); e.width = 64; e.height = 4; const c = e.getContext("2d")!;
  for (let i = 0; i < 4; i++) { const g = c.createLinearGradient(i * 16, 0, i * 16 + 16, 0); [[0, 205], [0.16, 255], [0.6, 250], [0.74, 190], [1, 205]].forEach(([t, v]) => g.addColorStop(t, `rgb(${v} ${v} ${v})`)); c.fillStyle = g; c.fillRect(i * 16, 0, 16, 4); }
  const t = new T.CanvasTexture(e); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(0.8, 1); return t;
}
const CLAD = ["#dfe2e4", "#c6cacd", "#d5d1c6", "#eceded", "#8d949b", "#3d444c", "#b9bec2", "#e4e1d8"], BAND = ["#27598f", "#a3282c", "#2d7a54", "#3d444c", "#d08a22", "#1f7f96"];
const ROOF = ["#8b8d8e", "#9b9c9a", "#77797b", "#a7a8a5"], GLASS = "#22323f", DOCK = "#e9ebec", SEAL = "#17191c";

/** Un arbre : un tronc et quelques boules de feuillage déformées, plus sombres en bas. */
function tree(blobs: [number, number, number, number, number][], detail: number, trunk: number) {
  const parts = blobs.map(([x, y, z, r, tall], k) => {
    const g = new T.IcosahedronGeometry(1, detail), p = g.getAttribute("position"), c = new Float32Array(p.count * 3), q = new T.Vector3(), col = new T.Color();
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i); const w = 0.86 + 0.26 * rnd(Math.round(q.x * 40) * 3.1 + Math.round(q.y * 40) * 7.7 + Math.round(q.z * 40) * 1.3 + k * 11);
      const up = (q.y + 1) / 2; p.setXYZ(i, x + q.x * r * w, z + q.y * r * tall * w, y + q.z * r * w); col.setRGB(0.5 + 0.5 * up, 0.5 + 0.5 * up, 0.5 + 0.45 * up); c.set([col.r, col.g, col.b], i * 3);
    }
    g.setAttribute("color", new T.BufferAttribute(c, 3)); g.computeVertexNormals(); return g as T.BufferGeometry;
  });
  if (trunk) parts.push(tint(new T.CylinderGeometry(0.1, 0.16, trunk, 5, 1, true).translate(0, trunk / 2, 0), "#6b5a48"));
  const g = mergeGeometries(parts)!; parts.forEach((q) => q.dispose()); return g;
}
/** Les voitures garées et celles de l'A6 : les mêmes modèles que sur la route devant le site (`traffic.ts`). */
const FLEET = ["lada_kalina", "volvo_xc90", "lada_combi", "lancer_evo", "lada_coupe", "jeep_commander", "lada_kalina", "hummer", "lada_coupe", "volvo_xc90"];
const PAINT = ["#ffffff", "#f2f3f4", "#c3c8cd", "#8d949c", "#55595f", "#5d7ea8", "#e6dfcf"];
/** Même texture, mais la carrosserie devient grise : la teinte de chaque exemplaire lui donne ensuite sa couleur. */
function repaint(m: T.Material) {
  const c = m.clone();
  c.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      { vec3 q = diffuseColor.rgb; float hi = max(q.r, max(q.g, q.b)), lo = min(q.r, min(q.g, q.b)); diffuseColor.rgb = mix(q, vec3(min(1.0, hi * 1.5)), smoothstep(0.15, 0.45, (hi - lo) / max(hi, 0.02))); }`);
  };
  c.customProgramCacheKey = () => "repaint"; return c;
}
/** Une caisse de remorque aux couleurs du premier transporteur : `aRow` en choisit un autre pour chaque exemplaire. */
const wheels = (xs: number[], n: number) => xs.flatMap((x) => [-1, 1].map((y) => tint(new T.CylinderGeometry(0.5, 0.5, 0.35, n).rotateX(Math.PI / 2).translate(x, 0.5, y), "#131417")));
const lorry = (): Part => join([
  shell(-11.2, 2.2, 1.05, 3.95, 1.24, VANS[0].cell, true), body(box(2.8, 5, -1.2, 1.2, 0.5, 3.4, "#ffffff"), VANS[0].cell),
  ...[box(-11.2, 2.2, -0.5, 0.5, 0.6, 1.05, "#24272c"), box(4.6, 5.03, -1.1, 1.1, 1.9, 2.9, "#1d2731"), box(-11.2, 5, -0.45, 0.45, 0.5, 0.8, "#24272c"), ...wheels([-9.6, -8.3, -7, 2.2, 4.1], 12)].map(plainPart),
]);
const trailer = (): Part => join([
  shell(-6.8, 6.8, 1.05, 3.85, 1.24, VANS[0].cell, true),
  ...[box(-6.8, 6.4, -0.5, 0.5, 0.6, 1.05, "#24272c"), ...wheels([-5, -3.7, -2.4], 10), box(4, 4.2, -0.9, 0.9, 0, 1.1, "#24272c")].map(plainPart),
]);
/** Donne à chaque exemplaire d'une série le numéro de son transporteur. */
const dressed = (g: Part, rows: number[]) => g.setAttribute("aRow", new T.InstancedBufferAttribute(new Float32Array(rows.map((r) => r % VANS.length)), 1));
const lamp = () => join([tint(new T.CylinderGeometry(0.05, 0.09, 8, 6).translate(0, 4, 0), "#8b9199"), box(0, 1.7, -0.05, 0.05, 7.9, 8, "#8b9199"), box(1.2, 2, -0.14, 0.14, 7.86, 7.94, "#f4f1dc")]);
/** Pylône de ligne électrique, en treillis. */
function pylon() {
  const s: Part[] = [], bar = (a: number[], b: number[], r: number) => {
    const p = new T.Vector3(a[0], a[2], a[1]), q = new T.Vector3(b[0], b[2], b[1]), d = q.clone().sub(p), n = d.length();
    s.push(tint(new T.BoxGeometry(r, n, r).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), "#7c848d"));
  };
  const w = (z: number) => 2.6 - Math.min(z, 22) * 0.085, lv = [0, 7, 13, 18, 22, 26, 30];
  for (let i = 1; i < lv.length; i++) { const [a, b] = [lv[i - 1], lv[i]], [m, n] = [w(a), w(b)]; for (const [u, v] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { bar([u * m, v * m, a], [u * n, v * n, b], 0.2); bar([u * m, v * m, a], [v * n, -u * n, b], 0.1); } }
  for (const z of [22, 26]) for (const k of [-1, 1]) { bar([0, k * 0.5, z], [0, k * 6, z + 0.5], 0.18); bar([0, k * 0.5, z + 1.6], [0, k * 6, z + 0.5], 0.12); }
  return join(s);
}

export interface Surroundings { land: T.Group; town: T.Group; /** Les voitures, garées et sur l'A6, une fois leurs modèles arrivés. Le groupe est à ajouter à `town`. */ fleet: (models: Models) => T.Group; update: (t: number) => void; dispose: () => void }

export function surroundings(l: Layout): Surroundings {
  const land = new T.Group(), zone = new T.Group(), made: { dispose: () => void }[] = [], own = <X extends { dispose: () => void }>(x: X) => { made.push(x); return x; };
  const low = l.outside.truck_apron.y0, g = (x: number, y: number) => ground(x, y, low), { width_x: W, depth_y: D } = l.building;
  // les couches posées au sol sont presque au même niveau : ce décalage évite qu'elles clignotent de loin
  const layer = (n: number, o: T.MeshStandardMaterialParameters = {}) => own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 6, ...o }));
  const solid = own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.04 }));
  const put = (f: Faces, m: T.Material, into: T.Group) => { const q = new T.Mesh(own(f.geometry()), m); q.receiveShadow = true; q.matrixAutoUpdate = false; into.add(q); return q; };
  const many = (geo: T.BufferGeometry, m: T.Material, list: { x: number; y: number; z: number; turn?: number; s?: number | [number, number, number]; c?: string }[], into: T.Group = zone) => {
    const q = new T.InstancedMesh(geo, m, list.length), o = new T.Object3D(), c = new T.Color(), tinted = list.some((i) => i.c);
    list.forEach((i, k) => { o.position.set(i.x, i.z, -i.y); o.rotation.set(0, i.turn ?? 0, 0); typeof i.s === "object" ? o.scale.set(i.s[0], i.s[2], i.s[1]) : o.scale.setScalar(i.s ?? 1); o.updateMatrix(); q.setMatrixAt(k, o.matrix); if (tinted) q.setColorAt(k, c.set(i.c ?? "#ffffff")); });
    q.computeBoundingSphere(); own(q); into.add(q); return q;
  };

  // --- terrain
  const GRASS = "#4a5a3c", FIELD = "#53613f", WOOD = "#2c3a28", TAR = "#42464d", LOT = "#50545a", WATER = "#3d6274";
  const soil = new Faces(), rim = low + 20;
  soil.flat([[-FAR, -FAR], [FAR, -FAR], [FAR, low], [-FAR, low]], YARD - 0.03, GRASS);
  for (const [a, b] of [[-FAR, PX0], [PX1, FAR]]) {
    for (let i = 0; i < 6; i++) { const [u, v] = [low + (i * 20) / 6, low + ((i + 1) * 20) / 6], h = (x: number, y: number) => ground(a === PX1 ? PX1 + 1 : PX0 - 1, y + 0 * x, low) - 0.03; soil.flat([[a, u], [b, u], [b, v], [a, v]], h, GRASS); }
    soil.flat([[a, rim], [b, rim], [b, PY1], [a, PY1]], -0.05, GRASS);
  }
  soil.flat([[-FAR, PY1], [FAR, PY1], [FAR, FAR], [-FAR, FAR]], -0.05, FIELD);
  put(soil, own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), land);

  // --- routes. Une route qui croise l'A6 passe au-dessus, sur un talus.
  const axis = (x: number) => { const a = town.motorway.map((m) => { const i = Math.max(1, m.p.findIndex((q) => q[0] > x)), [p, q] = [m.p[i - 1], m.p[i]]; return p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]); }); return (a[0] + a[1]) / 2; };
  const lots = new Faces(), roads = new Faces(), marks = new Faces(), banks = new Faces(), water = new Faces(), floor = new Faces();
  for (const p of town.woods) floor.flat(p, g, WOOD);
  for (const p of town.water) { floor.flat(hull(p.map(([x, y]) => { const [cx, cy] = mean(p); return [cx + (x - cx) * 1.18, cy + (y - cy) * 1.18] as P2; })), g, "#6b6a55"); water.flat(p, g, WATER); }
  const over = (k: string, p: P2[]) => ["trunk", "secondary", "primary", "tertiary"].includes(k) && p.some((q) => Math.abs(q[0]) < 900 && Math.abs(q[1] - axis(q[0])) < 40);
  const lamps: Parameters<typeof many>[2] = [];
  const raised = new Set(town.roads.filter((r) => over(r.k, fine(r.p, 20))));
  for (const r of town.roads) {
    const high = raised.has(r) || (r.k === "trunk"), p = fine(r.p, high ? 8 : 14);
    const z = (x: number, y: number) => { if (!high) return g(x, y); const t = Math.min(1, Math.max(0, (Math.abs(y - axis(x)) - 22) / 95)); return g(x, y) + 6.6 * (1 - t * t * (3 - 2 * t)); };
    roads.ribbon(p, r.w, z, r.k === "motorway" ? "#4b4f55" : r.k === "service" ? LOT : TAR);
    if (high) for (const s of [-1, 1]) for (let i = 1; i < p.length; i++) {
      // talus de chaque côté, sauf au-dessus des voies de l'A6 où il reste un tablier
      const [a, b] = [p[i - 1], p[i]], za = z(...a), zb = z(...b); if (za < 0.4 && zb < 0.4) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * s, ny = ((b[0] - a[0]) / L) * s, deck = Math.abs((a[1] + b[1]) / 2 - axis(a[0])) < 21;
      const v = (q: P2, o: number, h: number) => new T.Vector3(q[0] + nx * o, h, -(q[1] + ny * o)), e = r.w / 2, out = (h: number) => (deck ? e : e + h * 1.6), down = (h: number) => (deck ? h - 1.1 : -0.03);
      const A = v(a, e, za), B = v(b, e, zb), C = v(b, out(zb), down(zb)), E = v(a, out(za), down(za)), col = deck ? "#9a9c9b" : GRASS;
      if (s > 0) { banks.tri(A, C, B, col); banks.tri(A, E, C, col); } else { banks.tri(A, B, C, col); banks.tri(A, C, E, col); }
      banks.tri(...(s > 0 ? [v(a, e, za + 0.9), v(a, e, za), v(b, e, zb)] : [v(a, e, za + 0.9), v(b, e, zb), v(a, e, za)]) as [T.Vector3, T.Vector3, T.Vector3], "#b4b8bc");
    }
    if (r.k === "motorway") { for (const o of [-3.9, -0.2, 3.5]) for (let s = 4; s < length(r.p); s += 13) { const [a] = toward(r.p, s), [b] = toward(r.p, s + 3.5); if (Math.hypot(a[0] - 50, a[1]) < 620) marks.ribbon([a, b], 0.2, g, "#cfd2d4", o); } }
    else if (["trunk", "secondary", "tertiary"].includes(r.k) && !high) for (let s = 3; s < length(r.p); s += 10) { const [a] = toward(r.p, s), [b] = toward(r.p, s + 3); if (Math.hypot(a[0] - 50, a[1]) < 420) marks.ribbon([a, b], 0.14, g, "#c3c7ca"); }
    if (["tertiary", "residential", "unclassified"].includes(r.k)) for (let s = 12; s < length(r.p); s += 36) { const [[x, y], a] = toward(r.p, s), o = r.w / 2 + 0.8; if (Math.hypot(x - 50, y) < 430) lamps.push({ x: x + Math.sin(a) * o, y: y - Math.cos(a) * o, z: g(x, y), turn: a + Math.PI / 2 }); }
  }
  // glissières de l'A6
  for (const m of town.motorway) for (const s of [-1, 1]) { const p = fine(m.p.filter((q) => Math.abs(q[0]) < 990), 40); const rail = p.map(([x, y]): P2 => [x, y + s * 8.1]); for (let i = 1; i < rail.length; i++) { banks.wall(rail[i - 1], rail[i], 0.45, 0.8, "#a9afb5"); banks.wall(rail[i], rail[i - 1], 0.45, 0.8, "#a9afb5"); } }

  // --- bâtiments
  const walls = new Faces(), plain = new Faces(), glass = new Faces(), shade = new Faces(), lights: Parameters<typeof many>[2] = [], units: typeof lights = [], panels: typeof lights = [], cars: typeof lights = [], trailers: typeof lights = [];
  const cast = (p: P2[], h: number, z: number) => shade.flat(hull([...p, ...p.map(([x, y]): P2 => [x + SHADOW[0] * h, y + SHADOW[1] * h])]), (x, y) => Math.max(z, g(x, y)), "#000000");
  town.buildings.forEach((p, i) => {
    const a = Math.abs(area(p)), c = mean(p), base = g(...c), house = a < 330 && c[1] < -300, big = a > 9000, n = i * 13 + 5;
    const H = base + (house ? 4.6 + rnd(n) : big ? 12.4 + rnd(n) * 2 : a > 2500 ? 8.4 + rnd(n) * 2 : a > 900 ? 7 + rnd(n) * 1.4 : 5.4 + rnd(n) * 2.4);
    const paint = house ? pick(["#d9cdb4", "#e2dccd", "#cfc0a5"], n) : big ? pick(["#dfe2e4", "#cfd3d6", "#e6e6e2"], n) : pick(CLAD, n + 1), band = pick(BAND, n + 2), office = !house && !big && rnd(n + 3) < (a < 1400 ? 0.75 : 0.35);
    const edge = p.map((q, k) => ({ a: q, b: p[(k + 1) % p.length], L: Math.hypot(p[(k + 1) % p.length][0] - q[0], p[(k + 1) % p.length][1] - q[1]) })), long = edge.reduce((m, e) => (e.L > m.L ? e : m)), turn = Math.atan2(long.b[1] - long.a[1], long.b[0] - long.a[0]);
    const front = edge.filter((e) => e.L > 12).sort((u, v) => rnd(n + u.L) - rnd(n + v.L))[0];
    for (const e of edge) {
      (house ? plain : walls).wall(e.a, e.b, base - 1.4, H, paint);
      if (house) continue;
      walls.wall(e.a, e.b, base - 1.4, base + (big ? 1.1 : 0.5), "#7f8284", 0.05);
      plain.wall(e.a, e.b, H - (big ? 1.7 : 0.55), H + 0.02, big || rnd(n + 4) < 0.6 ? band : "#4b5158", 0.06);
      plain.wall(e.b, e.a, H - 0.7, H + 0.02, "#9a9c9d");
      const at = (s: number): P2 => [e.a[0] + ((e.b[0] - e.a[0]) * s) / e.L, e.a[1] + ((e.b[1] - e.a[1]) * s) / e.L], o = [(e.b[1] - e.a[1]) / e.L, -(e.b[0] - e.a[0]) / e.L];
      // façades de bureaux : deux niveaux de fenêtres
      if (office || (e === front && a < 9000)) for (const z of H - base > 6 ? [1, 4.1] : [1]) for (let s = 1.2; s + 2.2 < e.L; s += 2.9) if (rnd(n + s * 3 + z) > 0.06) glass.wall(at(s), at(s + 2.3), base + z, base + z + 1.6, GLASS, 0.09);
      if (e === front && a < 9000 && e.L > 14) { const s = e.L * (0.25 + 0.4 * rnd(n + 8)); glass.wall(at(s), at(s + 3.4), base, base + 2.7, "#15202a", 0.11); plain.wall(at(s - 0.5), at(s + 3.9), base + 2.8, base + 3.4, band, 0.5); }
      // grands entrepôts : portes de quai et remorques. Ateliers : quelques portes au sol.
      if (big && e.L > 70) for (let s = 12; s < e.L - 12; s += 6.2) {
        plain.wall(at(s - 1.9), at(s + 1.9), base + 0.9, base + 4.6, SEAL, 0.1); plain.wall(at(s - 1.35), at(s + 1.35), base + 1.2, base + 4.1, DOCK, 0.16);
        if (rnd(n + s) < 0.42) { const q = at(s); trailers.push({ x: q[0] + o[0] * 11.8, y: q[1] + o[1] * 11.8, z: g(...q), turn: Math.atan2(o[1], o[0]) }); }
      } else if (!big && !office && e !== front && e.L > 18 && rnd(n + e.L) < 0.7) for (let s = 5; s < e.L - 5; s += 9) if (rnd(n + s * 5) < 0.6) plain.wall(at(s - 1.8), at(s + 1.8), base, base + 4, pick(["#d7dadc", "#7d858d", band], n + 9), 0.1);
    }
    if (house) {
      // toit de tuiles à quatre pans, posé sur l'enveloppe du plan
      const h = hull(p), [cx, cy] = mean(h), top = new T.Vector3(cx, H + 2.6, -cy), tile = pick(["#8a4a35", "#7a4434", "#5f4a42"], n + 5), v = (q: P2) => new T.Vector3(cx + (q[0] - cx) * 1.07, H - 0.1, -(cy + (q[1] - cy) * 1.07));
      h.forEach((q, k) => plain.tri(v(q), v(h[(k + 1) % h.length]), top, tile));
    } else {
      plain.flat(p, H - 0.6, pick(ROOF, n + 6));
      // sur le toit : lanterneaux, machines, panneaux solaires sur les plus grands
      const [cs, sn] = [Math.cos(turn), Math.sin(turn)], loc = p.map(([x, y]): P2 => [(x - c[0]) * cs + (y - c[1]) * sn, -(x - c[0]) * sn + (y - c[1]) * cs]), xs = loc.map((q) => q[0]), ys = loc.map((q) => q[1]);
      const solar = a > 2500 && rnd(n + 7) < 0.55, sx = big ? 17 : 10, sy = big ? 12 : 9, back = (u: number, v: number): P2 => [c[0] + u * cs - v * sn, c[1] + u * sn + v * cs], ok = (u: number, v: number, m: number) => [[-m, -m], [m, -m], [m, m], [-m, m]].every(([e, f]) => within(u + e, v + f, loc));
      for (let u = Math.min(...xs) + 5, r = 0; u < Math.max(...xs) - 4; u += sx, r++) for (let v = Math.min(...ys) + 5, s = 0; v < Math.max(...ys) - 4; v += sy, s++) {
        if (a < 500 || !ok(u, v, 2.4)) continue; const [x, y] = back(u, v), k = rnd(n + r * 7 + s * 31);
        if (solar && s % 2 && ok(u, v, big ? 6 : 4)) panels.push({ x, y, z: H - 0.3, turn, s: [big ? 13 : 8, big ? 7 : 5.5, 0.12] });
        else if (k < 0.78) lights.push({ x, y, z: H - 0.35, turn, s: [2.6, 1.3, 0.5] }); else if (k > 0.88) units.push({ x, y, z: H + 0.2, turn, s: [3, 2, 1.7] });
      }
      // cour goudronnée autour du bâtiment
      const h = hull(p), m = big ? 26 : 9; lots.flat(h.map(([x, y]): P2 => { const d = Math.hypot(x - c[0], y - c[1]) || 1; return [x + ((x - c[0]) / d) * m, y + ((y - c[1]) / d) * m]; }).filter(([x, y]) => !(x > PX0 && x < PX1 && y > low && y < PY1)), g, LOT);
      if (!big && a > 700) for (let s = 4; s < long.L - 4; s += 2.7) if (rnd(n + s * 11) < 0.5) { const q: P2 = [long.a[0] + Math.cos(turn) * s + Math.sin(turn) * 5.5, long.a[1] + Math.sin(turn) * s - Math.cos(turn) * 5.5]; if (!town.buildings.some((b) => within(...q, b)) && !(q[0] > PX0 && q[0] < PX1 && q[1] > low && q[1] < PY1)) cars.push({ x: q[0], y: q[1], z: g(...q), turn: turn + Math.PI / 2 }); }
    }
    cast(hull(p), H - base, base);
  });

  // --- notre terrain : parking du personnel, clôture, haies. C'est aussi un décor, le plan ne le donne pas.
  const park = { x0: W + 16, x1: PX1 - 8, y0: 2, y1: 56 }, rail: P2[][] = [[[PX0 + 2, low + 2.5], [PX0 + 2, PY1 - 2], [PX1 - 2, PY1 - 2], [PX1 - 2, low + 2.5]]];
  const green = new Faces(), inner = (x0: number, x1: number, y0: number, y1: number) => green.flat([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], -0.005, GRASS);
  inner(PX0, -36, low + 0.4, PY1); inner(PX1 - 7, PX1, low + 0.4, PY1); inner(-36, PX1 - 7, D + 16, PY1); inner(W + 16, PX1 - 7, 58, D + 16);
  for (let x = park.x0 + 2.5; x < park.x1 - 1; x += 2.6) for (const [y, a] of [[park.y0 + 3, 1], [park.y0 + 14, -1], [park.y0 + 21, 1], [park.y0 + 32, -1], [park.y0 + 39, 1], [park.y0 + 50, -1]]) {
    marks.ribbon([[x - 1.3, y - 2.5], [x - 1.3, y + 2.5]], 0.1, () => 0, "#d9dce1"); if (rnd(x * 3 + y) < 0.5) cars.push({ x, y, z: 0, turn: (a * Math.PI) / 2 });
  }
  for (const p of town.parking) {
    lots.flat(p, g, "#565a60"); const e = p.map((q, k) => [q, p[(k + 1) % p.length]] as [P2, P2]).sort((u, v) => Math.hypot(v[1][0] - v[0][0], v[1][1] - v[0][1]) - Math.hypot(u[1][0] - u[0][0], u[1][1] - u[0][1]))[0], a = Math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0]), [cs, sn] = [Math.cos(a), Math.sin(a)], R = 130, [cx, cy] = mean(p);
    for (let v = -R, r = 0; v < R; v += r % 2 ? 5.2 : 11.5, r++) for (let u = -R; u < R; u += 2.7) { const x = cx + u * cs - v * sn, y = cy + u * sn + v * cs; if (rnd(u * 5 + v) < 0.55 && within(x, y, p) && within(x + 2 * sn, y - 2 * cs, p) && within(x - 2 * sn, y + 2 * cs, p)) cars.push({ x, y, z: g(x, y), turn: a + Math.PI / 2 }); }
  }
  const posts: typeof lights = [], mesh = new Faces();
  for (const p of rail) for (let i = 1; i < p.length; i++) { mesh.wall(p[i - 1], p[i], -0.05, 1.95, "#2f5a41"); for (let s = 0; s < length([p[i - 1], p[i]]); s += 2.5) { const [[x, y]] = toward([p[i - 1], p[i]], s); posts.push({ x, y, z: 1, s: [0.07, 0.07, 2.05] }); } }

  // --- végétation
  const leaf = ["#5d7a42", "#6b8549", "#4f6f3f", "#77894a", "#58753f", "#84894a"], dark = ["#3f5c36", "#486739", "#365230", "#557040", "#5f6f3c"];
  const broad = own(tree([[0, 0, 4.6, 2.3, 1.05], [1.2, 0.5, 3.9, 1.6, 1], [-1, -0.9, 4.1, 1.7, 1]], 1, 3.4)), slim = own(tree([[0, 0, 6.2, 1.35, 3.4]], 1, 2.4)), wild = own(tree([[0, 0, 6, 3.5, 1.35]], 1, 0));
  const spots = [...town.rows]; // plus quelques arbres sur notre terrain, le long de la clôture
  for (let x = PX0 + 8; x < PX1 - 6; x += 9) spots.push([x, PY1 - 6]);
  for (let y = 4; y < PY1 - 8; y += 10) { spots.push([PX0 + 8, y]); if (y > 60 || y < 0) spots.push([PX1 - 5, y]); }
  const trees = spots.map(([x, y], i) => ({ x, y, z: g(x, y), turn: rnd(i) * 6.28, s: 0.85 + 0.55 * rnd(i + 0.5), c: pick(leaf, i * 1.7) })), tall = (t: { x: number; y: number }) => rnd(Math.round(t.x / 70) * 3 + Math.round(t.y / 70) * 17) < 0.22;
  const foliage = own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  many(broad, foliage, trees.filter((t) => !tall(t))); many(slim, foliage, trees.filter(tall));
  many(wild, foliage, town.forest.map(([x, y], i) => ({ x, y, z: g(x, y) - 0.4, turn: rnd(i) * 6.28, s: 1 + 0.55 * rnd(i + 0.3), c: pick(dark, i * 2.3) })));
  const unit = own(new T.BoxGeometry(1, 1, 1)), hedge = own(new T.MeshStandardMaterial({ color: "#46603a", roughness: 1 }));
  many(unit, hedge, [{ x: (PX0 + PX1) / 2, y: PY1 - 3.4, z: 0.6, s: [PX1 - PX0 - 8, 1.1, 1.3] }, { x: PX1 - 3.4, y: 42, z: 0.6, s: [1.1, 88, 1.3] }, { x: park.x0 - 1.5, y: 29, z: 0.35, s: [1.2, 52, 0.8] }]);

  // --- mobilier, véhicules garés, toits
  const metal = own(new T.MeshStandardMaterial({ color: "#a8adb1", roughness: 0.6, metalness: 0.2 })), dome = own(new T.MeshStandardMaterial({ color: "#e6edf0", roughness: 0.35 })), cell = own(new T.MeshStandardMaterial({ color: "#1d2c44", roughness: 0.3, metalness: 0.3 }));
  many(unit, dome, lights); many(unit, metal, units); many(unit, cell, panels);
  const wire = own(new T.MeshStandardMaterial({ color: "#2f5a41", roughness: 0.6 })); many(unit, wire, posts);
  // rien entre 40 et 130 : la caméra « Road » se trouve là
  for (let x = -330; x < 430; x += 34) if (x < 40 || x > 130) lamps.push({ x, y: low + ROAD.public - ROAD.width / 2 - 1, z: YARD, turn: Math.PI / 2 });
  many(own(lamp()), solid, lamps);
  if (trailers.length) many(own(dressed(trailer(), trailers.map((_, i) => i * 5 + 2))), liveries().far, trailers);

  // --- ligne électrique
  const wires: number[] = [];
  for (const line of town.pylons) {
    const n = line.map((q, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]; return { x: q[0], y: q[1], z: 0, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }).filter((q) => Math.abs(q.x) < 1100);
    many(own(pylon()), solid, n);
    for (let i = 1; i < n.length; i++) for (const h of [22.5, 26.5]) for (const s of [-6, 6]) for (let k = 0; k < 16; k++) for (const t of [k / 16, (k + 1) / 16]) {
      const [a, b] = [n[i - 1], n[i]], e = (q: typeof a): P2 => [q.x - Math.sin(q.turn) * s, q.y + Math.cos(q.turn) * s], [u, v] = [e(a), e(b)]; wires.push(u[0] + (v[0] - u[0]) * t, h - 1 - 14 * t * (1 - t), -(u[1] + (v[1] - u[1]) * t));
    }
  }
  const cable = new T.LineSegments(own(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(wires, 3))), own(new T.LineBasicMaterial({ color: "#6d757e", transparent: true, opacity: 0.7 }))); zone.add(cable);

  // --- assemblage
  put(floor, layer(1), zone); put(lots, layer(2), zone); put(green, layer(2), land); put(roads, layer(3), zone); put(marks, layer(5), zone); put(water, layer(2, { roughness: 0.15, metalness: 0.35 }), zone);
  put(banks, own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: T.DoubleSide })), zone);
  const cladding = own(ribs()); put(walls, own(new T.MeshStandardMaterial({ vertexColors: true, map: cladding, roughness: 0.6, metalness: 0.08 })), zone);
  put(plain, layer(1, { roughness: 0.7 }), zone); put(glass, layer(3, { roughness: 0.18, metalness: 0.45 }), zone);
  put(mesh, own(new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.35, side: T.DoubleSide, depthWrite: false })), zone);
  // ombres au sol : le pochoir évite qu'elles s'additionnent
  const black = own(new T.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -42, stencilWrite: true, stencilRef: 1, stencilFunc: T.NotEqualStencilFunc, stencilZPass: T.ReplaceStencilOp }));
  const sh = put(shade, black, zone), disc = own(new T.CircleGeometry(1, 12).rotateX(-Math.PI / 2));
  const spot = many(disc, black, [...trees.map((t) => ({ x: t.x + SHADOW[0] * 3.4 * t.s, y: t.y + SHADOW[1] * 3.4 * t.s, z: t.z + 0.01, s: [3.6 * t.s, 2.2 * t.s, 1] as [number, number, number] })), ...cars.map((c) => ({ x: c.x + 0.7, y: c.y - 0.2, z: c.z + 0.01, s: [1.9, 1.9, 1] as [number, number, number] }))]);
  sh.renderOrder = spot.renderOrder = 1;

  const heaven = own(sky()); land.add(heaven.mesh);

  // --- circulation sur l'A6
  const flows = town.motorway.map((m, d) => {
    const x = (s: number) => (m.dir > 0 ? -900 + s : 900 - s), list = Array.from({ length: 46 }, (_, i) => ({ s: i * 39 + rnd(i + d * 50) * 22, lane: i % 3, big: i % 4 === 0 }));
    const y = (q: number) => { const i = Math.max(1, m.p.findIndex((v) => v[0] > q)), [a, b] = [m.p[i - 1], m.p[i]]; return a[1] + ((b[1] - a[1]) * (q - a[0])) / (b[0] - a[0]); };
    return { m, x, y, list };
  });
  const moving = (big: boolean) => flows.flatMap((f) => f.list.filter((c) => c.big === big).map((c) => ({ f, c })));
  const small = moving(false), heavy = moving(true), truck = own(dressed(lorry(), heavy.map((_, i) => i * 3 + 1)));
  const movers: { list: typeof small; mesh: T.InstancedMesh }[] = [], drive = (geo: T.BufferGeometry, m: T.Material, list: typeof small, into: T.Group) => {
    const mesh = many(geo, m, list.map(() => ({ x: 0, y: 0, z: 0 })), into); mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); movers.push({ list, mesh });
  };
  drive(truck, liveries().far, heavy, zone);
  const o = new T.Object3D(); let now = 0;
  const update = (t: number) => {
    now = t; heaven.update(t);
    for (const { list, mesh: q } of movers) {
      list.forEach(({ f, c }, i) => {
        // les poids lourds restent sur la voie de droite ; tous les véhicules d'une voie vont à la même vitesse
        const lane = c.big ? 0 : c.lane, s = (c.s + t * (lane === 0 ? 23 : lane === 1 ? 30 : 34)) % 1800, x = f.x(s);
        o.position.set(x, 0, -(f.y(x) - f.m.dir * (5.6 - lane * 3.7))); o.rotation.y = f.m.dir > 0 ? 0 : Math.PI; o.updateMatrix(); q.setMatrixAt(i, o.matrix);
      });
      q.instanceMatrix.needsUpdate = true;
    }
  };
  update(0);
  // les voitures arrivent avec les modèles ; sans eux, le décor est déjà là
  let cohort: T.Group | null = null;
  const fleet = (models: Models) => {
    if (cohort) return cohort; const into = (cohort = new T.Group());
    // une série par modèle : la forme et la texture sont celles du fichier, partagées avec la route
    const kinds = [...new Set(FLEET)].map((name) => { let m: T.Mesh | undefined; models.traffic.getObjectByName(name)?.traverse((o) => { if (o instanceof T.Mesh) m ??= o; }); return { name, m }; }).filter((k): k is { name: string; m: T.Mesh<T.BufferGeometry, T.Material> } => !!k.m);
    let last = "";
    const parked = cars.map((c, i) => { let name = pick(FLEET, i * 3.3); if (name === last) name = FLEET[(FLEET.indexOf(name) + 1) % FLEET.length]; last = name; return { ...c, name, turn: (c.turn ?? 0) + (rnd(i) < 0.5 ? Math.PI : 0) }; });
    for (const { name, m } of kinds) {
      // une voiture sur quatre garde sa couleur d'origine, les autres prennent des teintes courantes
      const list = parked.filter((c) => c.name === name).map((c, i) => ({ ...c, i })), plainOnes = list.filter((c) => c.i % 4 === 0), others = list.filter((c) => c.i % 4);
      if (plainOnes.length) many(m.geometry, m.material, plainOnes, into);
      if (others.length) many(m.geometry, own(repaint(m.material)), others.map((c) => ({ ...c, c: pick(PAINT, c.i * 2.7 + name.length) })), into);
    }
    kinds.forEach(({ m }, k) => drive(m.geometry, m.material, small.filter((_, i) => i % kinds.length === k), into));
    update(now); return into;
  };
  return { land, town: zone, fleet, update, dispose: () => made.forEach((x) => x.dispose()) };
}
