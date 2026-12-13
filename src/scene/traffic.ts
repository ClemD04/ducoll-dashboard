import * as T from "three";
import type { Layout } from "../data";
import { ROAD, YARD } from "./model";
import { piece, type Models } from "./models";
import { axle, box, C, join, pair, tint, type Part } from "./parts";

/**
 * La circulation sur la route publique, devant le site. C'est un décor : ni la route ni les véhicules ne viennent du JSON.
 * Les véhicules sont dessinés ici, sauf le poids lourd « semi », qui est le 64-truck entier.
 * Tous les véhicules d'une voie roulent à la même vitesse, donc aucun ne se rattrape.
 */
const SPEED = 13.5, AROUND = 190;
const LANES: { side: 1 | -1; list: string[] }[] = [
  { side: -1, list: ["suv white", "car red", "box blue", "van white", "wagon grey", "car navy", "suv black", "car silver", "bus white", "car blue", "semi", "pickup grey", "car white", "box white", "suv red", "van yellow", "car black", "wagon navy"] },
  { side: 1, list: ["car silver", "pickup red", "suv navy", "van grey", "semi", "car white", "wagon black", "bus blue", "suv silver", "car blue", "box white", "van white", "car red", "box grey", "suv white", "car navy", "wagon silver", "car grey"] },
];
/** Espaces entre deux véhicules, en mètres, répétés dans l'ordre. */
const GAPS = [11, 19, 14, 27, 9, 16, 22, 12, 31, 15, 10, 18];
const PAINT: Record<string, string> = { white: "#e6e8ea", silver: "#a4a9af", grey: "#5d636b", black: "#1b1d21", red: "#9c2128", blue: "#2c5c94", navy: "#1f2c47", yellow: "#e0aa1c" };

/** Un volume arrondi à partir d'un profil vu de côté (x, z) et d'une largeur. */
function slab(profile: [number, number][], width: number, color: string, bevel = 0.07): Part {
  const s = new T.Shape(profile.map(([x, z]) => new T.Vector2(x, z)));
  return tint(new T.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3 }).translate(0, 0, bevel - width / 2), color);
}
/** Phares, feux, pare-chocs et plaque. */
const lights = (front: number, back: number, w: number, z: number) => [
  ...pair(front - 0.05, front + 0.02, w / 2 - 0.42, w / 2 - 0.1, z, z + 0.13, C.lamp), ...pair(back - 0.02, back + 0.05, w / 2 - 0.3, w / 2 - 0.08, z + 0.05, z + 0.25, C.red),
  box(front - 0.06, front + 0.03, -w / 2 + 0.2, w / 2 - 0.2, 0.3, 0.45, C.dark), box(back - 0.03, back + 0.06, -w / 2 + 0.2, w / 2 - 0.2, 0.3, 0.45, C.dark),
];
/** Voitures : caisse, vitrage, toit. `roof` donne les abscisses du vitrage : bas arrière, haut arrière, haut avant, bas avant. */
function car(paint: string, long: number, w: number, belt: number, top: number, low: number, roof: [number, number, number, number], r: number): Part[] {
  const f = long / 2, [a, b, c, d] = roof, g = w - 0.26, lean = (z: number, x0: number, x1: number) => x0 + ((x1 - x0) * (z - belt)) / (top - belt);
  return [
    slab([[-f, low + 0.12], [-f + 0.1, low], [f - 0.12, low], [f, low + 0.15], [f - 0.02, belt - 0.22], [f - 0.35, belt - 0.12], [d + 0.1, belt], [a - 0.05, belt], [-f + 0.05, belt - 0.06]], w, paint),
    slab([[a, belt - 0.05], [b, top], [c, top], [d, belt - 0.05]], g, C.glass, 0.05),
    slab([[b - 0.04, top - 0.03], [b + 0.05, top + 0.04], [c - 0.1, top + 0.04], [c + 0.06, top - 0.03]], g + 0.02, paint, 0.03),
    // montant central et rétroviseurs
    ...pair(-0.12, 0, g / 2 - 0.03, g / 2 + 0.012, belt - 0.05, top, paint),
    ...pair(d - 0.5, d - 0.32, w / 2 - 0.04, w / 2 + 0.14, belt, belt + 0.13, paint, 0.02),
    ...pair(-0.14, -0.11, w / 2 - 0.01, w / 2 + 0.004, low + 0.1, belt - 0.06, C.dark),
    ...pair(lean(belt, a, b), lean(belt, d, c), w / 2 - 0.02, w / 2 + 0.003, belt - 0.1, belt - 0.07, C.dark),
    ...lights(f, -f, w, belt - 0.36), ...axle(f - 0.85, w / 2 - 0.1, r, r, 0.22), ...axle(-f + 0.82, w / 2 - 0.1, r, r, 0.22),
  ];
}
/** Fourgon et autocar : une caisse haute, un pare-brise et une bande vitrée. */
function tall(paint: string, long: number, w: number, top: number, nose: number, r: number, windows: [number, number][]): Part[] {
  const f = long / 2, z = top * 0.5, sill = top - (nose ? 0.95 : 1.35);
  return [
    slab([[-f, 0.35], [f, 0.35], [f, z * 0.95], [f - nose, z + 0.15], [f - nose - 0.45 * (nose ? 1 : 0.4), top], [-f, top]], w, paint, 0.09),
    slab([[f - nose + 0.01, z + 0.2], [f - nose + 0.04, z + 0.22], [f - nose - 0.4 * (nose ? 1 : 0.4) + 0.05, top - 0.16], [f - nose - 0.4 * (nose ? 1 : 0.4) - 0.02, top - 0.16]], w - 0.24, C.glass, 0.01),
    ...windows.flatMap(([x0, x1]) => pair(x0, x1, w / 2 - 0.02, w / 2 + 0.01, sill, top - 0.28, C.glass)),
    ...lights(f, -f, w, 0.62), ...axle(f - 1.05, w / 2 - 0.12, r, r, 0.26), ...axle(-f + (nose ? 1.1 : 2.6), w / 2 - 0.12, r, r, 0.26),
  ];
}
function draw(kind: string, paint: string): Part[] {
  if (kind === "suv") return car(paint, 4.75, 1.92, 1.1, 1.66, 0.32, [-2.2, -1.85, 0.35, 1.05], 0.38);
  if (kind === "wagon") return car(paint, 4.65, 1.82, 0.94, 1.42, 0.24, [-2.2, -1.8, 0.4, 1.15], 0.33);
  if (kind === "pickup") return [...car(paint, 5.3, 1.9, 1.1, 1.72, 0.4, [-0.6, -0.45, 0.65, 1.3], 0.4), box(-2.5, -0.7, -0.78, 0.78, 1.06, 1.115, C.dark)];
  if (kind === "van") return tall(paint, 5.6, 2.02, 2.45, 0.75, 0.36, [[0.75, 1.6]]);
  if (kind === "bus") return tall(paint, 12, 2.5, 3.2, 0, 0.5, Array.from({ length: 7 }, (_, i) => [-5.5 + i * 1.55, -4.05 + i * 1.55] as [number, number]));
  if (kind === "box") return [
    ...tall(paint, 2.1, 2.3, 2.6, 0.25, 0.46, []).slice(0, 2).map((g) => g.translate(3.1, 0, 0)), ...pair(2.75, 3.5, 1.13, 1.16, 1.55, 2.3, C.glass),
    box(-4.1, 1.85, -1.24, 1.24, 1, 3.45, C.light, 0.04), box(-4.1, 3.6, -0.5, 0.5, 0.55, 0.95, C.dark),
    ...lights(4.15, -4.1, 2.3, 0.62), ...axle(2.9, 1.0, 0.46, 0.46, 0.28), ...axle(-2.5, 0.95, 0.46, 0.46, 0.45),
  ];
  return car(paint, 4.25, 1.8, 0.92, 1.42, 0.24, [-1.95, -1.15, 0.3, 1.1], 0.33);
}

