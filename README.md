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

Le classeur lu par défaut est `Warehouse Project Master Copy.xlsm` (version finale du 14 décembre 2026) (`WORKBOOK` dans `scripts/export_data.py`). Pour exporter une autre version :

```bash
npm run export -- "/chemin/vers/autre-classeur.xlsm"
```

L'export cherche les valeurs par leur libellé. Une valeur introuvable s'affiche « not in the workbook ».
Le prix, les frais généraux et la marge (EBIT) viennent de la feuille Pricing. Aux mois de pointe, des manutentionnaires viennent de nos autres sites : heures et coût dans Personnel Costs. Il n'y a plus d'intérimaires.
La date de l'export et celle du classeur sont au bas de chaque page.

## Première installation

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && npm install
```

## Ce qui ne vient pas du classeur

- `config/kpi.json` : liste des KPI, cibles et valeurs de démonstration, reprises de l'exhibit 5.
- `src/tabs/KpiRoute.tsx` : les KPI placés sur le trajet d'une palette, et ce que chaque cible veut dire. Les volumes viennent du classeur (moyenne par mois = volume annuel ÷ 12). Un nouveau KPI s'ajoute dans `STAGES`, sinon il va à la dernière étape.
- `config/activities.json` : activité de secours, si la colonne Activity de Chosen Tasks est vide.
- Plan de l'entrepôt : `Exhibits/exhibit_3_layout/warehouse_layout_v5.json`.
- Option télescopique : `Conveyor option/`. Voir plus bas.

## Carte de France (onglet Network)

- `src/map/relief.ts` met en relief le fond de carte `@svg-maps/france.departments`. La couleur montre le temps de route (feuille Driving Times French Department). La hauteur est la même pour tous : elle ne porte aucune donnée.
- `src/map/FranceMap.tsx` gère la caméra, le curseur de temps et la sélection. Un département s'allume quand son temps de route est atteint. Les camions partent ensuite, un par un.
- Les trajets sont des courbes tracées entre l'Essonne et chaque département (`src/map/geo.ts`). Ce ne sont pas les vraies routes.
- Sans carte graphique, l'ancienne carte à plat s'affiche.

## Tapis et convoyeurs

Les deux tapis de picking font partie de l'offre de base. Ils servent les références de classe A stockées en rack. Les autres se préparent au chariot. Leur coût est dans Equipment & Inventory Costs, leur position dans le plan v5, le partage des boîtes dans References_SKU Calculator.

- Le plan ne donne pas la hauteur des tapis. 0,92 m est notre choix (`TOP` dans `src/scene/conveyors.ts`).
- Au sol, les tapis ferment l'allée principale aux chariots. Dans la scène, aucun engin ne les traverse.

Les trois convoyeurs télescopiques sont une option. Elle reste à part : aucun chiffre du cas de base ne change.

- `telescopic_option` (`scripts/export_data.py`) recalcule l'économie à chaque export, avec les hypothèses de la feuille Bulk Unloading et les salaires chargés de Personnel Costs.
- Le texte de l'encadré et la fourchette de prix viennent de `Conveyor_option_report_text.md`. Une coquille y est corrigée à l'export (`TEXT_FIXES`).
- `warehouse_layout_v3.json` donne seulement le nom des quais (D1 à D3) et la largeur des convoyeurs. Ses coordonnées sont ignorées : la scène place les convoyeurs aux portes du plan v5 (`HEAD` et `FAR` dans `conveyors.ts`).
- L'encadré est dans l'onglet Costs and price (`src/tabs/ConveyorPanel.tsx`).
- En 3D, la case « Telescopic conveyor option » est décochée au départ.
- Si le plan v3 est absent, l'encadré et la case disparaissent.

## Vue 3D

- `src/scene/model.ts` calcule toute la géométrie à partir de `warehouse_layout_v5.json`. Si le plan change, relancer `npm run export` suffit.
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
- Deux moments s'enchaînent, 150 secondes chacun : réception le matin (7 quais), expédition l'après-midi (quais 5 à 7 dans la scène : le classeur en demande 3).
- Le collecteur ferme l'allée principale devant les quais 4 à 7. Les canettes arrivent donc aux quais 5 à 7 et passent par le couloir des quais (`hall` dans `sim.ts`) jusqu'à la zone d'expédition, libre le matin.
- Dans le plan v5, les portes font 3,70 m de large pour un pas de 3,70 m : elles se touchent. La scène met un poteau de 30 cm entre deux portes (`post` dans `build.ts`).
- La filmeuse (1,90 m) est plus large que sa zone (1,31 m) : elle déborde un peu sur la zone d'expédition.
- Boîtes : 40 × 30 × 16 cm (`BOX` dans `model.ts`). C'est notre hypothèse, pour que les 70 boîtes du classeur tiennent sur une palette de 1,60 m. Le classeur ne donne pas leurs dimensions.
- Palette filmée = complète. Palette sans film = entamée (picking) ou montée sur place, avant la filmeuse.
- Cour à palettes : `yardStacks` garde un passage vers la porte ouest et la proportion du classeur entre piles EUR et piles 100×120. Le stock complet (82 et 26 piles) ne tient pas avec ce passage.
- Filmeuse à plateau et changeur de palettes à pinces : notre choix, le classeur ne donne pas leur type. Les emplacements dans la zone de transfert sont aussi notre choix.
- Les gestes sont accélérés et le nombre de palettes déplacées est réduit. Ce n'est pas une simulation des temps du classeur.
- La voie des camions et la route publique sont notre proposition : le JSON ne donne pas d'accès routier. Leurs positions sont dans `ROAD`, dans `model.ts`.
- `config/structure.json` : poteaux et charpente. C'est notre proposition : le JSON et le classeur n'ont aucun poteau. Ce n'est pas un calcul de structure.
- Le stock affiché est le besoin au pic (`needs_at_peak`). Les emplacements remplis sont choisis au hasard, toujours les mêmes.
- Les pieds de la mezzanine sont placés par nous (`LEG_INSET`) : le plan n'en donne pas.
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
