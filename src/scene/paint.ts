import * as T from "three";

/** Texture dessinée ici : aucun fichier image à charger. `data` : une carte de reliefs, pas une couleur. */
export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, data = false) {
  const e = document.createElement("canvas"); e.width = w; e.height = h;
  draw(e.getContext("2d")!);
  const t = new T.CanvasTexture(e); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = data ? T.NoColorSpace : T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** Une suite stable de nombres entre 0 et 1 : les textures sont les mêmes à chaque ouverture. */
export const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
