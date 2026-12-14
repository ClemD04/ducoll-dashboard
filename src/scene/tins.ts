import * as T from "three";
import { dice, paint } from "./paint";

/**
 * Les palettes de canettes du stockage de masse. La boisson et ses marques sont inventées.
 * Une palette porte 12 couches de barquettes filmées de 6 × 4 canettes de 33 cl : 18 canettes en longueur, 12 en largeur.
 * Le relief des canettes vient d'une carte de normales : elles accrochent la lumière sans ajouter de triangles.
 */
interface Brand { name: string; base: string; dark: string; accent: string; tray: string }
export const BRANDS: Brand[] = [
  { name: "Brizelle", base: "#1c94a6", dark: "#0b4b58", accent: "#d9f5f4", tray: "#b98f5e" },
  { name: "Zestalo", base: "#e2762a", dark: "#8f3a10", accent: "#ffe08a", tray: "#b98f5e" },
  { name: "Pomeline", base: "#b5304f", dark: "#5f1126", accent: "#ffd3dc", tray: "#c2a074" },
  { name: "Verdiko", base: "#4c9a45", dark: "#1d4f22", accent: "#eef7c4", tray: "#b98f5e" },
  { name: "Nokturn", base: "#2b3563", dark: "#111734", accent: "#d8b45c", tray: "#a78156" },
];
/** Un couloir ne tient qu'un lot, donc une marque. Les couloirs que la scène remplit prennent la marque des palettes en mouvement. */
export const brandOf = (tone: number) => (tone < 0 ? 0 : Math.floor(tone * 997) % BRANDS.length);

const CAN = 64, LAYER = 124, TRAY = 6, LAYERS = 4;
const each = (c: CanvasRenderingContext2D, trays: number, draw: (x: number, y: number, n: number) => void) => { for (let j = 0; j < LAYERS; j++) for (let i = 0; i < trays * TRAY; i++) { c.save(); draw(i * CAN, j * LAYER, j * 31 + i); c.restore(); } };
const LIP = 24, TOP = 15;

