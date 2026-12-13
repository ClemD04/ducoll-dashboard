# Dashboard Ducoll

Site en ligne : https://clemd04.github.io/ducoll-dashboard/

Projet d'étudiants : réponse à un appel d'offres logistique (étude de cas). Tous les chiffres viennent du classeur Excel du groupe, lu en lecture seule.

Le classeur et les documents du rapport ne sont pas dans ce dépôt. Le site utilise les chiffres déjà exportés dans `public/data/`.

## Lancer

```bash
npm run dev
```

Puis ouvrir http://localhost:5173.

## Mettre à jour les chiffres

L'export a besoin du dossier du projet, un niveau au-dessus de celui-ci. Quand le groupe modifie le classeur :

```bash
npm run export
```

Puis recharger la page. Pour mettre à jour le site en ligne, envoyer les changements sur la branche `main` : GitHub reconstruit le site tout seul.

Pour exporter une autre version du classeur :

```bash
npm run export -- "/chemin/vers/autre-classeur.xlsm"
```

L'export cherche les valeurs par leur libellé. Une valeur introuvable s'affiche « absent du classeur ».
Pour afficher le prix et la marge : ajouter une ligne « Price » ou « Margin » dans la feuille Total Cost.

## Première installation

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && npm install
```

## Ce qui ne vient pas du classeur

- `config/kpi.json` : liste des KPI, cibles et valeurs de démonstration, reprises de l'exhibit 5.
- `config/activities.json` : activité des dix tâches que la feuille Key Task Info ne classe pas.
- Plan de l'entrepôt : `Exhibits/exhibit_3_layout/warehouse_layout_v2.json`.
- Option convoyeurs : `Conveyor option/`. Voir plus bas.

## Option convoyeurs

Elle reste à part : aucun chiffre du cas de base ne change.

- L'export lit l'effectif et le coût du matériel dans `warehouse_layout_v3.json`, puis les multiplie par les salaires du classeur. L'économie est donc recalculée à chaque export.
- Les seuils de rentabilité viennent de la feuille Sensitivity de `Conveyor_corrections_1225h.xlsx`. Ils sont calculés sur les salaires bruts, sans les cotisations.
- L'encadré est dans l'onglet Costs and price (`src/tabs/ConveyorPanel.tsx`).
- En 3D, la case « Conveyor option » est décochée au départ. `src/scene/conveyors.ts` dessine les tapis, `sim.ts` adapte les trajets.
- Le plan v3 ne donne pas la hauteur des tapis. 0,92 m est notre choix (`TOP`).
- Au sol, les tapis ferment l'allée principale aux chariots. Dans la scène, aucun engin ne les traverse.
- Si le dossier `Conveyor option/` est absent, l'encadré et la case disparaissent.

## Vue 3D

- `src/scene/model.ts` calcule toute la géométrie à partir de `warehouse_layout_v2.json`. Si le plan change, relancer `npm run export` suffit.
- `src/scene/build.ts` crée les objets 3D. `src/scene/Warehouse.tsx` gère la caméra et les boutons.
- `src/scene/sim.ts` calcule les trajets des camions, des chariots et des opérateurs. Un engin attend si son chemin n'est pas libre.
- `src/scene/models.ts` charge les modèles de `public/models/scene/` (1,8 Mo) et calcule les gestes des opérateurs. Auteurs et licences : `CREDITS.md`.
- Vitesse : `scripts/compress_models.mjs` compresse un nouveau modèle (`node scripts/compress_models.mjs fichier.glb`). `vite.config.ts` fait télécharger la 3D dès l'ouverture de la page, et `src/warm.ts` prépare la vue 3D pendant que le visiteur lit un autre onglet.
- `src/scene/actors.ts` assemble les engins : modèles pour les camions, les transpalettes manuels et les opérateurs, code pour le reste.
- `src/scene/parts.ts` contient les formes de base des engins dessinés en code.
- `src/scene/traffic.ts` fait rouler les véhicules de la route publique. C'est un décor.
- `src/scene/surroundings.ts` dessine la zone d'activités autour du bâtiment. Le plan des rues et des bâtiments vient d'OpenStreetMap (parc du Bois Chaland, à Lisses). `scripts/export_surroundings.py` le prépare dans `config/surroundings.json`.
- Ce décor n'est pas le terrain retenu : notre entrepôt y remplace des bâtiments réels. Les hauteurs, les couleurs, les clôtures et le parking du personnel sont inventés.
- `src/scene/sky.ts` dessine le ciel, les nuages et le soleil, et donne la direction de la lumière. La position du soleil est choisie pour l'image : elle ne suit ni l'heure ni l'orientation du terrain.
- Deux camions du matin portent un conteneur (`true` à la fin de `truck(...)` dans `sim.ts`). C'est notre hypothèse : le dossier ne donne pas l'origine des fournisseurs.
- Deux moments s'enchaînent, 150 secondes chacun : réception le matin (7 quais), expédition l'après-midi (quais 5 à 7).
- Les gestes sont accélérés et le nombre de palettes déplacées est réduit. Ce n'est pas une simulation des temps du classeur.
- La voie des camions et la route publique sont notre proposition : le JSON ne donne pas d'accès routier. Leurs positions sont dans `ROAD`, dans `model.ts`.
- `config/structure.json` : poteaux et charpente. C'est notre proposition : le JSON et le classeur n'ont aucun poteau. Ce n'est pas un calcul de structure.
- Le stock affiché est le besoin au pic (`needs_at_peak`). Les emplacements remplis sont choisis au hasard, toujours les mêmes.
- La cour est à -1,20 m, pour mettre les remorques à niveau. Cette valeur n'est pas dans le JSON (`yard_level_m`).

## Crédits

- Charpente inspirée de « Warehouse #7 » par iliayurchenkov, licence CC BY 4.0.

- Décor de la vue 3D : © contributeurs OpenStreetMap, licence ODbL 1.0.
- Fond de carte : `@svg-maps/france.departments`, licence CC BY 4.0.
- Polices : Geist et Geist Mono, licence OFL 1.1.
- Planète et livreur de la page de garde : voir `CREDITS.md`.

## Langue

Le site est en anglais, avec les mots des exhibits. Les fautes de frappe du classeur sont corrigées à l'affichage seulement (`CLEAR` dans `src/data.ts`).

## Page de garde

Elle s'affiche à l'ouverture du site. Les noms du groupe et le titre se changent dans `config/groupe.json`.
En local, la planète et le livreur sont lus dans `public/models/garde/`, un dossier gardé hors du dépôt : leur auteur n'indique pas de licence. Le site en ligne les charge depuis le dépôt de l'auteur.
