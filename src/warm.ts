import { SCENE_DIR, SCENE_FILES } from "./files";

let fetched = false, parsed = false;
const idle = (go: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 800));
/**
 * Prépare la vue 3D pendant que le visiteur lit autre chose : code et modèles arrivent en basse priorité dans le cache du navigateur.
 * Dans un onglet, les modèles sont aussi lus d'avance, il ne reste alors qu'à les afficher. Sur la page de garde non : la planète tourne.
 * Rien n'est téléchargé d'avance si le visiteur économise ses données.
 */
export function warm3D(read = false) {
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (net?.saveData || /2g|3g/.test(net?.effectiveType ?? "")) return;
  if (!fetched) idle(() => {
    import("./map/FranceMap").catch(() => {});
    import("./scene/Warehouse").catch(() => {});
    // lire la réponse jusqu'au bout, sinon elle n'est pas gardée en cache
    if (!read) for (const f of SCENE_FILES) fetch(`${import.meta.env.BASE_URL}${SCENE_DIR}${f}`, { priority: "low" }).then((r) => r.arrayBuffer()).catch(() => {});
  });
  fetched = true;
  if (read && !parsed) { parsed = true; idle(() => { import("./scene/models").then((m) => m.loadModels().then(m.loadStaff)).catch(() => {}); }); }
}