/** Le flanc : deux barquettes de large sur quatre couches. */
const front = (b: Brand, seed: number) => paint(CAN * TRAY * 2, LAYER * LAYERS, (c) => {
  const r = dice(seed), W = CAN * TRAY * 2, H = LAYER * LAYERS;
  c.fillStyle = "#14181b"; c.fillRect(0, 0, W, H);
  each(c, 2, (x, y, n) => {
    // corps : couleur de la marque, liseré et nom écrit le long de la canette
    const top = y + TOP, h = LAYER - TOP;
    const g = c.createLinearGradient(x, 0, x + CAN, 0); g.addColorStop(0, b.dark); g.addColorStop(0.2, b.base); g.addColorStop(0.8, b.base); g.addColorStop(1, b.dark);
    c.fillStyle = g; c.fillRect(x + 1, top, CAN - 2, h);
    c.fillStyle = b.accent; c.globalAlpha = 0.9; c.fillRect(x + 2, top + 7, CAN - 4, 3); c.globalAlpha = 1;
    // chaque canette est tournée un peu différemment dans sa barquette
    const turn = [0, 0.3, -0.24, 0.12, -0.34, 0.2][(n * 7 + 3) % 6], cx = x + CAN / 2 + Math.sin(turn) * 26;
    c.translate(cx, top + 45); c.scale(Math.cos(turn), 1);
    // une vague sombre en bas, le nom en clair, une pastille au-dessus
    c.fillStyle = b.dark; c.globalAlpha = 0.55; c.beginPath(); c.moveTo(-30, 14); c.quadraticCurveTo(-8, 34, 30, 2); c.lineTo(30, 44); c.lineTo(-30, 44); c.fill(); c.globalAlpha = 1;
    c.rotate(-Math.PI / 2); c.fillStyle = b.accent; c.font = "italic 800 17px 'Helvetica Neue', Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(b.name, 2, 3, 62);
    c.globalAlpha = 0.8; c.beginPath(); c.arc(20, -13, 4, 0, 7); c.fill();
  });
  each(c, 2, (x, y) => {
    // col en aluminium, puis le bord du couvercle
    c.fillStyle = "#8d979d"; c.beginPath(); c.moveTo(x + 1, y + TOP + 3); c.lineTo(x + 8, y + 5); c.lineTo(x + CAN - 8, y + 5); c.lineTo(x + CAN - 1, y + TOP + 3); c.fill();
    c.fillStyle = "#dfe5e8"; c.fillRect(x + 7, y + 2, CAN - 14, 4);
  });
  for (let j = 0; j < LAYERS; j++) for (let i = 0; i < 2; i++) {
    // rebord de la barquette en carton, imprimé, avec un jour entre deux barquettes
    const x = i * CAN * TRAY, y = (j + 1) * LAYER - LIP, w = CAN * TRAY;
    c.fillStyle = b.tray; c.fillRect(x + 2, y, w - 4, LIP); c.fillStyle = "rgb(255 255 255 / .25)"; c.fillRect(x + 2, y, w - 4, 2); c.fillStyle = "rgb(0 0 0 / .35)"; c.fillRect(x, y + LIP - 2, w, 2); c.fillRect(x - 1, y - LAYER + LIP, 3, LAYER);
    c.fillStyle = b.dark; c.font = "700 13px 'Helvetica Neue', Arial, sans-serif"; c.textBaseline = "middle"; c.fillText(b.name, x + 24, y + 12); c.fillText("24 x 33 cl", x + w - 96, y + 12);
  }
  // le film étirable : des reflets en biais et les tours qui se recouvrent
  c.fillStyle = "rgb(235 244 250 / .1)"; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 2; i++) { c.fillStyle = "rgb(255 255 255 / .07)"; c.fillRect(0, i * 248 + 60, W, 90); c.fillStyle = "rgb(255 255 255 / .22)"; c.fillRect(0, i * 248 + 60, W, 2); }
  for (let i = 0; i < 34; i++) { const x = r() * W, y = r() * H, d = 40 + r() * 150; c.strokeStyle = `rgb(255 255 255 / ${0.06 + r() * 0.16})`; c.lineWidth = 1 + r() * 2; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + d / 2, y + (r() - 0.5) * 26, x + d, y + (r() - 0.5) * 40); c.stroke(); }
});
const rgb = (x: number, y: number) => `rgb(${Math.round(127.5 + 127.5 * x)} ${Math.round(127.5 + 127.5 * y)} ${Math.round(127.5 + 127.5 * Math.sqrt(Math.max(0, 1 - x * x - y * y)))})`;
/** Relief du flanc : des cylindres, un col qui rentre, une barquette plate. */
const frontRelief = () => paint(CAN * TRAY * 2, LAYER * LAYERS, (c) => {
  each(c, 2, (x, y) => {
    const strip = (y0: number, h: number, up: number) => { for (let k = 0; k < CAN; k += 2) { const n = ((k + 1) / CAN) * 2 - 1; c.fillStyle = rgb(n * 0.86, up); c.fillRect(x + k, y0, 2, h); } };
    strip(y, TOP + 3, 0.42); strip(y + TOP + 3, LAYER - TOP - 3, 0);
  });
  for (let j = 0; j < LAYERS; j++) { c.fillStyle = rgb(0, 0); c.fillRect(0, (j + 1) * LAYER - LIP, CAN * TRAY * 2, LIP); c.fillStyle = rgb(0, 0.5); c.fillRect(0, (j + 1) * LAYER - LIP, CAN * TRAY * 2, 2); }
}, true);
/** Le dessus : une barquette de 6 × 4 couvercles. */
const lids = () => paint(CAN * 6, CAN * 4, (c) => {
  c.fillStyle = "#23282b"; c.fillRect(0, 0, CAN * 6, CAN * 4);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
    c.save(); c.translate((i + 0.5) * CAN, (j + 0.5) * CAN);
    const ring = (q: number, s: string) => { c.fillStyle = s; c.beginPath(); c.arc(0, 0, q, 0, 7); c.fill(); };
    ring(30, "#7d878c"); ring(28, "#dfe4e6"); ring(24, "#8f999e"); ring(22, "#bcc5c9"); c.rotate((i * 7 + j * 5) * 0.9);
    c.fillStyle = "#8b959a"; c.beginPath(); c.ellipse(0, -10, 7, 9, 0, 0, 7); c.fill(); c.fillStyle = "#e6eaec"; c.beginPath(); c.ellipse(0, 4, 6, 10, 0, 0, 7); c.fill(); c.fillStyle = "#98a2a7"; c.beginPath(); c.ellipse(0, 8, 3, 4, 0, 0, 7); c.fill();
    c.restore();
  }
  c.strokeStyle = "#b98f5e"; c.lineWidth = 5; c.strokeRect(0, 0, CAN * 6, CAN * 4);
  c.fillStyle = "rgb(235 244 250 / .16)"; c.fillRect(0, 0, CAN * 6, CAN * 4);
});

