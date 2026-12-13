import * as T from "three";
import { ACCENT, ACTIVITIES, type Layout } from "../data";
import { ZONE } from "../Plan";
import { LIGHT } from "./sky";
import { plot } from "../../config/surroundings.json";
import { DECK, frame, LEG_INSET, rackSteel, ROAD, stock, trusses, TRUSS, walls, YARD, type Bar, type Box, type Pallet, type PalletSize, type Side, type V3 } from "./model";

/** Repère du JSON (z vers le haut) vers repère three.js (y vers le haut). */
export const at = ([x, y, z]: V3) => new T.Vector3(x, z, -y);

const UNIT = new T.BoxGeometry(1, 1, 1);
const mat = (color: string, o: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05, ...o });

export function instances(matrices: T.Matrix4[], material: T.Material | T.Material[], shadow = true) {
  const m = new T.InstancedMesh(UNIT, material, matrices.length);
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

/** Texture dessinée ici : aucun fichier image à charger. */
function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const e = document.createElement("canvas"); e.width = w; e.height = h;
  draw(e.getContext("2d")!);
  const t = new T.CanvasTexture(e); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export const cartons = () => paint(256, 320, (c) => {
  c.fillStyle = "#c79a66"; c.fillRect(0, 0, 256, 320);
  for (let r = 0; r < 5; r++) for (let k = 0; k < 2; k++) {
    const x = k * 128, y = r * 64;
    c.fillStyle = `hsl(32 ${44 + ((r * 3 + k) % 3) * 4}% ${57 + ((r + k * 2) % 3) * 4}%)`; c.fillRect(x + 1, y + 1, 126, 62);
    c.fillStyle = "rgb(235 215 180 / .75)"; c.fillRect(x + 56, y + 1, 15, 62);
    c.fillStyle = "#f6f2ea"; c.fillRect(x + 84, y + 34, 32, 20);
    c.fillStyle = "#3a3026"; for (let i = 0; i < 8; i++) c.fillRect(x + 87 + i * 3.4, y + 37, i % 3 ? 1 : 2, 12);
    c.strokeStyle = "rgb(70 45 20 / .6)"; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, 126, 62);
  }
});
export const cans = () => paint(256, 320, (c) => {
  for (let r = 0; r < 10; r++) for (let k = 0; k < 12; k++) {
    const x = (k * 256) / 12, w = 256 / 12, y = r * 32, g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, "#0d5f6b"); g.addColorStop(0.3, "#5fd0dd"); g.addColorStop(0.45, "#d8f6f9"); g.addColorStop(0.6, "#2aa7b8"); g.addColorStop(1, "#0b4650");
    c.fillStyle = g; c.fillRect(x, y, w, 32);
    c.fillStyle = "#dfe6e8"; c.fillRect(x + 2, y, w - 4, 3);
    c.fillStyle = "rgb(10 40 46 / .55)"; c.fillRect(x, y + 30, 256, 2);
  }
  // le film plastique
  c.fillStyle = "rgb(255 255 255 / .16)"; c.fillRect(0, 0, 256, 320);
  for (let i = 0; i < 7; i++) { c.fillStyle = "rgb(255 255 255 / .12)"; c.fillRect(0, i * 48 + 8, 256, 14); }
});

/** Un pavé dont chaque face répète la texture de cartons : pour les colis en vrac d'une remorque. */
export function cartonSide(nx: number, ny: number) {
  const g = new T.BoxGeometry(1, 1, 1), uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * nx, uv.getY(i) * ny);
  return g;
}

