import * as T from "three";
import { ACCENT, ACTIVITIES, type Layout } from "../data";
import { ZONE } from "../Plan";
import { LIGHT } from "./sky";
import { plot } from "../../config/surroundings.json";
import { BOX, DECK, frame, gravityLanes, LEG_INSET, pile, rackSteel, ROAD, stock, trusses, TRUSS, WALL, walls, WIDE, YARD, yardStacks, type Bar, type Box, type Goods, type Pallet, type Side, type Slab, type V3 } from "./model";
import { dice, paint } from "./paint";
import { palletWood } from "./parts";
import { sign } from "./sign";
import { BRANDS, brandOf, crate, label, laneNumbers, tinSkin } from "./tins";

/** Repère du JSON (z vers le haut) vers repère three.js (y vers le haut). */
export const at = ([x, y, z]: V3) => new T.Vector3(x, z, -y);

const UNIT = new T.BoxGeometry(1, 1, 1);
/** L'enseigne : hauteur du D et hauteur de la ligne de base au-dessus du sol, en mètres. C'est notre proposition. */
const NAME = { cap: 4, z: 3.9 };
const mat = (color: string, o: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05, ...o });

export function instances(matrices: T.Matrix4[], material: T.Material | T.Material[], shadow = true, shape: T.BufferGeometry = UNIT) {
  const m = new T.InstancedMesh(shape, material, matrices.length);
  matrices.forEach((x, i) => m.setMatrixAt(i, x));
  m.computeBoundingSphere();
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
const boxM = ([x0, x1, y0, y1, z0, z1]: Box) =>
  new T.Matrix4().compose(at([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]), new T.Quaternion(), new T.Vector3(x1 - x0, z1 - z0, y1 - y0));
const barM = ({ a, b, s }: Bar) => {
  const p = at(a), q = at(b), d = q.clone().sub(p), n = d.length();
  return new T.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.divideScalar(n)), new T.Vector3(s, n, s));
};
const boxes = (b: Box[], m: T.Material, shadow = true) => instances(b.map(boxM), m, shadow);
const bars = (b: Bar[], m: T.Material, shadow = true) => instances(b.map(barM), m, shadow);

const TILES = 4;
/** Seize boîtes différentes : de côté, ou de dessus. `film` ajoute le film étirable. */
const cartons = (top: boolean, film: boolean) => {
  const W = 256, H = top ? 256 : 128, r = dice(top ? 7 : 11);
  return paint(W * TILES, H * TILES, (c) => {
    for (let j = 0; j < TILES; j++) for (let i = 0; i < TILES; i++) {
      const x = i * W, y = j * H;
      c.fillStyle = `hsl(${30 + r() * 5} ${38 + r() * 12}% ${54 + r() * 11}%)`; c.fillRect(x, y, W, H);
      c.fillStyle = "rgb(236 218 184 / .75)"; // ruban adhésif : sur toute la longueur au-dessus, en rabat sur le côté
      if (top) c.fillRect(x + W / 2 - 20, y, 40, H); else c.fillRect(x + W / 2 - 18, y, 36, 34);
      if (!top && r() > 0.35) {
        c.fillStyle = "#f6f2ea"; c.fillRect(x + W - 88, y + 62, 66, 42);
        c.fillStyle = "#3a3026"; for (let k = 0; k < 9; k++) c.fillRect(x + W - 82 + k * 6, y + 68, k % 3 ? 2 : 4, 24);
      }
      c.strokeStyle = "rgb(60 38 16 / .75)"; c.lineWidth = 6; c.strokeRect(x, y, W, H);
    }
    if (!film) return;
    // le film : un voile clair, les tours qui se recouvrent et des plis
    const w = W * TILES, h = H * TILES;
    c.fillStyle = "rgb(226 238 248 / .36)"; c.fillRect(0, 0, w, h);
    if (!top) for (let i = 0; i < 4; i++) { c.fillStyle = "rgb(255 255 255 / .2)"; c.fillRect(0, (i * h) / 4 + 18, w, 34); c.fillStyle = "rgb(255 255 255 / .4)"; c.fillRect(0, (i * h) / 4 + 18, w, 4); }
    c.lineWidth = 3;
    for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, d = 60 + r() * 170; c.strokeStyle = `rgb(255 255 255 / ${0.12 + r() * 0.3})`; c.beginPath(); c.moveTo(x, y); c.lineTo(x + d, y + (r() - 0.5) * 60); c.stroke(); }
  });
};
/**
 * La matière d'un bloc de boîtes, pour un cube unité mis à l'échelle. La texture se répète selon la taille du bloc :
 * une boîte garde ses vraies cotes, sur une palette comme au fond d'une remorque. L'axe x du cube porte la largeur d'une boîte, z sa longueur.
 */
