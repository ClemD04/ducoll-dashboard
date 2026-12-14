import * as T from "three";
import type { Layout } from "../data";
import { crew, piece, type Models, type Person, type Stance } from "./models";
import { box, C, join, rod, tint, type Part } from "./parts";
import type { ActId } from "./sim";

/**
 * L'aménagement des bureaux en mezzanine. Le plan ne donne que leur surface : la disposition est notre proposition.
 * Le nombre de postes vient du plan (`staff`) : un par administratif et par superviseur, arrondi au nombre pair.
 * Repère local : x vers l'est, y vers le nord, z vers le haut, depuis le coin sud-ouest du plancher, en mètres.
 */
interface Spot { x: number; y: number; h: number; z?: number }
/** Un poste de travail : le siège est en (x, y), le bureau devant lui. */
interface Desk extends Spot { look: number; role: "admin" | "supervisor" }

const OAK = "#b98f5f", WHITE = "#eceae4", INK = "#23262d", FABRIC = "#6f6597", LEAF = ["#3f7a45", "#2f6238", "#55924f"];
/** Écart entre le siège et le centre du bureau du modèle, et entre deux postes voisins. */
const OFF = 0.18, PITCH = 1.98, REACH = 1.25;

export function deskPlan(l: Layout): Desk[] {
  const m = l.mezzanine, U = m.x1 - m.x0, V = m.y1 - m.y0, cx = U - 4.3;
  const pod = (role: Desk["role"], seats: number, middle: number): Desk[] => {
    const rows = Math.ceil(seats / 2);
    return Array.from({ length: rows }, (_, i) => middle + (i - (rows - 1) / 2) * PITCH).flatMap((y, i): Desk[] => [
      { x: cx - REACH, y: y + OFF, h: 0, look: i * 2, role }, { x: cx + REACH, y: y - OFF, h: Math.PI, look: i * 2 + 1, role }]);
  };
  return [...pod("admin", l.staff.admin, V * 0.28), ...pod("supervisor", l.staff.supervisors, V * 0.74)];
}

