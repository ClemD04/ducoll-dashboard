import { defineConfig, type HtmlTagDescriptor, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { DATA_FILES, PLANET_FILES, PLANET_SITE, SCENE_DIR, SCENE_FILES } from "./src/files.ts";

/**
 * Sans cela, le navigateur attend le code du site, puis celui de la 3D, avant de découvrir les modèles.
 * Les deux fichiers de données sont demandés tout de suite, quelle que soit la page.
 * Un petit script en tête de page lance tout en même temps, selon l'adresse : page de garde ou vue 3D.
 * Sur la page de garde, le livreur attend que la planète soit arrivée, pour lui laisser tout le débit.
 */
function early(): Plugin {
  return {
    name: "early-3d", apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_, { bundle }): HtmlTagDescriptor[] {
        const chunks = Object.values(bundle ?? {}).filter((c) => c.type === "chunk"), entry = chunks.find((c) => c.isEntry);
        const code = (file: string) => {
          const start = chunks.find((c) => c.facadeModuleId?.endsWith(file)); if (!start) throw new Error(`early-3d: ${file} not found`);
          const all = new Set<string>(), walk = (name: string) => { if (all.has(name) || name === entry?.fileName) return; all.add(name); chunks.find((c) => c.fileName === name)?.imports.forEach(walk); };
          walk(start.fileName); return [...all].map((f) => `./${f}`);
        };
        const cover = { js: code("cover/Planet.tsx"), glb: PLANET_FILES.map((f) => PLANET_SITE + f) }, scene = { js: code("scene/Warehouse.tsx"), glb: SCENE_FILES.map((f) => `./${SCENE_DIR}${f}`) };
        const run = `(function(c,s,d){self.early={};d.forEach(function(f){(self.early[f]=fetch("./data/"+f,{cache:"no-store"})).catch(function(){})});var h=location.hash.slice(1),p=h==="3d"?s:!h||h==="cover"?c:0;if(!p)return;function add(u,js){var l=document.createElement("link");l.rel=js?"modulepreload":"preload";if(!js){l.as="fetch";l.fetchPriority="low"}l.crossOrigin="anonymous";l.href=u;document.head.appendChild(l);return l}p.js.forEach(function(u){add(u,1)});if(p===s)p.glb.forEach(function(u){add(u)});else add(p.glb[0]).onload=function(){add(p.glb[1])}})(${JSON.stringify(cover)},${JSON.stringify(scene)},${JSON.stringify(DATA_FILES)})`;
        return [{ tag: "script", children: run, injectTo: "head" }];
      },
    },
  };
}

export default defineConfig({ plugins: [react(), early()], base: "./" });
