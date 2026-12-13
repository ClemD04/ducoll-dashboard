import * as T from "three";
import type { Layout } from "../data";
import { ROAD, YARD } from "./model";
import { piece, type Models } from "./models";

/**
 * La circulation sur la route publique, devant le site. C'est un décor : ni la route ni les véhicules ne viennent du JSON.
 * Tous les véhicules d'une voie roulent à la même vitesse, donc aucun ne se rattrape.
 */
const SPEED = 13.5, AROUND = 190;
/** Surtout des voitures et des utilitaires, quelques poids lourds. « semi » est le 64-truck entier. */
const LANES: { side: 1 | -1; list: string[] }[] = [
  { side: -1, list: ["volvo_xc90", "lada_kalina", "tir", "toyota_hiace", "lada_combi", "truck1", "jeep_commander", "lancer_evo", "gazel_bus", "lada_coupe", "semi", "pickup_new", "lada_kalina", "truck3", "volvo_xc90", "ambulans_yeni", "hummer", "lada_combi"] },
  { side: 1, list: ["lada_coupe", "isuzu001", "jeep_commander", "gazel_bus", "semi", "lada_kalina", "lada_combi", "scania_bus", "volvo_xc90", "pickup_new", "truck2", "toyota_hiace", "lancer_evo", "tir", "hummer", "lada_coupe", "truck1", "lada_kalina"] },
];
/** Espaces entre deux véhicules, en mètres, répétés dans l'ordre. */
const GAPS = [11, 19, 14, 27, 9, 16, 22, 12, 31, 15, 10, 18];

export function traffic(l: Layout, models: Models, shadow: (into: T.Object3D, x0: number, x1: number, w: number, z: number) => void) {
  const group = new T.Group(), axis = l.outside.truck_apron.y0 + ROAD.public;
  const semi = piece(models.truck, "rigid");
  const lanes = LANES.map(({ side, list }) => {
    let at = 0;
    const cars = list.map((name, i) => {
      const src = name === "semi" ? semi : models.traffic.getObjectByName(name); if (!src) return null;
      const body = src.clone(true), node = new T.Group(); body.visible = true; node.add(body); group.add(node);
      const box = new T.Box3().setFromObject(body), long = box.max.x - box.min.x;
      shadow(node, box.min.x, box.max.x, box.max.z - box.min.z, 0.03);
      // circulation à droite : vers l'ouest sur la voie proche du site, vers l'est sur la voie éloignée
      node.position.y = YARD; node.position.z = -(axis - side * ROAD.lane / 2); node.rotation.y = side > 0 ? 0 : Math.PI;
      const s = at + long / 2; at += long + GAPS[(i * 5 + (side > 0 ? 3 : 0)) % GAPS.length];
      return { node, s };
    }).filter((c) => c != null);
    return { side, cars, loop: Math.max(at, l.building.width_x + 2 * AROUND) };
  });
  const update = (t: number) => {
    for (const { side, cars, loop } of lanes) for (const { node, s } of cars) {
      const x = (((s + t * SPEED) % loop) + loop) % loop;
      node.position.x = side > 0 ? x - AROUND : l.building.width_x + AROUND - x;
    }
  };
  return { group, update };
}
