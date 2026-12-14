import * as T from "three";
import { axle, box, C, join, pair, rod, tint, type Part } from "./parts";

/**
 * Les engins dessinés en code, d'après les modèles chiffrés dans le classeur (feuille Sources) :
 * - chariot à mât rétractable : Toyota BT Reflex RRE140, conducteur assis de côté, accès par l'arrière ;
 * - transpalette électrique : Manutan Expert 1 500 kg (réf. AB19558), 540 mm de large, fourches de 1 150 mm ;
 * - autolaveuse : Cleanfix RA 431, environ 85 × 43 × 80 cm. Ses couleurs sont approchées ;
 * - nacelle : le classeur donne un type (mât vertical, moins de 6 m), pas un modèle. Son dessin est le nôtre.
 * Aucun fichier ni logo des fabricants n'est repris. Repère de parts.ts : x vers l'avant, y vers la gauche, z vers le haut.
 */
const BT = "#ec7a1c", BLACK = "#191b1f", SEAT = "#2b2e33", SHELL = "#555a61", YELLOW = "#f2c318", ROLL = "#b5622a", RED = "#c4242c", BLUE = "#2c69a8";
type P2 = [number, number];

/** Une plaque découpée, aux bords arrondis. `side` : profil (x, z) entre deux y. `back` : profil (y, z) entre deux x. */
function slab(plane: "side" | "back", points: P2[], a: number, b: number, c: string, r = 0.02): Part {
  const s = new T.Shape(points.map(([u, v]) => new T.Vector2(u, v)));
  const g = new T.ExtrudeGeometry(s, { depth: b - a - 2 * r, bevelEnabled: r > 0, bevelSize: r, bevelThickness: r, bevelOffset: -r, bevelSegments: 2, curveSegments: 6 });
  return tint(plane === "side" ? g.translate(0, 0, -b + r) : g.rotateY(Math.PI / 2).translate(a + r, 0, 0), c);
}
/** Un cylindre couché dans le sens de la largeur. */
const roller = (x: number, y: number, z: number, r: number, w: number, c: string) => tint(new T.CylinderGeometry(r, r, w, 18).rotateX(Math.PI / 2).translate(x, z, -y), c);
const post = (x: number, y: number, z0: number, z1: number, r: number, c: string) => rod([x, y, z0], [x, y, z1], r, c);