export function boxSkin(film: boolean): T.Material[] {
  const skin = (top: boolean) => {
    const m = new T.MeshStandardMaterial({ map: cartons(top, film), roughness: film ? 0.3 : 0.88, metalness: 0 });
    m.onBeforeCompile = (p) => {
      p.vertexShader = p.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
        #ifdef USE_INSTANCING
          mat4 blockAt = instanceMatrix; int blockId = gl_InstanceID;
        #else
          mat4 blockAt = modelMatrix; int blockId = 0;
        #endif
        vec3 blockSize = vec3(length(blockAt[0].xyz), length(blockAt[1].xyz), length(blockAt[2].xyz));
        vec3 blockUv = (position + 0.5) * max(vec3(1.0), floor(blockSize / vec3(${BOX.w.toFixed(3)}, ${BOX.h.toFixed(3)}, ${BOX.l.toFixed(3)}) + 0.5));
        vMapUv = ((abs(normal.x) > 0.5 ? blockUv.zy : abs(normal.y) > 0.5 ? blockUv.xz : blockUv.xy) + vec2(blockId % ${TILES}, (blockId / ${TILES}) % ${TILES})) / ${TILES}.0;`);
    };
    return m;
  };
  const side = skin(false), top = skin(true);
  return [side, side, top, top, side, side];
}
/** Des palettes en planches, posées par leur centre et leur angle. */
function woodenPallets(list: { x: number; y: number; z: number; a: number }[], g: T.BufferGeometry) {
  const m = new T.InstancedMesh(g, mat("#ffffff", { vertexColors: true, roughness: 0.85 }), list.length), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3(1, 1, 1), m4 = new T.Matrix4();
  list.forEach((p, i) => m.setMatrixAt(i, m4.compose(at([p.x, p.y, p.z]), q.setFromAxisAngle(up, p.a), one)));
  m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true;
  return m;
}

/** `edges` : les rangs au bout des blocs de canettes, visibles par le côté. */
function pallets(list: Pallet[], s: Goods, edges: number[]) {
  const g = new T.Group(), wood = mat("#a67c4e"), deck: Box[] = [];
  type Load = { m: T.Matrix4; t: number };
  const film: Load[] = [], bare: Load[] = [], tins: Load[][] = BRANDS.map(() => []), planks: { x: number; y: number; z: number; a: number }[] = [], tags: Box[] = [], layers = Math.ceil(s.boxes / 8);
  /** Une pile de boîtes autour d'un centre ; le grand côté de la palette suit x. */
  const heap = (into: Load[], slabs: Slab[], x: number, y: number, z: number, t: number) => slabs.forEach((b) => into.push({ m: boxM([x + b.u0, x + b.u1, y + b.v0, y + b.v1, z + b.z0, z + b.z1]), t }));
  for (const p of list) {
    const [x0, x1, y0, y1] = [p.x - s.l / 2, p.x + s.l / 2, p.y - s.w / 2, p.y + s.w / 2];
    // au bord des allées, la palette en bois est dessinée planche par planche ; au fond des couloirs, une forme simple suffit
    const seen = p.kind === "can" && (p.face || edges.some((e) => Math.abs(e - p.y) < 0.6));
    if (seen) planks.push({ x: p.x, y: p.y, z: p.z, a: 0 }); else deck.push([x0, x1, y0, y1, p.z + DECK - 0.03, p.z + DECK]);
    if (p.face) { const f = p.face > 0 ? x1 - 0.02 : x0 + 0.02 - 0.004, u = p.y + 0.12 * p.face; tags.push([f, f + 0.004, u - 0.105, u + 0.105, p.z + DECK + 0.62, p.z + DECK + 0.77]); }
    if (!seen) for (const k of [0, 0.5, 1]) { const y = y0 + 0.05 + k * (s.w - 0.1); deck.push([x0, x1, y - 0.05, y + 0.05, p.z, p.z + DECK - 0.03]); }
    const z = p.z + DECK;
    // palette entamée : deux références côte à côte, sans film, avec une dernière couche incomplète
    if (p.open) p.open.forEach((part, i) => heap(bare, pile(Math.max(1, Math.round((part * s.boxes) / 2)), 4, 1), p.x, p.y + (i ? 1 : -1) * (BOX.l / 2), z, i ? 1 - p.tone : p.tone));
    else if (p.kind === "box") heap(film, pile(s.boxes, 4, 2, layers), p.x, p.y, z, p.tone);
    else tins[brandOf(p.tone)].push({ m: boxM([x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, z, z + p.load - 0.01]), t: p.tone });
  }
  g.add(boxes(deck, wood), woodenPallets(planks, palletWood(s.l, s.w, DECK)), boxes(tags, label(), false));
  const c = new T.Color(), block = crate();
  for (const [loads, skin, shape] of [[film, boxSkin(true), UNIT], [bare, boxSkin(false), UNIT], ...tins.map((t, i) => [t, tinSkin(i), block] as const)] as const) {
    if (!loads.length) continue;
    const m = instances(loads.map((l) => l.m), skin as T.Material[], true, shape);
    loads.forEach((l, i) => m.setColorAt(i, c.setScalar(0.82 + 0.24 * Math.max(0, l.t))));
    g.add(m);
  }
  return g;
}

export interface Built { group: T.Group; stock: T.Group; roof: T.Group; sides: Record<Side, T.Group>; doors: (open: number[]) => void; dispose: () => void }

export function build(l: Layout, size: Goods): Built {
  const group = new T.Group(), roof = new T.Group(), f = frame(l), tr = trusses(l, f);
  const { width_x: W, depth_y: D, clear_height_m: H } = l.building, A = l.outside.truck_apron, Y = l.outside.pallet_yard;
  const steel = mat("#a9b0ba", { metalness: 0.35, roughness: 0.55 }), concrete = mat("#7d8087"), black = mat("#15161a"), low = mat("#8a8d94");
  const add = (...o: T.Object3D[]) => group.add(...o);
  // vues de loin, deux couches très proches clignotent : la plus haute est avancée de quelques crans
  const lay = (color: string, n: number) => mat(color, { polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 6 });

  // sols : la cour est plus basse que l'entrepôt, pour que les remorques arrivent à niveau
  const far = 900, [X0, X1, , Y1] = plot;
  add(boxes([[X0, X1, 0, Y1, YARD, -0.02], [X0, A.x0, A.y0, 0, YARD, -0.02], [A.x1, X1, A.y0, 0, YARD, -0.02]], mat("#42454c")));
  add(boxes([[A.x0, A.x1, A.y0, 0, YARD - 0.2, YARD + 0.01]], mat("#50545c")));
  add(boxes([[-0.3, W + 0.3, -0.3, D + 0.3, -0.5, 0]], concrete));
  // voie de circulation des camions, devant la cour : le JSON ne donne pas d'accès routier, celui-ci est notre proposition
  const R = A.y0 + ROAD.access, P = A.y0 + ROAD.public, a2 = ROAD.accessWidth / 2, p2 = ROAD.width / 2, marks: Box[] = [];
  for (let x = -far; x < W + far; x += 9) marks.push([x, x + 4, P - 0.08, P + 0.08, YARD, YARD + 0.016]);
  for (const k of [-1, 1]) marks.push([-far, W + far, P + k * (p2 - 0.3) - 0.06, P + k * (p2 - 0.3) + 0.06, YARD, YARD + 0.016]);
  add(boxes([[-far, W + far, R - a2, R + a2, YARD - 0.2, YARD + 0.008], [-far, W + far, P - p2, P + p2, YARD - 0.2, YARD + 0.008]], lay("#3f434a", 4)), boxes(marks, lay("#d9dce1", 6), false));
  // une bande d'herbe et sa bordure séparent la voie du site et la route publique
  add(boxes([[-far, W + far, P + p2 + 0.25, R - a2 - 0.25, YARD, YARD + 0.12]], mat("#4a5a3c")), boxes([[-far, W + far, P + p2, P + p2 + 0.25, YARD, YARD + 0.15], [-far, W + far, R - a2 - 0.25, R - a2, YARD, YARD + 0.15]], mat("#8b8f96")));

  // zones peintes au sol
  for (const z of l.zones) {
    const i = ZONE[z.id], other = !i || i.act === "Other", color = ACTIVITIES[i?.act ?? "Other"].color, t = 0.1;
    if (!other) add(boxes([[z.x0, z.x1, z.y0, z.y1, 0, 0.006]], mat(color, { transparent: true, opacity: 0.42 }), false));
    if (z.id === "collector_strip") continue; // le tapis le montre déjà, voir conveyors.ts
    if (z.id === "cross_aisle" || z.id === "rear_aisle") {
      add(boxes([[z.x0, z.x1, z.y0 - t / 2, z.y0 + t / 2, 0, 0.012], [z.x0, z.x1, z.y1 - t / 2, z.y1 + t / 2, 0, 0.012]], mat("#f2f3f5"), false));
    } else {
      add(boxes([[z.x0, z.x1, z.y0, z.y0 + t, 0, 0.012], [z.x0, z.x1, z.y1 - t, z.y1, 0, 0.012], [z.x0, z.x0 + t, z.y0, z.y1, 0, 0.012], [z.x1 - t, z.x1, z.y0, z.y1, 0, 0.012]], mat(other ? "#c9ccd2" : color), false));
    }
  }

  // allées de tapis, réservées aux piétons : sol teinté et bandes blanches
  const walk = l.belt_aisles, { y0: ry0, y1: ry1 } = l.racks.rows.find((q) => q.kind === "gravity") ?? { y0: l.racks.row_y0, y1: l.racks.row_y1 };
  add(boxes(walk.map((a): Box => [a.x0, a.x1, ry0, ry1, 0, 0.006]), mat("#2f9e6e", { transparent: true, opacity: 0.5 }), false));
  add(boxes(walk.flatMap((a): Box[] => [[a.x0 + 0.02, a.x0 + 0.1, ry0, ry1, 0, 0.012], [a.x1 - 0.1, a.x1 - 0.02, ry0, ry1, 0, 0.012]]), mat("#f2f3f5"), false));
  // passage du collecteur dans l'allée principale : bandes jaunes et noires au sol
  const G = l.conveyors.belt_modules.collector.gated_crossing, bands = 16, band = (G.y1 - G.y0) / bands;
  for (const k of [0, 1]) add(boxes(Array.from({ length: bands / 2 }, (_, i): Box => [G.x - 1.5, G.x + 1.5, G.y0 + (2 * i + k) * band, G.y0 + (2 * i + k + 1) * band, 0, 0.013]), k ? black : mat(ACCENT), false));
  // couloirs à gravité : deux rails à rouleaux par couloir et une butée à l'avant
  const lanes = gravityLanes(l, true), rails = lanes.flatMap((q) => [-0.43, 0.43].map((d): Box => [Math.min(q.face, q.rear) + 0.06, Math.max(q.face, q.rear) - 0.06, q.y + d - 0.02, q.y + d + 0.02, 0, 0.16]));
  add(boxes(rails, mat("#c3c9d2", { metalness: 0.5, roughness: 0.4 }), false), boxes(lanes.map((q): Box => { const s = Math.sign(q.rear - q.face); return [Math.min(q.face, q.face + s * 0.05), Math.max(q.face, q.face + s * 0.05), q.y - 0.4, q.y + 0.4, 0, 0.1]; }), mat(ACCENT), false));

  // charpente. Les poteaux intérieurs sont notre proposition : ils sont en jaune, avec une protection au pied.
  add(boxes(f.columns, mat(ACCENT, { roughness: 0.5 })), boxes(f.edge, steel));
  add(boxes(f.columns.map(([a, b, c, d]): Box => [a - 0.03, b + 0.03, c - 0.03, d + 0.03, 0.3, 0.9]), black));
  add(boxes(tr.chords, steel), bars(tr.webs, steel), bars(tr.braces, steel));

  // racks : montants bleus, lisses aux couleurs du plan
  const r = rackSteel(l), blue = mat(ACTIVITIES.Storage.color, { roughness: 0.5 }), amber = mat(ACTIVITIES.Preparation.color, { roughness: 0.5 });
  add(boxes(r.posts, blue), bars(r.braces, mat("#8d96a6"), false));
  for (const picking of [false, true]) add(boxes(r.beams.filter((b) => b.picking === picking).map((b) => b.box), picking ? amber : blue));
  const M = l.mass_storage;
  add(boxes(M.lane_blocks.flatMap((b) => Array.from({ length: b.lanes + 1 }, (_, i): Box => {
    const y = b.y0 + (i * (b.y1 - b.y0)) / b.lanes; return [b.x0, b.x1, y - 0.03, y + 0.03, 0, 0.012];
  })), mat("#2aa7b8"), false));
  // le numéro de chaque couloir, peint dans l'allée et lisible depuis elle
  const digits = new Map<string, T.Material>();
  for (const b of M.lane_blocks) {
    const east = b.access_from === "east", key = `${b.lanes} ${east}`;
    if (!digits.has(key)) digits.set(key, new T.MeshStandardMaterial({ map: laneNumbers(b.lanes, !east), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 }));
    const q = new T.Mesh(new T.PlaneGeometry(b.y1 - b.y0, 0.72).rotateX(-Math.PI / 2).rotateY(east ? Math.PI / 2 : -Math.PI / 2), digits.get(key)!);
    q.position.copy(at([east ? b.x1 + 0.42 : b.x0 - 0.42, (b.y0 + b.y1) / 2, 0.014])); q.receiveShadow = true; add(q);
  }
  const goods = pallets(stock(l, size, f).pallets, size, M.lane_blocks.flatMap((b) => [b.y0, b.y1]));
  add(goods);

  // murs, portes, sorties de secours
  const w = walls(l), sides = {} as Record<Side, T.Group>, cladding = mat("#d3d7dd", { roughness: 0.65 }), green = mat("#1f9d63", { emissive: "#0d5a37" });
  for (const s of w.sides) {
    const g = new T.Group();
    g.add(boxes(s.clad, cladding));
    add(boxes(s.base, low)); if (s.exits.length) add(boxes(s.exits, green));
    sides[s.side] = g; group.add(g);
  }
  // le nom de l'entreprise, sur les deux façades que la vue d'ensemble montre : côté quais, à droite des portes, et côté est
  const name = new T.Mesh(sign(NAME.cap, 0.22), mat("#15171b", { roughness: 0.45 })), span = Math.max(...l.dock_doors.map((d) => d.x_center + d.width / 2)), out = 0.15 + WALL;
  const second = name.clone(); second.rotation.y = Math.PI / 2;
  name.position.copy(at([(span + W) / 2, -out, NAME.z])); second.position.copy(at([W + out, D / 2, NAME.z]));
  for (const q of [name, second]) { q.castShadow = q.receiveShadow = true; }
  sides.south.add(name); sides.east.add(second);
  const doors = l.dock_doors, post = 0.15, half = (d: (typeof doors)[number]) => d.width / 2 - post; // dans le plan les portes se touchent : un poteau de 30 cm les sépare
  // porte sectionnelle : les panneaux montent et disparaissent derrière le linteau. Le pont de quai se baisse dans la remorque.
  const leaf = (d: (typeof doors)[number], up: number) => Array.from({ length: 9 }, (_, i): Box => {
    const z0 = Math.min(d.height, (i * d.height) / 9 + 0.02 + up * d.height), z1 = Math.min(d.height + 0.001, ((i + 1) * d.height) / 9 + up * d.height);
    return [d.x_center - half(d), d.x_center + half(d), -0.24, -0.18, z0, Math.max(z1, z0)];
  });
  const panel = boxes(doors.flatMap((d) => leaf(d, 0)), mat("#eef0f3", { roughness: 0.5 }));
  const lips = boxes(doors.map((d): Box => [d.x_center - 1, d.x_center + 1, -0.95, 0.1, 0, 0.025]), mat("#6a707a", { metalness: 0.5, roughness: 0.5 }), false);
  const now = doors.map(() => -1);
  const setDoors = (open: number[]) => open.forEach((o, i) => {
    if (o === now[i]) return;
    // la porte s'arrête juste au-dessus du toit de la remorque
    now[i] = o; leaf(doors[i], o * Math.min(1, 3 / doors[i].height)).forEach((b, k) => panel.setMatrixAt(i * 9 + k, boxM(b)));
    const d = doors[i]; lips.setMatrixAt(i, boxM([d.x_center - 1, d.x_center + 1, 0.1 - 1.05 * Math.max(0.01, o), 0.1, 0, 0.025]));
    panel.instanceMatrix.needsUpdate = lips.instanceMatrix.needsUpdate = true;
  });
  add(lips);
  const fr = 0.35;
  sides.south.add(panel, boxes(doors.flatMap((d): Box[] => {
    const a = d.x_center - half(d), b = d.x_center + half(d);
    const next = (side: 1 | -1) => (doors.some((o) => o !== d && Math.abs(o.x_center - d.x_center - side * d.width) < 0.4) ? post : fr), l0 = next(-1), r0 = next(1);
    return [[a - l0, a, -0.75, -0.27, YARD + 0.9, d.height + fr], [b, b + r0, -0.75, -0.27, YARD + 0.9, d.height + fr], [a - post, a, -0.27, 0.1, 0, d.height], [b, b + post, -0.27, 0.1, 0, d.height], [a, b, -0.75, -0.27, d.height, d.height + fr],
      [a + 0.2, a + 0.5, -0.55, -0.3, -0.5, -0.05], [b - 0.5, b - 0.2, -0.55, -0.3, -0.5, -0.05]];
  }), black));
  add(boxes(doors.map((d): Box => [d.x_center - 1.05, d.x_center + 1.05, 0.02, 2.4, 0, 0.02]), mat("#4d525b", { metalness: 0.5, roughness: 0.5 })));
  add(boxes(doors.flatMap((d): Box[] => [[d.x_center - half(d), d.x_center + half(d), 2.45, 2.6, 0, 0.014]]), mat(ACCENT), false));
  add(boxes(doors.flatMap((d): Box[] => [-1, 1].map((k): Box => [d.x_center + (k * d.width) / 2 - 0.07, d.x_center + (k * d.width) / 2 + 0.07, -17, -0.8, YARD + 0.01, YARD + 0.02])), mat("#e9ebee"), false));

  // une voie au sol derrière chaque porte, jusqu'à l'allée principale
  const quay = l.zones.find((z) => z.id === "quays");
  if (quay) add(boxes([...new Set(doors.flatMap((d) => [d.x_center - d.width / 2, d.x_center + d.width / 2].map((x) => x.toFixed(2))))].map(Number).map((x): Box => [x - 0.05, x + 0.05, 2.6, quay.y1 - 0.1, 0, 0.012]), mat(ACCENT), false));

  // bureaux en mezzanine
  const m = l.mezzanine, violet = ACTIVITIES.Administration.color, top = m.z + 2.7;
  const legs = [m.x0 + 0.2, (2 * m.x0 + m.x1) / 3, (m.x0 + 2 * m.x1) / 3, m.x1 - 0.2].flatMap((x) => [m.y0 + LEG_INSET, m.y1 - 0.2].map((y): Box => [x - 0.1, x + 0.1, y - 0.1, y + 0.1, 0, m.z - 0.2]));
  add(boxes([[m.x0, m.x1, m.y0, m.y1, m.z - 0.2, m.z]], mat("#c4c7ce", { emissive: "#4a4d55" })), boxes(legs, steel));
  const edge = (z0: number, z1: number, t: number): Box[] => [[m.x0, m.x1, m.y0, m.y0 + t, z0, z1], [m.x0, m.x1, m.y1 - t, m.y1, z0, z1], [m.x0, m.x0 + t, m.y0, m.y1, z0, z1], [m.x1 - t, m.x1, m.y0, m.y1, z0, z1]];
  // une façade vitrée de bas en haut, entre deux bandes violettes : on voit les bureaux depuis le hall. Le mobilier est dans office.ts.
  add(boxes([...edge(m.z - 0.24, m.z + 0.12, 0.1).map(([a, b, c, d, e, g]): Box => [a - 0.03, b + 0.03, c - 0.03, d + 0.03, e, g]), ...edge(top - 0.15, top, 0.1)], mat(violet)));
  const split = (a: number, b: number) => Array.from({ length: 8 }, (_, i) => a + 0.05 + (i * (b - a - 0.1)) / 7);
  add(boxes([...split(m.x0, m.x1).flatMap((x) => [m.y0 + 0.05, m.y1 - 0.05].map((y): Box => [x - 0.03, x + 0.03, y - 0.03, y + 0.03, m.z + 0.12, top - 0.15])), ...split(m.y0, m.y1).slice(1, -1).flatMap((y) => [m.x0 + 0.05, m.x1 - 0.05].map((x): Box => [x - 0.03, x + 0.03, y - 0.03, y + 0.03, m.z + 0.12, top - 0.15]))], mat("#2b2f38")));
  add(boxes(edge(m.z + 0.12, top - 0.15, 0.04), mat("#cfe0f2", { transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false }), false));

  // vestiaires, sanitaires et salle de pause : une cloison basse
  const F = l.zones.find((z) => z.id === "facil");
  if (F) add(boxes([[F.x0, F.x0 + 0.1, F.y0, F.y1 - 1.6, 0, 2.7], [F.x0, F.x1, F.y0, F.y0 + 0.1, 0, 2.7], [F.x0, F.x1, F.y1 - 0.1, F.y1, 0, 2.7]], mat("#c4c7ce")));

  // cour à palettes : auvent et piles de palettes vides, EUR à droite, 100×120 à revendre à gauche
  const r2 = dice(5), heaps = yardStacks(l, size).stacks;
  for (const wide of [false, true]) {
    // à la main, une pile n'est jamais parfaitement droite
    const list = heaps.filter((h) => h.wide === wide).flatMap((h) => Array.from({ length: size.yard.stack }, (_, i) => ({ x: h.x + (r2() - 0.5) * 0.024, y: h.y + (r2() - 0.5) * 0.024, z: i * DECK, a: Math.PI / 2 + (r2() - 0.5) * 0.02 })));
    add(woodenPallets(list, wide ? palletWood(size.l, WIDE, DECK, "#a9a08f", "#7d7568") : palletWood(size.l, size.w, DECK)));
  }
  add(boxes([[Y.x0, Y.x1, Y.y0, Y.y1, -0.02, 0.01]], mat("#5b5046"), false));
  add(boxes([Y.x0 + 0.1, Y.x1 - 0.1].flatMap((x) => [Y.y0 + 0.1, Y.y1 - 0.1].map((y): Box => [x - 0.08, x + 0.08, y - 0.08, y + 0.08, 0, 4])), steel));
  add(boxes([[Y.x0 - 0.3, Y.x1 + 0.3, Y.y0 - 0.3, Y.y1 + 0.3, 4, 4.1]], mat("#b07a45", { transparent: true, opacity: 0.35 }), false));

  // toit et bandes lumineuses
  const T0 = H + TRUSS;
  roof.add(boxes(tr.purlins, steel, false), boxes([[-0.3, W + 0.3, -0.3, D + 0.3, T0 + 0.18, T0 + 0.4]], mat("#8f959e", { emissive: "#6a7079" }), false));
  const lights: Box[] = [];
  const lit = [...l.racks.aisles, ...l.belt_aisles, ...l.mass_storage.access_aisles].map((a) => (a.x0 + a.x1) / 2);
  for (const x of lit) lights.push([x - 0.12, x + 0.12, l.racks.row_y0, l.racks.row_y1, H - 0.12, H - 0.06]);
  for (let x = 4; x < W; x += 8) lights.push([x - 2, x + 2, 8, 8.25, H - 0.12, H - 0.06], [x - 2, x + 2, 16, 16.25, H - 0.12, H - 0.06]);
  roof.add(boxes(lights, new T.MeshBasicMaterial({ color: "#fffdf2" }), false));
  add(roof);

  // un seul soleil, calculé une fois : la scène est fixe
  const sun = new T.DirectionalLight("#fff0d9", 2.9);
  sun.target.position.copy(at([W / 2, D / 2, 0])); sun.position.copy(LIGHT).multiplyScalar(140).add(sun.target.position);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 70, bottom: -70, near: 1, far: 280 });
  // la lumière du ciel éclaire la façade des quais, que le soleil ne touche presque pas
  const front = new T.DirectionalLight("#dfeaf7", 0.9); front.position.copy(at([W * 0.6, -80, 60])); front.target = sun.target;
  add(sun, sun.target, front);

  const dispose = () => group.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    for (const x of [o.material].flat() as T.MeshStandardMaterial[]) { x.map?.dispose(); x.dispose(); }
    if (o.geometry !== UNIT) o.geometry.dispose();
    if (o instanceof T.InstancedMesh) o.dispose();
  });
  return { group, stock: goods, roof, sides, doors: setDoors, dispose };
}
