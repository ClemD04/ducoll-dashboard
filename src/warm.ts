import { SCENE_DIR, SCENE_FILES } from "./files";

let done = false;
/**
 * Prépare la vue 3D pendant que le visiteur lit autre chose : code et modèles arrivent en basse priorité dans le cache du navigateur.
 * Rien n'est téléchargé d'avance si le visiteur économise ses données.
 */
export function warm3D() {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (done || net?.saveData || /2g|3g/.test(net?.effectiveType ?? "")) return;
  done = true;
  const go = () => {
    import("./map/FranceMap").catch(() => {});
    import("./scene/Warehouse").catch(() => {});
    // lire la réponse jusqu'au bout, sinon elle n'est pas gardée en cache
    for (const f of SCENE_FILES) fetch(`${import.meta.env.BASE_URL}${SCENE_DIR}${f}`, { priority: "low" }).then((r) => r.arrayBuffer()).catch(() => {});
  };
  "requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 800);
}
