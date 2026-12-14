import * as T from "three";
import { dice, paint } from "./paint";
import { tint, type Part } from "./parts";

/**
 * Les couleurs des remorques et des conteneurs. Tous les transporteurs sont inventés : nom, couleurs et logo.
 * Une seule image réunit les flancs. À droite de chaque flanc, une bande unie sert au toit et à l'avant ;
 * tout à droite de l'image, une bande blanche laisse leur propre couleur aux autres pièces.
 */
type Ink = CanvasRenderingContext2D;
interface Livery { name: string; base: string; ink: string; accent: string; cab: string; font: string; mark: (c: Ink, a: string, b: string) => void; trim: "band" | "wave" | "slant" | "ghost"; ribs?: boolean }

const dot = (c: Ink, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const poly = (c: Ink, ...p: number[]) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
const around = (c: Ink, n: number, f: (i: number) => void) => { for (let i = 0; i < n; i++) { c.save(); c.rotate((i * 2 * Math.PI) / n); f(i); c.restore(); } };
const SANS = "'Helvetica Neue', Arial, sans-serif", SERIF = "Georgia, 'Times New Roman', serif", ROUND = "'Trebuchet MS', Verdana, sans-serif";

/** Les logos tiennent dans un cercle de rayon 1. `a` est la couleur principale, `b` l'accent. */
const LONG: Livery[] = [
  // montagnes
  { name: "Norvane", base: "#1f4a86", ink: "#ffffff", accent: "#7fc4ee", cab: "#2f4a7a", font: `italic 800 100px ${SANS}`, trim: "slant", mark: (c, a, b) => { c.fillStyle = b; poly(c, -0.2, 0.75, 0.42, -0.45, 1.05, 0.75); c.fillStyle = a; poly(c, -1.05, 0.75, -0.3, -0.85, 0.45, 0.75); } },
  // oiseau
  { name: "kestrio", base: "#d9622b", ink: "#fff4e8", accent: "#5b1d10", cab: "#a8431c", font: `700 100px ${ROUND}`, trim: "wave", mark: (c, a, b) => { c.fillStyle = a; c.beginPath(); c.moveTo(-1, -0.5); c.quadraticCurveTo(-0.1, -0.6, 0.1, 0.1); c.quadraticCurveTo(0.4, -0.7, 1.05, -0.75); c.quadraticCurveTo(0.8, 0.5, 0, 0.8); c.quadraticCurveTo(-0.3, 0, -1, -0.5); c.fill(); c.fillStyle = b; dot(c, 0.72, -0.52, 0.08); } },
  // soleil
  { name: "TALVERIA", base: "#7d1f33", ink: "#f6e3c5", accent: "#e8a53a", cab: "#8e1f2c", font: `700 92px ${SERIF}`, trim: "band", mark: (c, a, b) => { c.fillStyle = b; around(c, 12, () => poly(c, -0.09, -0.62, 0, -1.02, 0.09, -0.62)); c.fillStyle = a; dot(c, 0, 0, 0.5); } },
  // feuille
  { name: "Brumelle", base: "#1c6652", ink: "#f0f7ee", accent: "#9ed36a", cab: "#1f5a4c", font: `italic 700 100px ${SERIF}`, trim: "ghost", mark: (c, a, b) => { c.fillStyle = b; c.beginPath(); c.moveTo(-0.8, 0.8); c.quadraticCurveTo(-0.9, -0.9, 0.95, -0.9); c.quadraticCurveTo(0.9, 0.8, -0.8, 0.8); c.fill(); c.strokeStyle = a; c.lineWidth = 0.1; c.beginPath(); c.moveTo(-0.9, 0.95); c.quadraticCurveTo(-0.3, 0, 0.6, -0.55); c.stroke(); } },
  // vagues
  { name: "Ondaluz", base: "#1f88ad", ink: "#ffffff", accent: "#0c3f5c", cab: "#1b5f7d", font: `800 100px ${SANS}`, trim: "wave", mark: (c, a, b) => { c.lineWidth = 0.24; c.lineCap = "round"; [-0.5, 0, 0.5].forEach((y, i) => { c.strokeStyle = i === 1 ? b : a; c.beginPath(); c.moveTo(-0.9, y); c.bezierCurveTo(-0.45, y - 0.55, -0.35, y + 0.55, 0.05, y); c.bezierCurveTo(0.4, y - 0.5, 0.5, y + 0.45, 0.92, y - 0.1); c.stroke(); }); } },
  // alvéoles
  { name: "PIKARDO", base: "#e2ad1c", ink: "#26221a", accent: "#ffffff", cab: "#2b2f38", font: `900 96px ${SANS}`, trim: "slant", mark: (c, a, b) => { [[0, -0.52], [-0.45, 0.26], [0.45, 0.26]].forEach(([x, y], i) => { c.fillStyle = i ? a : b; c.save(); c.translate(x, y); poly(c, ...[0, 1, 2, 3, 4, 5].flatMap((k) => [Math.sin((k * Math.PI) / 3) * 0.47, Math.cos((k * Math.PI) / 3) * 0.47])); c.restore(); }); } },
  // moulin
  { name: "Molinette", base: "#56398c", ink: "#f4efff", accent: "#f2a7c6", cab: "#45307a", font: `600 100px ${ROUND}`, trim: "ghost", mark: (c, a, b) => { around(c, 4, (i) => { c.fillStyle = i % 2 ? a : b; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -1); c.quadraticCurveTo(0.75, -0.85, 0.45, -0.2); c.closePath(); c.fill(); }); } },
  // cube
  { name: "graniko", base: "#343c48", ink: "#e9edf2", accent: "#c3e04a", cab: "#3d4a52", font: `800 104px ${SANS}`, trim: "band", mark: (c, a, b) => { c.fillStyle = b; poly(c, 0, -1, 0.87, -0.5, 0, 0, -0.87, -0.5); c.fillStyle = a; poly(c, -0.87, -0.38, -0.07, 0.08, -0.07, 1, -0.87, 0.54); c.globalAlpha *= 0.6; poly(c, 0.87, -0.38, 0.07, 0.08, 0.07, 1, 0.87, 0.54); } },
  // conteneur rouge : rose des vents
  { name: "MERIDOR", base: "#a13b2b", ink: "#ffffff", accent: "#f3c9a0", cab: "#7a2a1f", font: `900 104px ${SANS}`, trim: "ghost", ribs: true, mark: (c, a, b) => { around(c, 4, () => { c.fillStyle = a; poly(c, 0, -1, 0.2, -0.2, 0, 0); c.fillStyle = b; poly(c, 0, -1, -0.2, -0.2, 0, 0); }); c.strokeStyle = a; c.lineWidth = 0.09; c.beginPath(); c.arc(0, 0, 0.62, 0, 7); c.stroke(); } },
  // conteneur bleu : navire
  { name: "POLVARA LINE", base: "#1d5a78", ink: "#fdf6e4", accent: "#f0b43c", cab: "#d1932a", font: `800 88px ${SANS}`, trim: "band", ribs: true, mark: (c, a, b) => { c.fillStyle = a; poly(c, -1, 0.2, 1, 0.2, 0.65, 0.8, -0.7, 0.8); c.fillStyle = b; c.fillRect(-0.62, -0.25, 0.36, 0.36); c.fillRect(-0.2, -0.25, 0.36, 0.36); c.fillRect(-0.2, -0.68, 0.36, 0.36); c.fillStyle = a; c.fillRect(0.34, -0.6, 0.3, 0.72); } },
];
const SHORT: Livery[] = [
  // tranche de citron
  { name: "Citrella", base: "#5f9e2f", ink: "#ffffff", accent: "#ffe45c", cab: "", font: `800 100px ${ROUND}`, trim: "wave", mark: (c, a, b) => { c.fillStyle = a; dot(c, 0, 0, 1); c.fillStyle = b; around(c, 8, () => poly(c, 0, -0.1, 0.28, -0.72, 0, -0.84, -0.28, -0.72)); } },
  // toupie
  { name: "Pivotin", base: "#b93062", ink: "#fff1f5", accent: "#ffc04d", cab: "", font: `italic 800 100px ${SANS}`, trim: "slant", mark: (c, a, b) => { c.fillStyle = a; poly(c, -0.95, -0.3, 0.95, -0.3, 0, 1); c.fillStyle = b; c.fillRect(-0.95, -0.46, 1.9, 0.3); c.fillStyle = a; c.fillRect(-0.12, -1, 0.24, 0.55); } },
];