function pallets(list: Pallet[], s: PalletSize) {
  const g = new T.Group(), wood = mat("#a67c4e"), deck: Box[] = [];
  const loads = { box: [] as { m: T.Matrix4; t: number }[], can: [] as { m: T.Matrix4; t: number }[] };
  for (const p of list) {
    const [x0, x1, y0, y1] = [p.x - s.l / 2, p.x + s.l / 2, p.y - s.w / 2, p.y + s.w / 2];
    deck.push([x0, x1, y0, y1, p.z + DECK - 0.03, p.z + DECK]);
    for (const k of [0, 0.5, 1]) { const y = y0 + 0.05 + k * (s.w - 0.1); deck.push([x0, x1, y - 0.05, y + 0.05, p.z, p.z + DECK - 0.03]); }
    const z = p.z + DECK;
    // deux références par emplacement de picking : deux piles côte à côte
    if (p.split != null) {
      loads.box.push({ m: boxM([x0 + 0.03, x1 - 0.03, y0 + 0.02, p.y - 0.02, z, z + p.load]), t: p.tone }, { m: boxM([x0 + 0.03, x1 - 0.03, p.y + 0.02, y1 - 0.02, z, z + p.split]), t: 1 - p.tone });
    } else loads[p.kind].push({ m: boxM([x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, z, z + p.load - 0.01]), t: p.tone });
  }
  g.add(boxes(deck, wood));
  for (const [kind, map] of [["box", cartons()], ["can", cans()]] as const) {
    const top = mat(kind === "box" ? "#c9a274" : "#b9d9dd");
    const side = mat("#ffffff", { map, roughness: kind === "can" ? 0.35 : 0.85 });
    const m = instances(loads[kind].map((l) => l.m), [side, side, top, top, side, side]);
    const c = new T.Color();
    loads[kind].forEach((l, i) => m.setColorAt(i, c.setScalar(0.78 + 0.3 * l.t)));
    g.add(m);
  }
  return g;
}

export interface Built { group: T.Group; stock: T.Group; roof: T.Group; sides: Record<Side, T.Group>; doors: (open: number[]) => void; dispose: () => void }

