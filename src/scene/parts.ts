import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** Les briques de dessin des engins. Repère : x vers l'avant, y vers la gauche, z vers le haut, en mètres. */
export type Part = T.BufferGeometry;
export const C = { orange: "#e8571c", dark: "#1d2026", grey: "#5b616b", steel: "#9aa1ab", light: "#eceff3", glass: "#1a2a3d", tyre: "#101114", red: "#d0202b", vest: "#d8f01c", navy: "#22304c", skin: "#c98f6b", lamp: "#fff6d8" };
export function tint(g: T.BufferGeometry, color: string): Part {
  const f = g.index ? g.toNonIndexed() : g, c = new T.Color(color), n = f.getAttribute("position").count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  return f.setAttribute("color", new T.BufferAttribute(a, 3));
}
export const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: string, r = 0): Part =>
  tint((r ? new RoundedBoxGeometry(x1 - x0, z1 - z0, y1 - y0, 2, r) : new T.BoxGeometry(x1 - x0, z1 - z0, y1 - y0)).translate((x0 + x1) / 2, (z0 + z1) / 2, -(y0 + y1) / 2), c);
/** La même pièce à gauche et à droite. */
export const pair = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: string, r = 0) => [box(x0, x1, y0, y1, z0, z1, c, r), box(x0, x1, -y1, -y0, z0, z1, c, r)];
export const wheel = (x: number, y: number, z: number, r: number, w: number): Part[] => [
  tint(new T.CylinderGeometry(r, r, w, 20).rotateX(Math.PI / 2).translate(x, z, -y), C.tyre),
  tint(new T.CylinderGeometry(r * 0.52, r * 0.52, w + 0.02, 14).rotateX(Math.PI / 2).translate(x, z, -y), C.steel),
];
export const axle = (x: number, y: number, z: number, r: number, w: number) => [...wheel(x, y, z, r, w), ...wheel(x, -y, z, r, w)];
export const rod = (a: [number, number, number], b: [number, number, number], s: number, c: string): Part => {
  const p = new T.Vector3(a[0], a[2], -a[1]), q = new T.Vector3(b[0], b[2], -b[1]), d = q.clone().sub(p), n = d.length();
  return tint(new T.CylinderGeometry(s, s, n, 8).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), c);
};
/** Palette en bois : 5 planches, 3 traverses, 9 plots et 3 semelles. `l` est la longueur, vers l'avant. */
export const palletWood = (l: number, w: number, h: number, light = "#b58a5a", dark = "#8f6a41"): Part => {
  const t = 0.022, across = [-1, 0, 1].map((k) => k * (w / 2 - 0.05)), along = [-1, 0, 1].map((k) => k * (l / 2 - 0.0725)), gap = (w - 0.12) / 4;
  return join([
    ...Array.from({ length: 5 }, (_, i) => { const y = -w / 2 + 0.06 + i * gap; return box(-l / 2, l / 2, y - 0.06, y + 0.06, h - t, h, light); }),
    ...along.map((x) => box(x - 0.0725, x + 0.0725, -w / 2, w / 2, h - 2 * t, h - t, dark)),
    ...along.flatMap((x) => across.map((y) => box(x - 0.0725, x + 0.0725, y - 0.05, y + 0.05, t, h - 2 * t, dark))),
    ...across.map((y) => box(-l / 2, l / 2, y - 0.05, y + 0.05, 0, t, light)),
  ]);
};
export const join = (p: Part[]) => { const g = mergeGeometries(p)!; p.forEach((q) => q.dispose()); return g; };