export function traffic(l: Layout, models: Models, shadow: (into: T.Object3D, x0: number, x1: number, w: number, z: number) => void) {
  const group = new T.Group(), axis = l.outside.truck_apron.y0 + ROAD.public;
  const semi = piece(models.truck, "rigid"), paintwork = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12 });
  const drawn = new Map<string, T.BufferGeometry>();
  const vehicle = (name: string) => {
    if (name === "semi") return semi.clone(true);
    if (!drawn.has(name)) { const [kind, color] = name.split(" "); drawn.set(name, join(draw(kind, PAINT[color]))); }
    const m = new T.Mesh(drawn.get(name)!, paintwork); m.castShadow = true; return m;
  };
  const lanes = LANES.map(({ side, list }) => {
    let at = 0;
    const cars = list.map((name, i) => {
      const body = vehicle(name), node = new T.Group(); body.visible = true; node.add(body); group.add(node);
      const b = new T.Box3().setFromObject(body), long = b.max.x - b.min.x;
      shadow(node, b.min.x, b.max.x, b.max.z - b.min.z, 0.03);
      // circulation à droite : vers l'ouest sur la voie proche du site, vers l'est sur la voie éloignée
      node.position.y = YARD; node.position.z = -(axis - side * ROAD.lane / 2); node.rotation.y = side > 0 ? 0 : Math.PI;
      const s = at + long / 2; at += long + GAPS[(i * 5 + (side > 0 ? 3 : 0)) % GAPS.length];
      return { node, s };
    });
    return { side, cars, loop: Math.max(at, l.building.width_x + 2 * AROUND) };
  });
  const update = (t: number) => {
    for (const { side, cars, loop } of lanes) for (const { node, s } of cars) {
      const x = (((s + t * SPEED) % loop) + loop) % loop;
      node.position.x = side > 0 ? x - AROUND : l.building.width_x + AROUND - x;
    }
  };
  const dispose = () => { drawn.forEach((g) => g.dispose()); paintwork.dispose(); };
  return { group, update, dispose };
}