export function build(l: Layout, size: PalletSize): Built {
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
    if (z.id === "cross_aisle" || z.id === "rear_aisle") {
      add(boxes([[z.x0, z.x1, z.y0 - t / 2, z.y0 + t / 2, 0, 0.012], [z.x0, z.x1, z.y1 - t / 2, z.y1 + t / 2, 0, 0.012]], mat("#f2f3f5"), false));
    } else {
      add(boxes([[z.x0, z.x1, z.y0, z.y0 + t, 0, 0.012], [z.x0, z.x1, z.y1 - t, z.y1, 0, 0.012], [z.x0, z.x0 + t, z.y0, z.y1, 0, 0.012], [z.x1 - t, z.x1, z.y0, z.y1, 0, 0.012]], mat(other ? "#c9ccd2" : color), false));
    }
  }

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
  const goods = pallets(stock(l, size, f).pallets, size);
  add(goods);

  // murs, portes, sorties de secours
  const w = walls(l), sides = {} as Record<Side, T.Group>, cladding = mat("#d3d7dd", { roughness: 0.65 }), green = mat("#1f9d63", { emissive: "#0d5a37" });
  for (const s of w.sides) {
    const g = new T.Group();
    g.add(boxes(s.clad, cladding));
    add(boxes(s.base, low)); if (s.exits.length) add(boxes(s.exits, green));
    sides[s.side] = g; group.add(g);
  }
  const doors = l.dock_doors, half = (d: (typeof doors)[number]) => d.width / 2;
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
    return [[a - fr, a, -0.75, -0.27, YARD + 0.9, d.height + fr], [b, b + fr, -0.75, -0.27, YARD + 0.9, d.height + fr], [a, b, -0.75, -0.27, d.height, d.height + fr],
      [a + 0.2, a + 0.5, -0.55, -0.3, -0.5, -0.05], [b - 0.5, b - 0.2, -0.55, -0.3, -0.5, -0.05]];
  }), black));
  add(boxes(doors.map((d): Box => [d.x_center - 1.05, d.x_center + 1.05, 0.02, 2.4, 0, 0.02]), mat("#4d525b", { metalness: 0.5, roughness: 0.5 })));
  add(boxes(doors.flatMap((d): Box[] => [[d.x_center - half(d), d.x_center + half(d), 2.45, 2.6, 0, 0.014]]), mat(ACCENT), false));
  add(boxes(doors.flatMap((d): Box[] => [-1, 1].map((k): Box => [d.x_center + k * 1.75 - 0.07, d.x_center + k * 1.75 + 0.07, -17, -0.8, YARD + 0.01, YARD + 0.02])), mat("#e9ebee"), false));

  // bureaux en mezzanine
  const m = l.mezzanine, violet = ACTIVITIES.Administration.color, top = m.z + 2.7;
  const legs = [m.x0 + 0.2, (2 * m.x0 + m.x1) / 3, (m.x0 + 2 * m.x1) / 3, m.x1 - 0.2].flatMap((x) => [m.y0 + LEG_INSET, m.y1 - 0.2].map((y): Box => [x - 0.1, x + 0.1, y - 0.1, y + 0.1, 0, m.z - 0.2]));
  add(boxes([[m.x0, m.x1, m.y0, m.y1, m.z - 0.2, m.z]], mat("#c4c7ce")), boxes(legs, steel));
  const edge = (z0: number, z1: number, t: number): Box[] => [[m.x0, m.x1, m.y0, m.y0 + t, z0, z1], [m.x0, m.x1, m.y1 - t, m.y1, z0, z1], [m.x0, m.x0 + t, m.y0, m.y1, z0, z1], [m.x1 - t, m.x1, m.y0, m.y1, z0, z1]];
  add(boxes([...edge(m.z, m.z + 0.9, 0.1), ...edge(top - 0.15, top, 0.1)], mat(violet)));
  add(boxes(edge(m.z + 0.9, top - 0.15, 0.04), mat("#cfe0f2", { transparent: true, opacity: 0.28, roughness: 0.1 }), false));

  // vestiaires, sanitaires et salle de pause : une cloison basse
  const F = l.zones.find((z) => z.id === "facil");
  if (F) add(boxes([[F.x0, F.x0 + 0.1, F.y0, F.y1 - 1.6, 0, 2.7], [F.x0, F.x1, F.y0, F.y0 + 0.1, 0, 2.7], [F.x0, F.x1, F.y1 - 0.1, F.y1, 0, 2.7]], mat("#c4c7ce")));

  // cour à palettes : auvent et piles de palettes vides
  const stacks: Box[] = [];
  for (let x = Y.x0 + 0.6; x + size.l < Y.x1 - 0.4; x += size.l + 0.35) for (let y = Y.y0 + 0.6; y + size.w < Y.y1 - 0.4; y += size.w + 0.3) {
    if (Math.abs(y + size.w / 2 - (Y.y0 + Y.y1) / 2) < 1.4) continue; // passage vers la porte ouest
    for (let i = 0; i < 15; i++) stacks.push([x, x + size.l, y, y + size.w, i * DECK, i * DECK + DECK * 0.7]);
  }
  add(boxes(stacks, mat("#b58a5a")), boxes([[Y.x0, Y.x1, Y.y0, Y.y1, -0.02, 0.01]], mat("#5b5046"), false));
  add(boxes([Y.x0 + 0.1, Y.x1 - 0.1].flatMap((x) => [Y.y0 + 0.1, Y.y1 - 0.1].map((y): Box => [x - 0.08, x + 0.08, y - 0.08, y + 0.08, 0, 4])), steel));
  add(boxes([[Y.x0 - 0.3, Y.x1 + 0.3, Y.y0 - 0.3, Y.y1 + 0.3, 4, 4.1]], mat("#b07a45", { transparent: true, opacity: 0.35 }), false));

  // toit et bandes lumineuses
  const T0 = H + TRUSS;
  roof.add(boxes(tr.purlins, steel, false), boxes([[-0.3, W + 0.3, -0.3, D + 0.3, T0 + 0.18, T0 + 0.4]], mat("#8f959e", { emissive: "#6a7079" }), false));
  const lights: Box[] = [];
  const lit = [...l.racks.aisles, ...l.mass_storage.access_aisles].map((a) => (a.x0 + a.x1) / 2);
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
    if (!(o instanceof T.InstancedMesh)) return;
    for (const x of [o.material].flat() as T.MeshStandardMaterial[]) { x.map?.dispose(); x.dispose(); }
    o.dispose();
  });
  return { group, stock: goods, roof, sides, doors: setDoors, dispose };
}
