/** Adresses des modèles 3D, partagées par le site et par `vite.config.ts`, qui les fait télécharger dès l'ouverture de la page. */

/** La planète et le livreur sont lus dans le dépôt de leur auteur : il n'indique pas de licence, donc nous ne les redistribuons pas. */
export const PLANET_SITE = "https://cdn.jsdelivr.net/gh/fadeichev2121/planet@b3f70fbf4b577845b1d9d5947c9410fb4d925dae/models/";
export const PLANET_FILES = ["whimsical-world.glb", "courier.glb"];

export const SCENE_DIR = "models/scene/";
const glb = (n: string) => `${n}.glb`;
/** Les engins et l'équipe du hall d'abord, les bureaux ensuite : la scène vit sans attendre la mezzanine. */
export const CAST_FILES = ["container", "truck64", "jack", "worker", "worker_woman", "traffic"].map(glb), STAFF_FILES = ["office", "clerk", "clerk_woman"].map(glb);
export const SCENE_FILES = [...CAST_FILES, ...STAFF_FILES];
export const DATA_FILES = ["ducoll.json", "warehouse_layout.json"];
