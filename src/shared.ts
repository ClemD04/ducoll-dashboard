import { eur, MIX, PAIR, pct, sum, type Data, type Num } from "./data";
import type { Series } from "./charts";
import { fact } from "./ui";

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

/** Les parts du coût annuel. La revente des palettes libérées est déduite des palettes. Le personnel porte l'accent, chaque autre poste a sa couleur. */
export function costParts(d: Data) {
  const c = d.costs, v = (x: Num) => x ?? 0;
  return [
    { key: "p", name: "Staff, peak cover included", color: MIX[0], value: v(c.personnel.value) + v(c.pool.value) },
    { key: "i", name: "Pallets, wrap, labels", color: MIX[1], value: sum(d.inventory.map((e) => e.cost)) + v(c.resale.value) },
    { key: "s", name: "IT systems", color: MIX[2], value: v(c.systems.value) },
    { key: "r", name: "Rent", color: MIX[3], value: v(c.rent.value) },
    { key: "f", name: "Forklifts, racks, belts, equipment", color: MIX[4], value: v(c.forklifts.value) + v(d.racks.cost.value) + sum(d.equipment.map((e) => e.cost)) },
  ];
}

/** Auteurs, liens et licences des modèles 3D. */
export const CREDITS = "https://github.com/ClemD04/ducoll-dashboard/blob/main/CREDITS.md";

/** Du coût au prix : les quatre lignes de la feuille Pricing. */
export const offer = (d: Data) => {
  const c = d.costs, share = (x: Num) => (x == null ? undefined : `${pct(x, 1)} of the price`);
  return [
    fact("Proposed price", c.price, eur, `per year, ${pct(c.markup.value ?? 0, 2)} above the site cost, delivery transport excluded`), fact("Site cost", c.total, eur),
    fact("Overhead", c.overhead, eur, share(c.overhead_share.value)), fact("Operating margin (EBIT)", c.ebit, eur, share(c.ebit_share.value)),
  ];
};