/** Une case de l'image : le flanc, puis le point de couleur unie. Les valeurs sont des coordonnées de texture. */
export interface Cell { u0: number; u1: number; v0: number; v1: number; ratio: number; base: [number, number] }
const H = 256, PLAIN = 32, W = 1280 + 2 * PLAIN, ROWS = LONG.length + 1, TALL = ROWS * H, SMALL = 540;
const cell = (x: number, row: number, w: number): Cell => ({ u0: x / W, u1: (x + w) / W, v0: 1 - ((row + 1) * H) / TALL, v1: 1 - (row * H) / TALL, ratio: w / H, base: [(x + w + PLAIN / 2) / W, 1 - ((row + 0.5) * H) / TALL] });
const WHITE: [number, number] = [1 - PLAIN / 2 / W, 0.5 / ROWS];
/** Semi-remorques, conteneurs et petits porteurs. */
export const VANS = LONG.flatMap((l, i) => (l.ribs ? [] : [{ cell: cell(0, i, 1280), cab: l.cab }]));
export const CONTAINERS = LONG.flatMap((l, i) => (l.ribs ? [{ cell: cell(0, i, 1280), cab: l.cab }] : []));
export const SMALLS = SHORT.map((_, i) => cell(i * (SMALL + 2 * PLAIN), LONG.length, SMALL));