/** Chariot à mât rétractable. Le mât avance avec ses trois étages ; le tablier monte. */
export function reachTruck() {
  // hauteur du mât baissé. L'étage fixe est le plus large, les deux autres coulissent dedans
  const TALL = 2.62;
  const truck = join([
    // jupe noire, relevée aux angles, et bas de caisse orange
    box(-1.2, -0.26, -0.63, 0.63, 0.05, 0.24, BLACK, 0.05), ...pair(-1.21, -0.98, 0.44, 0.64, 0.06, 0.36, BLACK, 0.06), ...pair(-0.46, -0.26, 0.5, 0.64, 0.06, 0.36, BLACK, 0.05),
    box(-1.19, -0.3, -0.6, 0.6, 0.2, 0.35, BT, 0.03),
    // à gauche, le grand capot qui porte les commandes ; à droite, le flanc derrière le siège
    slab("back", [[0.63, 0.22], [0.2, 0.22], [0.2, 1.02], [0.26, 1.1], [0.5, 1.16], [0.6, 1.08], [0.63, 0.95]], -1.18, -0.28, BT, 0.04),
    slab("back", [[-0.5, 0.24], [-0.63, 0.24], [-0.63, 0.98], [-0.6, 1.12], [-0.55, 1.12], [-0.5, 0.6]], -1.18, -0.28, BT, 0.02),
    box(-1.0, -0.8, 0.6, 0.64, 0.42, 1.0, BLACK, 0.01), ...[0, 1, 2, 3].map((i) => box(-0.6, -0.42, 0.62, 0.637, 0.4 + i * 0.035, 0.415 + i * 0.035, BLACK)),
    // côté mât : tôle noire et réservoir d'huile
    box(-0.3, -0.24, -0.6, 0.6, 0.2, 1.0, BLACK, 0.02),
    // marche, coffre de batterie et siège, tourné vers la gauche
    box(-1.16, -0.32, -0.06, 0.21, 0.33, 0.39, SHELL, 0.01), box(-1.15, -0.34, 0.14, 0.215, 0.36, 1.0, SHELL, 0.01), box(-1.17, -0.34, -0.5, -0.04, 0.33, 0.72, SHELL, 0.04),
    box(-0.98, -0.5, -0.46, 0.0, 0.72, 0.84, SEAT, 0.04), slab("back", [[-0.4, 0.8], [-0.52, 0.82], [-0.6, 1.34], [-0.53, 1.38], [-0.46, 1.3]], -0.96, -0.52, SEAT, 0.03), box(-0.48, -0.42, -0.4, -0.08, 0.96, 1.01, SEAT, 0.02),
    // tableau de commande : volant, leviers et écran
    box(-1.05, -0.34, 0.24, 0.56, 1.06, 1.15, BLACK, 0.03), tint(new T.CylinderGeometry(0.11, 0.11, 0.035, 22).translate(-0.94, 1.18, -0.3), SEAT), ...[0, 1, 2].map((i) => rod([-0.66 + i * 0.07, 0.3, 1.14], [-0.66 + i * 0.07, 0.27, 1.22], 0.012, SEAT)),
    box(-0.46, -0.38, 0.28, 0.52, 1.16, 1.32, BLACK, 0.015),
    // longerons et galets porteurs
    ...pair(-0.32, 0.56, 0.49, 0.63, 0.07, 0.25, BLACK, 0.03), ...[1, -1].map((s) => roller(0.43, s * 0.56, 0.13, 0.13, 0.1, ROLL)), ...axle(-0.96, 0.33, 0.15, 0.15, 0.14),
    // protège-conducteur : deux montants, un cadre arrondi et des lames inclinées
    post(-1.06, 0.42, 1.08, 2.1, 0.032, BLACK), box(-0.92, -0.74, -0.6, -0.53, 1.06, 2.12, BLACK, 0.02), post(-0.36, 0.5, 1.1, 2.1, 0.026, BLACK), post(-0.36, -0.55, 1.0, 2.1, 0.026, BLACK),
    ...pair(-1.2, -0.3, 0.55, 0.6, 2.06, 2.15, BLACK, 0.015), box(-1.2, -1.14, -0.6, 0.6, 2.06, 2.15, BLACK, 0.02), box(-0.34, -0.28, -0.6, 0.6, 2.06, 2.15, BLACK, 0.015),
    ...[-0.46, -0.32, -0.18, -0.04, 0.1, 0.24, 0.38].map((y) => slab("back", [[y, 2.06], [y + 0.02, 2.06], [y + 0.07, 2.13], [y + 0.05, 2.13]], -1.16, -0.32, BLACK, 0)),
    // gyrophare
    tint(new T.CylinderGeometry(0.04, 0.045, 0.07, 14).translate(-0.42, 2.185, -0.5), C.lamp), tint(new T.CylinderGeometry(0.042, 0.042, 0.05, 14).translate(-0.42, 2.2, -0.5), "#f08a1a"),
  ]);
  const stage = (y: number, w: number, z1: number, c: string) => [...pair(-0.21, -0.07, y, y + w, 0.1, z1, c), box(-0.19, -0.11, -y, y, z1 - 0.14, z1 - 0.02, c), box(-0.19, -0.11, -y, y, 0.14, 0.26, c)];
  const outer = join([...stage(0.36, 0.08, TALL, BLACK), ...pair(-0.26, -0.2, 0.36, 0.42, 0.2, 1.7, BLACK), ...[1, -1].map((s) => post(-0.23, s * 0.28, 0.2, 1.9, 0.028, C.steel))]);
  const middle = join([...stage(0.29, 0.06, TALL - 0.05, "#2a2d33"), ...[1, -1].map((s) => post(-0.06, s * 0.2, 0.3, TALL - 0.2, 0.008, C.steel))]);
  const inner = join([...stage(0.22, 0.06, TALL - 0.1, "#34383f"), post(-0.14, 0, 0.2, 1.5, 0.035, C.steel)]);
  const carriage = join([
    box(-0.07, -0.02, -0.42, 0.42, 0.06, 0.16, BLACK), box(-0.07, -0.02, -0.42, 0.42, 0.42, 0.52, BLACK), ...[-0.4, -0.24, -0.08, 0.08, 0.24, 0.4].map((y) => box(-0.06, -0.03, y - 0.012, y + 0.012, 0.1, 1.15, BLACK)), box(-0.06, -0.03, -0.42, 0.42, 1.12, 1.16, BLACK),
    ...pair(-0.02, 0.02, 0.13, 0.24, 0.04, 0.55, SHELL), ...[0.13, -0.24].map((y) => slab("side", [[0, 0.04], [1.1, 0.045], [1.15, 0.055], [1.1, 0.065], [0, 0.085]], y, y + 0.11, SHELL, 0)),
  ]);
  return { truck, outer, middle, inner, carriage };
}

