import { MIX, PAIR, sum, type Data, type Num } from "./data";
import type { Series } from "./charts";

const per = (a: Num[], n: Num) => a.map((v) => (v == null || !n ? null : v / n));

/** Palettes entrées par mois. Le vrac est converti en palettes. */
export const inbound = (d: Data): Series[] => [
  { name: "Received on pallets", color: PAIR[0], values: d.flows.pallets_in },
  { name: "Built from bulk boxes", color: PAIR[1], values: per(d.flows.bulk_boxes_in, d.inputs.boxes_per_pallet.value) },
];
/** Palettes expédiées par mois. Les colis prélevés sont convertis en palettes mixtes. */
export const outbound = (d: Data): Series[] => [
  { name: "Homogeneous", color: PAIR[0], values: d.flows.homogeneous_out },
  { name: "Mixed", color: PAIR[1], values: per(d.flows.picked_boxes_out, d.inputs.boxes_per_mixed_pallet.value) },
];

/** Les parts du coût annuel. Le personnel porte l'accent, chaque autre poste a sa couleur. */
export function costParts(d: Data) {
  const c = d.costs, v = (x: Num) => x ?? 0;
  return [
    { key: "p", name: "Staff", color: MIX[0], value: v(c.personnel.value) },
    { key: "i", name: "Pallets, wrap, labels", color: MIX[1], value: sum(d.inventory.map((e) => e.cost)) },
    { key: "s", name: "IT systems", color: MIX[2], value: v(c.systems.value) },
    { key: "r", name: "Rent", color: MIX[3], value: v(c.rent.value) },
    { key: "f", name: "Forklifts and equipment", color: MIX[4], value: v(c.forklifts.value) + sum(d.equipment.map((e) => e.cost)) },
  ];
}

/** Auteurs, liens et licences des modèles 3D. */
export const CREDITS = "https://github.com/ClemD04/ducoll-dashboard/blob/main/CREDITS.md";