function side(c: Ink, l: Livery, w: number, seed: number) {
  const r = dice(seed), big = w > 800;
  c.save(); c.beginPath(); c.rect(0, 0, w, H); c.clip();
  c.fillStyle = l.base; c.fillRect(0, 0, w, H);
  const logo = (x: number, y: number, s: number) => { c.save(); c.translate(x, y); c.scale(s, s); l.mark(c, l.ink, l.accent); c.restore(); };
  // l'habillage, derrière le logo
  c.fillStyle = l.accent;
  if (l.trim === "band") { c.fillRect(0, H - 46, w, 14); c.globalAlpha = 0.5; c.fillRect(0, H - 26, w, 6); }
  if (l.trim === "wave") { c.beginPath(); c.moveTo(0, H); c.lineTo(0, H * 0.72); c.bezierCurveTo(w * 0.3, H * 1.05, w * 0.6, H * 0.95, w, H * 0.5); c.lineTo(w, H); c.fill(); }
  if (l.trim === "slant") for (const [x, t] of [[0.9, 0.05], [0.97, 0.02]]) { const a = w * (big ? x : x + 0.1), d = w * t; c.beginPath(); c.moveTo(a, 0); c.lineTo(a + d, 0); c.lineTo(a + d - 90, H); c.lineTo(a - 90, H); c.fill(); }
  if (l.trim === "ghost") { c.globalAlpha = 0.16; logo(w * 0.86, H * 0.55, H * 0.72); }
  c.globalAlpha = 1;
  // le logo et le nom, ensemble au milieu
  c.font = l.font; c.textBaseline = "middle";
  const room = w * 0.72, m = big ? 66 : 44, gap = big ? 34 : 18, fit = Math.min(1.15, (room - 2 * m - gap) / c.measureText(l.name).width), wide = 2 * m + gap + c.measureText(l.name).width * fit, x = (w - wide) / 2, y = H * 0.46;
  logo(x + m, y, m); c.save(); c.translate(x + 2 * m + gap, y + 4); c.scale(fit, fit); c.fillStyle = l.ink; c.fillText(l.name, 0, 0); c.restore();
  // la tôle : nervures d'un conteneur, ou joints entre les panneaux d'un fourgon
  if (l.ribs) for (let k = 0, s = 24; k * s < w; k++) { const g = c.createLinearGradient(k * s, 0, (k + 1) * s, 0); g.addColorStop(0, "rgb(0 0 0 / .34)"); g.addColorStop(0.22, "rgb(0 0 0 / .05)"); g.addColorStop(0.5, "rgb(255 255 255 / .16)"); g.addColorStop(0.72, "rgb(255 255 255 / .04)"); g.addColorStop(1, "rgb(0 0 0 / .34)"); c.fillStyle = g; c.fillRect(k * s, 12, s, H - 24); }
  else for (let k = 1; k < w / 100; k++) { c.fillStyle = "rgb(0 0 0 / .16)"; c.fillRect(k * 100, 0, 1.5, H); c.fillStyle = "rgb(255 255 255 / .12)"; c.fillRect(k * 100 + 1.5, 0, 1.5, H); }
  if (l.ribs) { c.fillStyle = "rgb(0 0 0 / .22)"; c.fillRect(0, 10, w, 3); c.fillRect(0, H - 13, w, 3); }
  // un peu d'usure : coulures et poussière en bas
  for (let k = 0; k < w / 28; k++) { const px = r() * w, h = 20 + r() * 110; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `rgb(20 18 16 / ${0.05 + r() * 0.09})`); g.addColorStop(1, "rgb(20 18 16 / 0)"); c.fillStyle = g; c.fillRect(px, 0, 1 + r() * 3, h); }
  const dirt = c.createLinearGradient(0, H * 0.7, 0, H); dirt.addColorStop(0, "rgb(60 52 42 / 0)"); dirt.addColorStop(1, "rgb(60 52 42 / .3)"); c.fillStyle = dirt; c.fillRect(0, 0, w, H);
  c.restore();
}

