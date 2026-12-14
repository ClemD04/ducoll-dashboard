# Crédits des modèles 3D

| Modèle | Utilisé pour | Auteur | Source | Licence |
|---|---|---|---|---|
| `whimsical-world.glb` (planète) | page de garde | Maxim (fadeichev2121) | https://github.com/fadeichev2121/planet | aucune licence indiquée dans le dépôt : fichier non publié ici, chargé depuis le dépôt de l'auteur |
| `courier.glb` (livreur animé) | page de garde | Maxim (fadeichev2121) | même dépôt | même situation |
| Code de la planète animée (`src/cover/Planet.tsx`) | page de garde | Maxim (fadeichev2121), composant « Orbit Delivery Hero » | https://21st.dev/@fadeichev2121/components/orbit-delivery-hero | MIT, selon la page du composant |
| Warehouse #7 (aucun fichier repris) | proportions de la charpente dans la vue 3D, redessinée en code | iliayurchenkov | https://sketchfab.com/3d-models/warehouse-7-f43c033d66c84cf39006064eff9ba88f | CC BY 4.0, http://creativecommons.org/licenses/by/4.0/ |
| `scene/container.glb` (VOLVO-FH12- Intercooler) | 2 camions porte-conteneur, réception | Alien1974555 | https://sketchfab.com/3d-models/volvo-fh12-intercooler-5da23008dd4b400a924a74da76c2725f | CC BY 4.0 |
| `scene/truck64.glb` (64-truck) | cabines des autres camions, porteurs sur la route | ULS Freight | https://sketchfab.com/3d-models/64-truck-a73d8c062b394e1c932dcba6eb996e07 | CC BY 4.0 |
| `scene/jack.glb` (Mini Pallet Truck) | transpalettes manuels | ROY (roy.3dartist) | https://sketchfab.com/3d-models/mini-pallet-truck-ee8fdca679284befa870985a5641b92a | CC BY 4.0 |
| `scene/worker.glb` (Animated Kicked Groin Construction Worker) | opérateurs et caristes | LasquetiSpice | https://sketchfab.com/3d-models/animated-kicked-groin-construction-worker-f645e75088f4482a82b888e17175d335 | CC BY 4.0 |
| `scene/worker_woman.glb` (Female Worker Waking Cat) | opératrices et conductrices de chariot | grewe.juergen | https://sketchfab.com/3d-models/female-worker-waking-cat-f644d5fb9c2743e1b5a2cd5f7cf21187 | CC BY 4.0 |
| `scene/office.glb` (office room) | mobilier des bureaux : bureau, fauteuil, écran, clavier, PC, téléphone, statuette | 78652552anans | https://sketchfab.com/3d-models/office-room-ca28dffae44e44af91dd1e06971dbbd0 | CC BY 4.0 |
| `scene/clerk.glb` (The character of an office worker) | employés des bureaux | BELAZ (asset_for_games) | https://sketchfab.com/3d-models/the-character-of-an-office-worker-64c97dedb5134dfeafcadd91dc317215 | CC BY 4.0 |
| `scene/clerk_woman.glb` (Female worker) | employées des bureaux | demondeye (FullyGaming) | https://sketchfab.com/3d-models/female-worker-e22d64db6c3c4fa7a26dde2a44ce3814 | CC BY 4.0 |
| `scene/traffic.glb` (Traffic Racer NPC vehicles pack) | circulation sur la route et l'A6, voitures garées | partagé par Mason (ModelzRipper), qui écrit ne pas en être l'auteur | https://sketchfab.com/3d-models/traffic-racer-npc-vehicles-pack-8825234a326d4c219fe79af52608d62d | affichée CC BY-NC 4.0 ; utilisé ici pour un projet d'études, sans but commercial |

Modifications faites sur les neuf modèles `scene/` : moins de triangles, textures réduites, fichiers compressés (meshopt), remise à l'échelle, pièces séparées. La plupart des voitures garées sont repeintes. La cabine du camion porte-conteneur est vide, repeinte, et les initiales de ses portes sont retirées. Le conteneur est redessiné dans `src/scene/livery.ts`. Les caisses de quatre camions de la route sont recouvertes de transporteurs inventés. L'animation d'origine de l'ouvrier n'est pas reprise : ses gestes sont calculés dans `src/scene/models.ts`. Le mobilier de bureau est recoloré et les petits objets (stylos, livres) sont retirés. Les textures de l'employé sont réunies en une image. Sa chemise, son pantalon et ses cheveux changent de couleur dans `src/scene/office.ts`, et certains n'ont pas de lunettes. Le chemisier et la jupe des employées changent de couleur au même endroit. L'ouvrière a reçu le gilet haute visibilité de l'équipe, orange à bandes jaunes, et une tenue bleu marine. Son casque, ses cheveux et ses bottes sont remis à la bonne taille, le logo du casque est retiré, et son animation d'origine n'est pas reprise.

Texte de la licence CC BY 4.0 : https://creativecommons.org/licenses/by/4.0/

Décor de la vue 3D (`config/surroundings.json`) : © contributeurs OpenStreetMap, licence ODbL 1.0, https://www.openstreetmap.org/copyright. Tracés du parc du Bois Chaland (Lisses, Essonne), tournés et simplifiés. Le fichier dérivé reste sous ODbL 1.0.

Autres éléments : fond de carte `@svg-maps/france.departments` (CC BY 4.0), polices Geist et Geist Mono (OFL 1.1).

La planète et le livreur viennent de la version `b3f70fb` du dépôt de leur auteur.