/** Le bloc de canettes : un cube unité, deux matières (flancs, puis dessus et dessous). L'axe x porte la longueur de la palette. */
export function crate() {
  const g = new T.BoxGeometry(1, 1, 1), uv = g.getAttribute("uv") as T.BufferAttribute, q = g.index!, n: number[] = [];
  // faces du cube, dans l'ordre : ±x (largeur, 2 barquettes), ±y, ±z (longueur, 3 barquettes)
  const times = [[1, 3], [1, 3], [3, 3], [3, 3], [1.5, 3], [1.5, 3]];
  times.forEach(([a, b], f) => { for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b); });
  for (const f of [0, 1, 4, 5, 2, 3]) for (let i = 0; i < 6; i++) n.push(q.getX(f * 6 + i));
  g.setIndex(n); g.clearGroups(); g.addGroup(0, 24, 0); g.addGroup(24, 12, 1);
  return g;
}

let shared: { relief: T.Texture; top: T.MeshStandardMaterial; sides: T.MeshStandardMaterial[] } | null = null;
/** Matières partagées par le stock et par les palettes en mouvement, créées une fois. */
export function tinSkin(brand: number): T.MeshStandardMaterial[] {
  if (!shared) {
    const relief = frontRelief();
    shared = { relief, top: new T.MeshStandardMaterial({ map: lids(), roughness: 0.4, metalness: 0.25 }), sides: BRANDS.map((b, i) => new T.MeshStandardMaterial({ map: front(b, 17 + i * 13), normalMap: relief, roughness: 0.34, metalness: 0.12 })) };
  }
  return [shared.sides[brand], shared.top];
}

/** L'étiquette de palette, collée sur le film côté allée. */
export const label = () => new T.MeshStandardMaterial({ roughness: 0.7, map: paint(128, 92, (c) => {
  c.fillStyle = "#f7f6f1"; c.fillRect(0, 0, 128, 92); c.fillStyle = "#1b1d21"; c.font = "800 17px 'Helvetica Neue', Arial, sans-serif"; c.fillText("LOT", 8, 22); c.fillRect(52, 9, 66, 5); c.fillRect(52, 18, 44, 4);
  const r = dice(5); for (let x = 8; x < 118; ) { const w = 1 + Math.floor(r() * 3); c.fillRect(x, 34, w, 40); x += w + 1 + Math.floor(r() * 3); } c.fillRect(8, 79, 70, 4);
}) });

/** Les numéros de couloir peints au sol, sur une seule bande. Lus depuis l'est, ils vont de gauche à droite ; depuis l'ouest, de droite à gauche. */
export const laneNumbers = (n: number, back: boolean) => paint(48 * n, 40, (c) => {
  c.fillStyle = "#eaf7f8"; c.font = "800 27px 'Helvetica Neue', Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
  for (let i = 0; i < n; i++) c.fillText(String(back ? n - i : i + 1), 48 * (i + 0.5), 21);
});