let skin: { paint: T.MeshStandardMaterial; far: T.MeshStandardMaterial } | null = null;
/** Matières partagées par toute la scène, créées une fois. `far` choisit le transporteur avec l'attribut `aRow` de chaque exemplaire. */
export function liveries() {
  if (skin) return skin;
  const map = paint(W, TALL, (c) => {
    c.fillStyle = "#ffffff"; c.fillRect(0, 0, W, TALL);
    const at = (l: Livery, x: number, row: number, w: number, seed: number) => { c.save(); c.translate(x, row * H); side(c, l, w, seed); c.fillStyle = l.base; c.fillRect(w, 0, PLAIN, H); c.restore(); };
    LONG.forEach((l, i) => at(l, 0, i, 1280, 31 + i * 7)); SHORT.forEach((l, i) => at(l, i * (SMALL + 2 * PLAIN), LONG.length, SMALL, 131 + i * 7));
  });
  const o = { map, vertexColors: true, roughness: 0.5, metalness: 0.08 }, far = new T.MeshStandardMaterial({ ...o, roughness: 0.7 });
  far.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "attribute float aRow;\n#include <common>").replace("#include <uv_vertex>", `#include <uv_vertex>\n vMapUv.y -= aRow / ${ROWS}.0;`); };
  far.customProgramCacheKey = () => "livery-far";
  return (skin = { paint: new T.MeshStandardMaterial(o), far });
}

const pin = (p: Part, [u, v]: [number, number]) => { const n = p.getAttribute("position").count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) a.set([u, v], i * 2); return p.setAttribute("uv", new T.BufferAttribute(a, 2)); };
/** Une pièce qui garde sa couleur. */
export const own = (p: Part) => pin(p, WHITE);
/** Une pièce à la couleur du transporteur, multipliée par la sienne. */
export const body = (p: Part, c: Cell) => pin(p, c.base);

/**
 * L'habillage d'une caisse, posé juste devant ses parois : les deux flancs, le toit, l'avant et, au choix, l'arrière.
 * L'image garde ses proportions : on en rogne les bords. Le logo se lit dans le bon sens des deux côtés.
 */