/** Transpalette électrique à conducteur accompagnant : capot étroit jaune et noir, fourches noires, timon à oreilles. */
export function electricJack() {
  const X = -1.02, Z = 1.13; // la tête du timon, sous les mains de l'opérateur
  return join([
    ...[0.11, -0.27].flatMap((y) => [slab("side", [[-0.2, 0.05], [0.86, 0.05], [0.95, 0.062], [0.97, 0.075], [0.9, 0.1], [-0.2, 0.112]], y, y + 0.16, BLACK, 0.006), roller(0.76, y + 0.08, 0.042, 0.04, 0.07, ROLL), roller(0.84, y + 0.08, 0.042, 0.04, 0.07, ROLL)]),
    // capot : deux coques jaunes, une façade noire côté fourches
    slab("side", [[-0.53, 0.14], [-0.22, 0.14], [-0.22, 0.6], [-0.28, 0.73], [-0.4, 0.76], [-0.47, 0.7], [-0.53, 0.4]], -0.26, 0.26, YELLOW, 0.03),
    slab("back", [[-0.2, 0.08], [0.2, 0.08], [0.215, 0.6], [0.16, 0.74], [-0.16, 0.74], [-0.215, 0.6]], -0.25, -0.17, BLACK, 0.02), box(-0.55, -0.18, -0.27, 0.27, 0.07, 0.19, BLACK, 0.03),
    // batterie, sa poignée, la clé et l'arrêt d'urgence
    box(-0.42, -0.24, -0.15, 0.15, 0.7, 0.8, BLACK, 0.025), ...[1, -1].map((s) => rod([-0.33, s * 0.09, 0.79], [-0.33, s * 0.07, 0.85], 0.012, SEAT)), rod([-0.33, 0.07, 0.85], [-0.33, -0.07, 0.85], 0.014, SEAT),
    tint(new T.CylinderGeometry(0.022, 0.022, 0.03, 12).translate(-0.4, 0.82, 0.11), RED),
    // roue motrice et deux roulettes
    roller(-0.4, 0, 0.11, 0.11, 0.07, C.tyre), ...axle(-0.46, 0.2, 0.05, 0.05, 0.035),
    // timon
    box(-0.6, -0.5, -0.07, 0.07, 0.22, 0.36, BLACK, 0.02), rod([-0.56, 0, 0.3], [X + 0.05, 0, Z - 0.08], 0.026, BLACK), box(X - 0.04, X + 0.07, -0.055, 0.055, Z - 0.09, Z + 0.04, BLACK, 0.025), box(X - 0.05, X + 0.03, -0.04, 0.04, Z + 0.02, Z + 0.06, RED, 0.015),
    ...[1, -1].flatMap((s) => [rod([X, s * 0.05, Z + 0.02], [X - 0.02, s * 0.17, Z + 0.03], 0.017, BLACK), rod([X - 0.02, s * 0.17, Z + 0.03], [X + 0.05, s * 0.18, Z - 0.07], 0.015, BLACK), rod([X + 0.05, s * 0.18, Z - 0.07], [X + 0.06, s * 0.05, Z - 0.07], 0.013, BLACK), box(X - 0.03, X + 0.02, s * 0.085 - 0.022, s * 0.085 + 0.022, Z + 0.03, Z + 0.055, RED, 0.01)]),
  ]);
}

/** Nacelle à mât vertical, repliée : base roulante, mât télescopique à l'arrière, panier à garde-corps. */
export function platformLift() {
  const rails = (z: number, r = 0.018): Part[] => [...[0.33, -0.33].map((y) => rod([-0.38, y, z], [0.64, y, z], r, BLUE)), rod([0.64, -0.33, z], [0.64, 0.33, z], r, BLUE), rod([-0.38, -0.33, z], [-0.38, 0.33, z], r, BLUE)];
  return join([
    box(-0.68, 0.68, -0.36, 0.36, 0.1, 0.42, BLUE, 0.04), box(-0.62, 0.62, -0.365, 0.365, 0.16, 0.3, BLACK, 0.01), ...axle(-0.46, 0.33, 0.15, 0.15, 0.09), ...axle(0.46, 0.33, 0.13, 0.13, 0.08),
    ...[0.2, 0.16, 0.12, 0.08].map((y, i) => box(-0.64 + i * 0.045, -0.5 + i * 0.03, -y, y, 0.42, 1.62 + i * 0.05, i % 2 ? C.steel : C.light, 0.008)), ...[0.06, -0.06].map((y) => post(-0.66, y, 0.45, 1.5, 0.012, C.dark)),
    box(-0.4, 0.66, -0.35, 0.35, 0.5, 0.55, C.steel), ...[0.35, -0.365].map((y) => box(-0.4, 0.66, y, y + 0.015, 0.55, 0.68, BLUE)), box(0.645, 0.66, -0.35, 0.35, 0.55, 0.68, BLUE),
    ...rails(1.62, 0.02), ...rails(1.1), ...[-0.38, 0.13, 0.64].flatMap((x) => [0.33, -0.33].map((y) => post(x, y, 0.55, 1.62, 0.018, BLUE))),
    // boîtier de commande et bandes d'avertissement
    box(0.52, 0.66, -0.16, 0.12, 1.5, 1.7, C.dark, 0.02), tint(new T.CylinderGeometry(0.018, 0.018, 0.08, 10).translate(0.58, 1.74, 0.02), C.dark), tint(new T.CylinderGeometry(0.02, 0.02, 0.03, 10).translate(0.58, 1.71, 0.1), RED),
    ...[0, 1, 2, 3, 4, 5].map((i) => box(0.676, 0.684, -0.33 + i * 0.11, -0.33 + (i + 1) * 0.11, 0.31, 0.38, i % 2 ? BLACK : YELLOW)),
  ]);
}