/** Images d'écran dessinées ici : un tableau, des courbes, un planning de quais. Aucun chiffre, pour ne rien inventer. */
function screens() {
  const sheet = (draw: (c: CanvasRenderingContext2D) => void) => {
    const e = document.createElement("canvas"); e.width = 512; e.height = 288; const c = e.getContext("2d")!;
    draw(c); const t = new T.CanvasTexture(e); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.flipY = false; return t;
  };
  const bar = (c: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  return [
    sheet((c) => {
      bar(c, "#f7f8fa", 0, 0, 512, 288); bar(c, "#1f7a4d", 0, 0, 512, 26); bar(c, "#e3e6ea", 0, 26, 512, 20);
      for (let r = 0; r < 12; r++) for (let k = 0; k < 7; k++) { bar(c, k ? "#8e96a3" : "#3b4250", 12 + k * 72, 56 + r * 19, 24 + ((r * 7 + k * 13) % 34), 7); bar(c, "#e3e6ea", 0, 69 + r * 19, 512, 1); }
      bar(c, "rgb(255 214 64 / .45)", 224, 50, 72, 238);
    }),
    sheet((c) => {
      bar(c, "#12151d", 0, 0, 512, 288); for (let k = 0; k < 3; k++) { bar(c, "#1e2330", 14 + k * 164, 14, 154, 62); bar(c, ["#d8f01c", "#7c6cf0", "#2aa7b8"][k], 28 + k * 164, 30, 62, 16); bar(c, "#5b6372", 28 + k * 164, 56, 96, 6); }
      bar(c, "#1e2330", 14, 88, 318, 186); bar(c, "#1e2330", 342, 88, 156, 186);
      for (let k = 0; k < 12; k++) { const h = 40 + ((k * 37) % 90); bar(c, k % 4 === 2 ? "#d8f01c" : "#7c6cf0", 30 + k * 25, 262 - h, 15, h); }
      c.lineWidth = 16; [["#2aa7b8", 0, 3.4], ["#7c6cf0", 3.5, 5.1], ["#d8f01c", 5.2, 6.2]].forEach(([s, a, b]) => { c.strokeStyle = s as string; c.beginPath(); c.arc(420, 180, 50, a as number, b as number); c.stroke(); });
    }),
    sheet((c) => {
      bar(c, "#f2f4f7", 0, 0, 512, 288); bar(c, "#2b2f38", 0, 0, 92, 288); bar(c, "#d8f01c", 14, 18, 30, 30);
      for (let k = 0; k < 6; k++) bar(c, "#5b6372", 14, 72 + k * 28, 62, 7);
      for (let r = 0; r < 7; r++) { bar(c, "#dfe3e8", 104, 50 + r * 33, 396, 1); let x = 108 + ((r * 23) % 40); for (let k = 0; k < 3; k++) { const w = 54 + ((r * 31 + k * 47) % 62); bar(c, ["#f0a43c", "#2aa7b8", "#7c6cf0"][(r + k) % 3], x, 57 + r * 33, w, 19); x += w + 12; } }
    }),
  ];
}

const cylinder = (x: number, y: number, z0: number, z1: number, r: number, c: string, top = r, n = 18) => tint(new T.CylinderGeometry(top, r, z1 - z0, n).translate(x, (z0 + z1) / 2, -y), c);
function plant(x: number, y: number, size: number, seed: number): Part[] {
  const leaves = Array.from({ length: 22 }, (_, i) => {
    const a = i * 2.4 + seed, lean = 0.3 + ((i * 0.37 + seed) % 1) * 0.75, n = size * (0.34 + ((i * 0.53) % 1) * 0.3);
    const g = new T.SphereGeometry(1, 6, 5).scale(n * 0.15, n * 0.5, n * 0.025).translate(0, n * 0.5, 0).rotateX(lean).rotateY(a);
    return tint(g.translate(x, 0.36 * size + 0.1 + ((i * 0.29) % 1) * size * 0.28, -y), LEAF[i % 3]);
  });
  return [cylinder(x, y, 0, 0.36 * size, 0.15 * size, WHITE, 0.2 * size), cylinder(x, y, 0.3 * size, 0.6 * size, 0.02, "#6b4d33"), ...leaves];
}

/** Le mobilier dessiné en code : salle de réunion, coin café, rangements, plantes. */
function fittings(U: number, V: number, desks: Desk[]) {
  const p: Part[] = [], wall = 0.14, cx = U - 4.3;
  // sols : moquette, parquet au coin café, moquette claire en réunion
  const room = { x: 5.3, y: V - 5.2 }, cafe = { x: 6.1, y: 4.2 };
  p.push(box(wall, U - wall, wall, V - wall, 0, 0.02, "#596070"), box(wall, cafe.x, wall, cafe.y, 0.02, 0.035, OAK), box(wall, room.x, room.y, V - wall, 0.02, 0.035, "#8d87a8"));
  for (let k = 1; k * 0.3 < cafe.y; k++) p.push(box(wall, cafe.x, k * 0.3, k * 0.3 + 0.012, 0.035, 0.038, "#94703f"));

  // salle de réunion : table, grand écran, ossature des cloisons vitrées
  const tx = 2.75, ty = V - 2.65, H = 2.4, door = [3.9, 4.9];
  p.push(box(tx - 1.6, tx + 1.6, ty - 0.6, ty + 0.6, 0.71, 0.75, OAK, 0.015), ...[-1.05, 1.05].flatMap((d) => [box(tx + d - 0.05, tx + d + 0.05, ty - 0.4, ty + 0.4, 0.03, 0.08, INK), box(tx + d - 0.04, tx + d + 0.04, ty - 0.06, ty + 0.06, 0.08, 0.71, INK)]));
  p.push(box(tx - 0.12, tx + 0.12, ty - 0.12, ty + 0.12, 0.75, 0.79, INK, 0.015), ...[[-0.9, -0.3], [0.1, 0.34], [0.95, -0.32]].map(([a, b]) => box(tx + a - 0.105, tx + a + 0.105, ty + b - 0.15, ty + b + 0.15, 0.75, 0.756, "#ffffff")));
  p.push(box(0.3, 0.36, ty - 0.85, ty + 0.85, 1.02, 2.02, INK, 0.02), box(0.32, 0.4, ty - 0.05, ty + 0.05, 0.1, 1.05, C.grey), box(0.2, 0.75, ty - 0.45, ty + 0.45, 0.035, 0.08, C.grey));
  const frame = (x0: number, x1: number, y0: number, y1: number) => p.push(box(x0, x1, y0, y1, 0.02, 0.1, INK), box(x0, x1, y0, y1, H - 0.08, H, INK));
  frame(wall, door[0], room.y - 0.03, room.y + 0.03); frame(door[1], room.x + 0.03, room.y - 0.03, room.y + 0.03); frame(room.x - 0.03, room.x + 0.03, room.y, V - wall); p.push(box(door[0], door[1], room.y - 0.03, room.y + 0.03, H - 0.08, H, INK));
  for (const x of [wall + 0.03, 2, door[0], door[1], room.x]) p.push(box(x - 0.03, x + 0.03, room.y - 0.03, room.y + 0.03, 0.02, H, INK));
  for (const y of [room.y + 1.7, room.y + 3.4, V - wall - 0.03]) p.push(box(room.x - 0.03, room.x + 0.03, y - 0.03, y + 0.03, 0.02, H, INK));
  const glass = join([box(wall, door[0], room.y - 0.008, room.y + 0.008, 0.1, H - 0.08, "#ffffff"), box(door[1], room.x, room.y - 0.008, room.y + 0.008, 0.1, H - 0.08, "#ffffff"), box(room.x - 0.008, room.x + 0.008, room.y, V - wall, 0.1, H - 0.08, "#ffffff")]);

  // coin café : plan de travail, évier, machine, réfrigérateur, table haute, canapé
  p.push(box(0.16, 0.76, 0.35, 2.9, 0.1, 0.88, WHITE), box(0.16, 0.8, 0.33, 2.92, 0.88, 0.92, INK), ...[0.98, 1.62, 2.26].map((y) => box(0.76, 0.765, y - 0.006, y + 0.006, 0.12, 0.86, "#8b8f96")),
    box(0.26, 0.64, 2.15, 2.65, 0.921, 0.925, C.steel), rod([0.24, 2.4, 0.92], [0.24, 2.4, 1.18], 0.015, C.steel), rod([0.24, 2.4, 1.18], [0.42, 2.4, 1.14], 0.012, C.steel),
    box(0.24, 0.66, 0.55, 0.9, 0.92, 1.32, INK, 0.03), box(0.6, 0.67, 0.64, 0.81, 1.16, 1.24, C.steel), ...[1.15, 1.28, 1.41].map((y) => cylinder(0.45, y, 0.92, 1.01, 0.037, "#e8571c", 0.042, 10)),
    box(0.16, 0.8, 2.98, 3.6, 0.03, 1.85, "#c9cdd3", 0.02), box(0.8, 0.825, 3.06, 3.09, 0.95, 1.6, C.grey));
  const bx = 2.75, by = 1.75;
  p.push(cylinder(bx, by, 1.03, 1.07, 0.42, OAK, 0.42, 28), cylinder(bx, by, 0.05, 1.03, 0.035, INK), cylinder(bx, by, 0.035, 0.06, 0.26, INK, 0.26, 24));
  for (const a of [0.4, 2.5, 4.6]) { const x = bx + Math.cos(a) * 0.72, y = by + Math.sin(a) * 0.72; p.push(cylinder(x, y, 0.7, 0.76, 0.18, "#e8571c", 0.18, 20), cylinder(x, y, 0.05, 0.7, 0.025, C.steel), cylinder(x, y, 0.035, 0.055, 0.19, C.steel, 0.19, 20)); }
  p.push(box(4, 5.9, 0.3, 1.15, 0.12, 0.42, FABRIC, 0.05), box(4, 5.9, 0.22, 0.45, 0.3, 0.82, FABRIC, 0.07), box(3.9, 4.08, 0.25, 1.15, 0.12, 0.6, FABRIC, 0.05), box(5.82, 6, 0.25, 1.15, 0.12, 0.6, FABRIC, 0.05), box(4.95, 4.955, 0.45, 1.15, 0.42, 0.425, INK),
    box(4.4, 5.5, 1.65, 2.2, 0.36, 0.4, OAK, 0.01), ...[4.5, 5.4].flatMap((x) => [1.75, 2.1].map((y) => box(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0.035, 0.36, INK))), box(4.75, 5, 1.8, 2.05, 0.4, 0.412, "#2aa7b8"));

  // rangements et copieur le long du mur ouest
  const shelf = [cafe.y + 0.35, cafe.y + 3.15];
  p.push(box(0.16, 0.2, shelf[0], shelf[1], 0.03, 1.5, WHITE), ...[0.04, 0.52, 1, 1.47].map((z) => box(0.16, 0.56, shelf[0], shelf[1], z, z + 0.03, WHITE)), ...[0, 1, 2, 3].map((k) => { const y = shelf[0] + (k * (shelf[1] - shelf[0] - 0.03)) / 3; return box(0.16, 0.56, y, y + 0.03, 0.03, 1.5, WHITE); }));
  for (let z = 0, i = 0; z < 3; z++) for (let y = shelf[0] + 0.07; y < shelf[1] - 0.12; y += 0.085, i++) {
    const cell = ((y - shelf[0]) % ((shelf[1] - shelf[0]) / 3)); if (cell < 0.05 || cell > (shelf[1] - shelf[0]) / 3 - 0.1 || (i * 7) % 11 > 8) continue;
    p.push(box(0.22, 0.5, y, y + 0.07, 0.07 + z * 0.48, 0.07 + z * 0.48 + 0.32, ["#2f4a7a", INK, "#7c6cf0", "#8e1f2c", "#e4e7ec", "#1f5a4c"][(i * 5 + z) % 6]));
  }
  const cy = shelf[1] + 0.75;
  p.push(box(0.2, 0.85, cy - 0.35, cy + 0.35, 0.05, 0.82, "#d9dce1", 0.02), box(0.2, 0.83, cy - 0.35, cy + 0.35, 0.84, 1.12, INK, 0.03), box(0.83, 0.86, cy - 0.25, cy + 0.25, 0.2, 0.38, "#b5bac2"), box(0.83, 0.86, cy - 0.25, cy + 0.25, 0.45, 0.63, "#b5bac2"), box(0.7, 0.9, cy + 0.08, cy + 0.32, 1.12, 1.15, C.steel));

  // tableau blanc sur roulettes, entre les deux groupes de bureaux
  const wx = 6.6, wy = V * 0.51, notes = ["#f5d547", "#ff9f6b", "#8fd3a8", "#8db7f2"];
  p.push(box(wx - 0.02, wx + 0.02, wy - 0.9, wy + 0.9, 0.85, 1.95, "#ffffff"), ...[wy - 0.92, wy + 0.9].map((y) => box(wx - 0.025, wx + 0.025, y, y + 0.03, 0.1, 1.98, C.steel)), ...[wy - 0.92, wy + 0.9].map((y) => box(wx - 0.3, wx + 0.3, y, y + 0.03, 0.05, 0.1, C.steel)), box(wx - 0.025, wx + 0.025, wy - 0.9, wy + 0.9, 1.95, 1.98, C.steel), box(wx - 0.025, wx + 0.06, wy - 0.9, wy + 0.9, 0.83, 0.86, C.steel));
  for (let i = 0; i < 11; i++) { const y = wy - 0.75 + (i % 4) * 0.2, z = 1.65 - Math.floor(i / 4) * 0.22; p.push(box(wx + 0.02, wx + 0.026, y, y + 0.11, z, z + 0.11, notes[(i * 3) % 4])); }
  for (let i = 0; i < 5; i++) p.push(box(wx + 0.02, wx + 0.024, wy + 0.15, wy + 0.4 + ((i * 0.17) % 0.4), 1.72 - i * 0.14, 1.735 - i * 0.14, i % 2 ? "#2f4a7a" : "#c0392b"));

  // sur et entre les bureaux : écran de séparation, chemin de câbles, tasses, dossiers
  for (const role of ["admin", "supervisor"] as const) {
    const ys = desks.filter((d) => d.role === role && d.h === 0).map((d) => d.y - OFF), y0 = Math.min(...ys) - 0.95, y1 = Math.max(...ys) + 0.95;
    p.push(box(cx - 0.02, cx + 0.02, y0, y1, 0.6, 1.12, FABRIC), box(cx - 0.03, cx + 0.03, y0, y1, 0.55, 0.6, INK));
    // luminaires suspendus aux poutres du haut
    for (const s of [-0.75, 0.75]) p.push(box(cx + s - 0.035, cx + s + 0.035, y0 + 0.2, y1 - 0.2, 2.1, 2.16, INK), ...[y0 + 0.5, y1 - 0.5].map((y) => rod([cx + s, y, 2.16], [cx + s, y, 2.6], 0.006, INK)));
    for (const y of [y0 + 0.5, y1 - 0.5]) p.push(box(wall, U - wall, y - 0.04, y + 0.04, 2.58, 2.66, C.steel));
  }
  const on = (d: Desk, f: number, side: number): [number, number] => [d.x + Math.cos(d.h) * f, d.y + Math.cos(d.h) * side];
  desks.forEach((d, i) => {
    const [a, b] = on(d, 0.62, i % 2 ? 0.42 : -0.5), [e, f] = on(d, 0.8, -0.62);
    p.push(cylinder(a, b, 0.75, 0.84, 0.035, ["#e8571c", "#d8f01c", "#eceae4", "#7c6cf0"][i % 4], 0.04, 12));
    for (let k = 0; k <= (i * 3) % 4; k++) p.push(box(e - 0.15, e + 0.15, f - 0.105, f + 0.105, 0.795 + k * 0.012, 0.805 + k * 0.012, k % 2 ? "#e9e4da" : "#ffffff"));
    const [g, h] = on(d, 0.55, 0.98); p.push(cylinder(g - Math.cos(d.h) * 0.3, h, 0.02, 0.32, 0.11, INK, 0.14, 14));
  });
  p.push(...plant(U - 0.6, 0.6, 1.5, 0.2), ...plant(U - 0.6, V - 0.6, 1.5, 1.1), ...plant(cx, V * 0.51, 1.25, 2.2), ...plant(6.1, V - 0.6, 1.35, 0.7), ...plant(0.6, V - 0.6, 1.2, 1.7), ...plant(6.6, 0.55, 1.1, 2.9));
  const lamps = join((["admin", "supervisor"] as const).flatMap((role) => { const ys = desks.filter((d) => d.role === role && d.h === 0).map((d) => d.y - OFF); return [-0.75, 0.75].map((s) => box(cx + s - 0.03, cx + s + 0.03, Math.min(...ys) - 0.73, Math.max(...ys) + 0.73, 2.085, 2.1, "#ffffff")); }));
  return { solid: join(p), glass, lamps, table: { x: tx, y: ty }, tv: { x: 0.365, y: ty } };
}

/** Chemisier et jupe des employées. Le chemisier reste clair : la même teinte touche le blanc des yeux, sur la même image. */
const BLOUSES = [{ top: "#ffffff", skirt: "#17181d", belt: "#b0447f" }, { top: "#bcd3ee", skirt: "#262d42", belt: "#262d42" }, { top: "#f3d3cf", skirt: "#3a3034", belt: "#3a3034" }, { top: "#cfe6d6", skirt: "#2b3a38", belt: "#2b3a38" }];
function blouses(base: T.MeshStandardMaterial) {
  const src = base.map!.image as CanvasImageSource & { width: number }, rgb = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  return BLOUSES.map((k) => {
    const n = src.width, e = document.createElement("canvas"); e.width = e.height = n; const c = e.getContext("2d", { willReadFrequently: true })!; c.drawImage(src, 0, 0);
    const im = c.getImageData(0, 0, n, n), d = im.data, top = rgb(k.top), belt = rgb(k.belt);
    for (let i = 0; i < d.length; i += 4) {
      const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
      if (lo > 110 && hi - lo < 30) for (let j = 0; j < 3; j++) d[i + j] = (d[i + j] * top[j]) / 255;
      else if (d[i] > 90 && d[i + 2] > d[i + 1] * 1.3 && d[i + 2] > 60) for (let j = 0; j < 3; j++) d[i + j] = (belt[j] * hi) / 190;
    }
    c.putImageData(im, 0, 0); c.fillStyle = k.skirt; c.fillRect(0, n * 0.583, n * 0.408, n * 0.35);
    const t = new T.CanvasTexture(e); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; const m = base.clone(); m.map = t; return m;
  });
}

/** Tenues : l'employé du modèle, avec une autre chemise, un autre pantalon, d'autres cheveux, avec ou sans lunettes. L'image réunit ses textures, voir CREDITS.md. */
const LOOKS = [
  { shirt: null, trousers: null, hair: "#1c1714", glasses: true }, { shirt: "#e9edf2", trousers: "#48506a", hair: "#5a3d27", glasses: false }, { shirt: "#8a3f4d", trousers: null, hair: "#7d7a76", glasses: true },
  { shirt: "#3f7f78", trousers: "#5d5346", hair: "#2a2320", glasses: false },
];
function outfits(base: T.MeshStandardMaterial) {
  const src = base.map!.image as CanvasImageSource & { width: number };
  return LOOKS.map((k) => {
    const n = src.width, e = document.createElement("canvas"); e.width = e.height = n; const c = e.getContext("2d")!, u = n / 1024; c.drawImage(src, 0, 0);
    const dye = (color: string, x: number, y: number, s: number, light: number) => { // la couleur change, les plis du tissu restent
      c.save(); c.beginPath(); c.rect(x * u, y * u, s * u, s * u); c.clip(); c.globalCompositeOperation = "color"; c.fillStyle = color; c.fillRect(x * u, y * u, s * u, s * u);
      if (light) { c.globalCompositeOperation = "color-dodge"; c.fillStyle = `rgb(${light} ${light} ${light})`; c.fillRect(x * u, y * u, s * u, s * u); } c.restore();
    };
    if (k.shirt) dye(k.shirt, 0, 0, 512, k.shirt === "#e9edf2" ? 110 : 0);
    if (k.trousers) dye(k.trousers, 0, 512, 512, 70);
    c.fillStyle = k.hair; c.fillRect(512 * u, 768 * u, 128 * u, 128 * u);
    if (!k.glasses) c.clearRect(640 * u, 768 * u, 128 * u, 128 * u);
    const t = new T.CanvasTexture(e); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    const m = base.clone(); m.map = t; m.alphaTest = 0.5; return m;
  });
}

export interface Office { group: T.Group; update: (act: ActId, t: number) => void; dispose: () => void; /** Personnes présentes, par équipe. */ hands: Record<ActId, number> }

export function office(l: Layout, models: Models): Office {
  const m = l.mezzanine, U = m.x1 - m.x0, V = m.y1 - m.y0, group = new T.Group(), desks = deskPlan(l), f = fittings(U, V, desks), images = screens();
  group.position.set(m.x0, m.z, -m.y0);
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.04 }), pane = new T.MeshStandardMaterial({ color: "#d6e6f5", transparent: true, opacity: 0.2, roughness: 0.1, depthWrite: false });
  const glow = new T.MeshBasicMaterial({ color: "#fffbea" }), lit = images.map((map) => new T.MeshBasicMaterial({ map, side: T.DoubleSide }));
  const add = (g: T.BufferGeometry, mat: T.Material, shadow = true) => { const q = new T.Mesh(g, mat); q.castShadow = q.receiveShadow = shadow; group.add(q); return q; };
  add(f.solid, paint); add(f.glass, pane, false); add(f.lamps, glow, false);

  // mobilier du modèle : une seule géométrie par pièce, posée autant de fois que nécessaire
  const sets: T.InstancedMesh[] = [], m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3(1, 1, 1);
  const place = (name: string, spots: Spot[], mat: T.Material = paint) => {
    if (!spots.length) return;
    const s = new T.InstancedMesh(piece(models.office, name).geometry, mat, spots.length);
    spots.forEach((p, i) => s.setMatrixAt(i, m4.compose(new T.Vector3(p.x, p.z ?? 0, -p.y), q.setFromAxisAngle(up, p.h), one)));
    s.computeBoundingSphere(); s.castShadow = mat === paint; s.receiveShadow = true; sets.push(s); group.add(s);
  };
  for (const name of ["desk", "monitor", "keyboard", "tower"]) place(name, desks);
  place("phone", desks.filter((_, i) => i % 3 !== 1)); place("statue", desks.slice(-1));
  images.forEach((_, k) => place("screen", desks.filter((_, i) => (i * 2 + 1) % images.length === k), lit[k]));

  // l'effectif du plan, chaque personne une seule fois : une équipe le matin, l'autre l'après-midi. Un superviseur est à son bureau, l'autre regarde les quais.
  const admin = desks.filter((d) => d.role === "admin").slice(0, l.staff.admin), boss = desks.filter((d) => d.role === "supervisor"), shift = Math.ceil(l.staff.supervisors / 2);
  const busy: Record<ActId, Desk[]> = { morning: boss.slice(0, shift), afternoon: boss.slice(shift, l.staff.supervisors) };
  const men = outfits(piece(models.clerk, "clerk").material), women = blouses(piece(models.clerkWoman, "lady").material), man = crew(models.clerk, 1.76), woman = crew(models.clerkWoman, 1.7), shade = new T.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.28, depthWrite: false }), flat = new T.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2);
  const people: { p: Person; n: number; act: ActId; lady: boolean }[] = [];
  const hire = (stance: Stance, s: Spot, lady: boolean, act: ActId) => {
    const n = people.length, look = people.filter((w) => w.lady === lady).length, skins = lady ? women : men, p = (lady ? woman : man)(stance); p.body.position.set(s.x, s.z ?? 0, -s.y); p.body.rotation.y = s.h; p.body.traverse((o) => { if ((o as T.Mesh).isMesh) (o as T.Mesh).material = skins[look % skins.length]; });
    if (stance === "stand") { const d = new T.Mesh(flat, shade); d.position.y = 0.03; p.body.add(d); }
    group.add(p.body); people.push({ p, n, act, lady });
  };
  const seat = (d: Desk): Spot => ({ x: d.x + Math.cos(d.h) * 0.14, y: d.y, h: d.h, z: 0.5 });
  admin.forEach((d, i) => hire("desk", seat(d), i % 2 === 0, i < Math.ceil(admin.length / 2) ? "morning" : "afternoon"));
  for (const act of ["morning", "afternoon"] as const) busy[act].forEach((d, i) => {
    const lady = (i + (act === "morning" ? 1 : 0)) % 2 === 0;
    if (i === busy[act].length - 1 && busy[act].length > 1) hire("stand", { x: U - 0.75, y: V * (act === "morning" ? 0.5 : 0.62), h: act === "morning" ? -0.25 : 0.3, z: 0.02 }, lady, act);
    else hire("desk", seat(d), lady, act);
  });
  // un siège vide est un peu tourné et reculé. Autour de la table de réunion, six sièges.
  const away = desks.filter((d) => !admin.includes(d) && d !== busy.morning[0] && d !== busy.afternoon[0]).map((d, i): Spot => ({ x: d.x - Math.cos(d.h) * 0.12, y: d.y, h: d.h + (i % 2 ? 0.5 : -0.6) }));
  const used = desks.filter((d) => admin.includes(d) || d === busy.morning[0] || d === busy.afternoon[0]);
  place("chair", [...used.map((d): Spot => ({ x: d.x + Math.cos(d.h) * 0.08, y: d.y, h: d.h })), ...away, ...[-0.98, 0, 0.98].flatMap((d, i): Spot[] => [{ x: f.table.x + d, y: f.table.y - 1.0, h: Math.PI / 2 + (i - 1) * 0.12, z: 0.03 }, { x: f.table.x + d, y: f.table.y + 1.0, h: -Math.PI / 2 + (i - 1) * 0.15, z: 0.03 }])]);
  const tv = new T.PlaneGeometry(1.62, 0.92); { const uv = tv.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); }
  const wall = add(tv, lit[1], false); wall.position.set(f.tv.x, 1.52, -f.tv.y); wall.rotation.y = Math.PI / 2;

  const hands = (act: ActId) => people.filter((w) => w.act === act).length;
  return {
    group, hands: { morning: hands("morning"), afternoon: hands("afternoon") },
    update: (act, t) => {
      for (const w of people) {
        w.p.body.visible = w.act === act; if (!w.p.body.visible) continue;
        w.p.live(t + w.n * 7.3);
      }
    },
    dispose: () => {
      for (const g of [f.solid, f.glass, f.lamps, tv, flat]) g.dispose();
      for (const x of [paint, pane, glow, shade, ...lit, ...men, ...women]) x.dispose();
      for (const x of [...images, ...[...men, ...women].map((s) => s.map!)]) x.dispose();
      sets.forEach((s) => s.dispose()); people.forEach((w) => w.p.dispose());
    },
  };
}
