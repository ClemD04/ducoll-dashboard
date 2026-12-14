/** Adresses des modèles 3D, partagées par le site et par `vite.config.ts`, qui les fait télécharger dès l'ouverture de la page. */

/** La planète et le livreur sont lus dans le dépôt de leur auteur : il n'indique pas de licence, donc nous ne les redistribuons pas. */
export const PLANET_SITE = "https://cdn.jsdelivr.net/gh/fadeichev2121/planet@b3f70fbf4b577845b1d9d5947c9410fb4d925dae/models/";
export const PLANET_FILES = ["whimsical-world.glb", "courier.glb"];

export const SCENE_DIR = "models/scene/";
export const SCENE_FILES = ["container", "truck64", "jack", "traffic", "worker", "worker_woman", "office", "clerk", "clerk_woman"].map((n) => `${n}.glb`);