/** Autolaveuse à conducteur marchant : brosse devant, raclette derrière, réservoirs au milieu. */
export function scrubber() {
  return join([
    slab("side", [[-0.4, 0.16], [0.32, 0.16], [0.36, 0.34], [0.3, 0.56], [0.12, 0.7], [-0.3, 0.8], [-0.42, 0.72]], -0.2, 0.2, RED, 0.04), box(-0.36, 0.06, -0.17, 0.17, 0.76, 0.81, C.light, 0.02), box(-0.4, 0.3, -0.205, 0.205, 0.14, 0.24, C.grey, 0.02),
    tint(new T.CylinderGeometry(0.21, 0.23, 0.1, 28).translate(0.2, 0.1, 0), C.grey), tint(new T.CylinderGeometry(0.2, 0.2, 0.045, 28).translate(0.2, 0.025, 0), "#2f6fb5"), ...axle(-0.14, 0.17, 0.1, 0.1, 0.05),
    box(-0.5, -0.45, -0.28, 0.28, 0.02, 0.1, C.dark, 0.01), ...[1, -1].map((s) => rod([-0.47, s * 0.24, 0.09], [-0.38, s * 0.1, 0.2], 0.014, C.steel)), rod([-0.46, 0, 0.1], [-0.42, 0, 0.6], 0.022, C.dark),
    ...[1, -1].map((s) => rod([-0.36, s * 0.15, 0.74], [-0.56, s * 0.17, 0.98], 0.016, C.dark)), rod([-0.56, -0.2, 0.98], [-0.56, 0.2, 0.98], 0.02, C.dark), box(-0.5, -0.4, -0.1, 0.1, 0.82, 0.9, C.dark, 0.02),
  ]);
}

/** Poste de charge d'un chariot : le chargeur contre le mur, et la batterie de rechange sur son support à rouleaux. Dos au mur, x vers la pièce. */
export function chargingPost() {
  return join([
    box(0.04, 0.42, 0.42, 0.9, 0.1, 1.15, C.light, 0.02), box(0.4, 0.43, 0.48, 0.84, 0.78, 1.05, C.dark, 0.01), box(0.425, 0.435, 0.52, 0.66, 0.9, 1.0, "#59c27a"), ...[0, 1, 2, 3, 4].map((i) => box(0.415, 0.43, 0.5, 0.82, 0.25 + i * 0.07, 0.28 + i * 0.07, C.grey)), box(0.06, 0.4, 0.44, 0.88, 0, 0.1, C.dark),
    box(0.1, 0.5, -0.9, 0.32, 0.26, 0.32, C.steel), ...[-0.86, 0.26].flatMap((y) => [0.12, 0.44].map((x) => box(x, x + 0.04, y, y + 0.04, 0, 0.26, C.steel))), ...Array.from({ length: 9 }, (_, i) => rod([0.12, -0.82 + i * 0.13, 0.335], [0.48, -0.82 + i * 0.13, 0.335], 0.018, C.grey)),
    box(0.14, 0.46, -0.84, 0.26, 0.36, 1.0, BLACK, 0.015), ...[0, 1, 2, 3, 4, 5].flatMap((i) => [0.22, 0.38].map((x) => tint(new T.CylinderGeometry(0.025, 0.025, 0.03, 10).translate(x, 1.01, 0.74 - i * 0.18), YELLOW))),
    // câble de charge
    rod([0.3, 0.42, 0.7], [0.33, 0.34, 0.5], 0.014, C.dark), rod([0.33, 0.34, 0.5], [0.3, 0.2, 1.04], 0.014, C.dark),
  ]);
}