export function shell(x0: number, x1: number, y0: number, y1: number, half: number, c: Cell, rear = false): Part {
  const r = (x1 - x0) / (y1 - y0), cu = Math.min(1, r / c.ratio), cv = Math.min(1, c.ratio / r);
  const u = [0, 1].map((t) => c.u0 + (c.u1 - c.u0) * (0.5 + (t - 0.5) * cu)), v = [0, 1].map((t) => c.v0 + (c.v1 - c.v0) * (0.5 + (t - 0.5) * cv)), side = [u[0], v[0], u[1], v[0], u[1], v[1], u[0], v[1]];
  return quads([
    { q: [[x0, y0, half], [x1, y0, half], [x1, y1, half], [x0, y1, half]], uv: side }, { q: [[x1, y0, -half], [x0, y0, -half], [x0, y1, -half], [x1, y1, -half]], uv: side },
    { q: [[x0, y1, half], [x1, y1, half], [x1, y1, -half], [x0, y1, -half]] }, { q: [[x1, y0, half], [x1, y0, -half], [x1, y1, -half], [x1, y1, half]] },
    ...(rear ? [{ q: [[x0, y0, -half], [x0, y0, half], [x0, y1, half], [x0, y1, -half]] }] : []),
  ], c.base);
}

/**
 * L'intérieur d'une caisse, vu depuis le quai : parois, plafond et fond, tournés vers l'intérieur, et le bord du cadre arrière.
 * Aucune face ne longe l'habillage : de loin, deux surfaces trop proches scintillent.
 */
export function lining(x0: number, x1: number, y0: number, y1: number, half: number, thick: number, color: string): Part {
  const h = half - thick, top = y1 - thick, end = x1 - thick;
  return tint(quads([
    { q: [[end, y0, h], [x0, y0, h], [x0, top, h], [end, top, h]] }, { q: [[x0, y0, -h], [end, y0, -h], [end, top, -h], [x0, top, -h]] },
    { q: [[x0, top, -h], [end, top, -h], [end, top, h], [x0, top, h]] }, { q: [[end, y0, -h], [end, y0, h], [end, top, h], [end, top, -h]] },
    { q: [[x0, y0, h], [x0, y0, half], [x0, y1, half], [x0, y1, h]] }, { q: [[x0, y0, -half], [x0, y0, -h], [x0, y1, -h], [x0, y1, -half]] }, { q: [[x0, top, -h], [x0, top, h], [x0, y1, h], [x0, y1, -h]] },
  ], WHITE), color);
}

/** Une caisse : longueur de x0 à x1, hauteur de y0 à y1, demi-largeur. */
export type Hull = [x0: number, x1: number, y0: number, y1: number, half: number];
/** Enlève d'un modèle ce que l'habillage recouvre. Les sommets restent partagés, seule la liste des triangles change. */
export function uncover(g: T.BufferGeometry, place: T.Matrix4, [x0, x1, y0, y1, half]: readonly [...Hull, boolean?]) {
  const a = g.getAttribute("position"), p = new T.Vector3(), keep: number[] = [], n = g.index?.count ?? a.count, cut = new T.BufferGeometry();
  const under = Array.from({ length: a.count }, (_, i) => { p.fromBufferAttribute(a, i).applyMatrix4(place); return p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1 && Math.abs(p.z) < half; });
  for (let i = 0; i < n; i += 3) { const t = [0, 1, 2].map((k) => g.index?.getX(i + k) ?? i + k); if (!t.every((k) => under[k])) keep.push(...t); }
  for (const k in g.attributes) cut.setAttribute(k, g.attributes[k]);
  return cut.setIndex(keep);
}

/** Des rectangles en deux triangles, sommets dans le sens direct vus de face. Sans `uv`, tous les points prennent `flat`. */
function quads(list: { q: number[][]; uv?: number[] }[], flat: [number, number]): Part {
  const p: number[] = [], n: number[] = [], uv: number[] = [], a = new T.Vector3(), b = new T.Vector3();
  for (const { q, uv: map } of list) {
    a.fromArray(q[1]).sub(b.fromArray(q[0])); const m = a.cross(new T.Vector3().fromArray(q[2]).sub(b)).normalize().toArray();
    for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...q[i]); n.push(...m); uv.push(...(map ? [map[2 * i], map[2 * i + 1]] : flat)); }
  }
  const g = new T.BufferGeometry();
  for (const [k, d, s] of [["position", p, 3], ["normal", n, 3], ["uv", uv, 2], ["color", new Array(p.length).fill(1), 3]] as [string, number[], number][]) g.setAttribute(k, new T.Float32BufferAttribute(d, s));
  return g;
}
