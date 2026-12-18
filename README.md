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

Le classeur lu par défaut est `Ducoll_Bid_Details.xlsm` (version du 18 décembre 2026) (`WORKBOOK` dans `scripts/export_data.py`). Pour exporter une autre version :

```bash
npm run export -- "/chemin/vers/autre-classeur.xlsm"
```

Un classeur enregistré par un script garde ses formules, mais leurs résultats peuvent être vides ou périmés. `scripts/recalc.py` refait donc tous les calculs en mémoire avant la lecture, avec les formules du classeur. Le fichier n'est jamais modifié. Le nombre de cellules corrigées est dans `meta.recalculated` de `public/data/ducoll.json` : il tombe à 0 quand le classeur a été rouvert puis enregistré dans Excel. Une cellule dont la formule n'est pas prise en charge, et dont une donnée a changé, est traitée comme introuvable.

L'export cherche les valeurs par leur libellé. Une valeur introuvable s'affiche « not in the workbook ».
Le prix, les frais généraux et la marge (EBIT) viennent de la feuille Pricing. Aux mois de pointe, des manutentionnaires viennent de nos autres sites : heures et coût dans Personnel Costs. Il n'y a plus d'intérimaires.
La date de l'export et celle du classeur sont au bas de chaque page.

## Première installation

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && npm install
```

## Ce qui ne vient pas du classeur

- Schémas : copiés depuis `Exhibits/Final` à chaque export (`EXHIBITS` dans `scripts/export_data.py`) : le SVG de `Final/SVG` s'il existe, sinon le PNG. Les anciennes copies de `public/exhibits` sont effacées à chaque export. Une swimlane longue a une partie par numéro du rapport (`exhibit_03_reception_part1`…), choisie par onglet sur le site.
- Numéros des schémas : ceux du rapport, lus dans le nom des fichiers finaux (`exhibit_02_flow` donne 2). La carte et les KPI gardent leur ancien fichier (`exhibit_4_map`, `exhibit_5_kpi_dashboard`) : leur numéro du rapport (1 et 16) est dans `config/exhibits.json`. À l'export, `scripts/exhibits.py` retire le titre dessiné de la copie ; le site affiche le titre avec le numéro. Un PNG n'a pas son titre en texte : celui des exhibits 2 et 13, livrés en PNG seulement, est recopié de l'image dans `config/exhibits.json`. Les fichiers d'origine ne changent pas.
- Organigramme (onglet Resources) : dessiné par le site avec les effectifs du classeur. Le texte de chaque métier vient de l'exhibit 14.
- Heures limites de commande (onglet Operations) : feuille Order Cutoff Calculator.
- `config/kpi.json` : liste des KPI, cibles et valeurs de démonstration, reprises de l'exhibit 5 (exhibit 16 du rapport).
- `src/tabs/KpiRoute.tsx` : les KPI placés sur le trajet d'une palette, et ce que chaque cible veut dire. Les volumes viennent du classeur (moyenne par mois = volume annuel ÷ 12). Un nouveau KPI s'ajoute dans `STAGES`, sinon il va à la dernière étape.
- `config/activities.json` : activité de secours, si la colonne Activity de Chosen Tasks est vide.
- Plan de l'entrepôt : `Exhibits/exhibit_3_layout/warehouse_layout_v8.json`.
- Option télescopique : `Conveyor option/`. Voir plus bas.

## Carte de France (onglet Network)

- `src/map/relief.ts` met en relief le fond de carte `@svg-maps/france.departments`. La couleur montre le temps de route (feuille Driving Times French Department). La hauteur est la même pour tous : elle ne porte aucune donnée.
- `src/map/FranceMap.tsx` gère la caméra, le curseur de temps et la sélection. Un département s'allume quand son temps de route est atteint. Les camions partent ensuite, un par un.
- Les trajets sont des courbes tracées entre l'Essonne et chaque département (`src/map/geo.ts`). Ce ne sont pas les vraies routes.
- Sans carte graphique, l'ancienne carte à plat s'affiche.

## Tapis et convoyeurs

Un seul tapis de picking fait partie de l'offre de base. Il sert les références de classe A stockées en rack. Les autres se préparent au chariot. Son coût est dans Equipment & Inventory Costs, sa position dans le plan v8, le partage des boîtes dans References_SKU Calculator.

- Le plan ne donne pas la hauteur du tapis. 0,92 m est notre choix (`TOP` dans `src/scene/conveyors.ts`).
- Le tapis a son allée de 2 m, réservée aux piétons, entre deux rangées de racks à gravité (`belt_aisles`, et `kind: gravity` dans `racks.rows`). `gravityLanes` (`model.ts`) place les 23 couloirs depuis l'avant, 12 et 11 de chaque côté : une palette entamée devant, une pleine derrière, soit 46 places. Ils occupent les 17,8 m du plan (`lane_section_m`), 6 travées par face : il faut donc 2 couloirs par travée au lieu de 3 palettes (`gravitySection`). Au sol de cette section, le site compte ainsi 24 places de moins que le classeur (2 952). Plus loin, l'allée continue entre des racks ordinaires. Le préparateur sert les deux côtés et contourne le bout nord du tapis.
- Le collecteur longe les racks puis traverse l'allée principale une seule fois, au passage marqué (`gated_crossing`, x = 53,97 m). Ce passage est à l'ouest de toutes les allées du stockage de masse : les chariots y entrent par l'allée principale. Le tapis finit dans la zone de palettisation, à côté de la filmeuse (`end_station`). Dans la scène, le passage est ouvert le matin, quand le tapis est à l'arrêt, et fermé l'après-midi. La forme du passage (tronçons relevables et barrières) est notre choix.
- Si un plan futur fait passer le collecteur devant des allées de chariots, l'export le signale.

Les trois convoyeurs télescopiques sont une option. Elle reste à part : aucun chiffre du cas de base ne change.

- `telescopic_option` (`scripts/export_data.py`) recalcule l'économie à chaque export, avec les hypothèses de la feuille Bulk Unloading et les salaires chargés de Personnel Costs.
- Le texte de l'encadré et la fourchette de prix viennent de `Conveyor_option_report_text.md`. Une coquille y est corrigée à l'export (`TEXT_FIXES`), et le gain du tapis de picking est relu dans le classeur.
- `warehouse_layout_v3.json` donne seulement le nom des quais (D1 à D3) et la largeur des convoyeurs. Ses coordonnées sont ignorées : la scène place les convoyeurs aux portes du plan v8 (`HEAD` et `FAR` dans `conveyors.ts`).
- L'encadré est dans l'onglet Costs and price (`src/tabs/ConveyorPanel.tsx`).
- En 3D, la case « Telescopic conveyor option » est décochée au départ.
- Si le plan v3 est absent, l'encadré et la case disparaissent.

## Vue 3D

- `src/scene/model.ts` calcule toute la géométrie à partir de `warehouse_layout_v8.json`. Si le plan change, relancer `npm run export` suffit.
- `src/scene/build.ts` crée les objets 3D. `src/scene/Warehouse.tsx` gère la caméra et les boutons.
- Le bouton « Full screen » met la scène en plein écran (`useFullScreen` dans `Warehouse.tsx`). Si le navigateur refuse, comme sur iPhone, la scène couvre toute la page.
- `src/scene/sim.ts` calcule les trajets des camions, des chariots et des opérateurs. Un engin attend si son chemin n'est pas libre.
- `src/scene/models.ts` charge les modèles de `public/models/scene/` (2,6 Mo) et calcule les gestes des opérateurs. Auteurs et licences : `CREDITS.md`.
- Vitesse : `scripts/compress_models.mjs` compresse un nouveau modèle (`node scripts/compress_models.mjs fichier.glb`). `vite.config.ts` fait télécharger la 3D dès l'ouverture de la page, et `src/warm.ts` prépare la vue 3D pendant que le visiteur lit un autre onglet.
- Ordre d'affichage (`Rig` dans `Warehouse.tsx`) : le bâtiment et son décor, puis les engins, l'équipe et les voitures, puis les bureaux. Chaque groupe apparaît quand la carte graphique a préparé ses programmes, sans bloquer la page.
- `src/scene/actors.ts` assemble les engins : modèles pour les camions, les transpalettes manuels et les opérateurs, code pour le reste.
- `src/scene/machines.ts` dessine le chariot Toyota BT Reflex, le transpalette électrique Manutan Expert, la nacelle, l'autolaveuse et les postes de charge. Leur nombre vient de `equipment` dans le plan. Les transpalettes manuels qui ne servent pas sont garés en zone d'expédition : ces places sont notre proposition.
- `src/scene/parts.ts` contient les formes de base des engins dessinés en code.
- `src/scene/livery.ts` dessine les couleurs et les logos des remorques et des conteneurs. Tous les transporteurs sont inventés. Pour en ajouter un, compléter la liste `LONG`.
- `src/scene/tins.ts` dessine les palettes de canettes, leurs marques inventées, les étiquettes et les numéros de couloir. Canettes de 33 cl en barquettes de 24 : c'est notre hypothèse, le classeur ne donne pas le format.
- `src/scene/sign.ts` contient les lettres de l'enseigne « Ducoll ». Taille et hauteur : `NAME` dans `build.ts`. Elle est sur la façade des quais et sur la façade est, et se voit avec « Walls and roof ». C'est notre proposition, le plan n'en parle pas.
- `src/scene/traffic.ts` fait rouler les véhicules de la route publique. C'est un décor.
- `src/scene/surroundings.ts` dessine la zone d'activités autour du bâtiment. Le plan des rues et des bâtiments vient d'OpenStreetMap (parc du Bois Chaland, à Lisses). `scripts/export_surroundings.py` le prépare dans `config/surroundings.json`.
- Ce décor n'est pas le terrain retenu : notre entrepôt y remplace des bâtiments réels. Les hauteurs, les couleurs, les clôtures et le parking du personnel sont inventés.
- `src/scene/sky.ts` dessine le ciel, les nuages et le soleil, et donne la direction de la lumière. La position du soleil est choisie pour l'image : elle ne suit ni l'heure ni l'orientation du terrain.
- Deux camions du matin portent un conteneur (`true` à la fin de `truck(...)` dans `sim.ts`). C'est notre hypothèse : le dossier ne donne pas l'origine des fournisseurs.
- Deux moments s'enchaînent, 150 secondes chacun : réception le matin (7 quais), expédition l'après-midi (quais 5 à 7 dans la scène : le classeur en demande 3).
- Le matin, le quai 1 décharge une remorque de colis en vrac, comme les jours chargés du classeur : 2 manutentionnaires portent les cartons jusqu'au quai, le 3e monte la palette (`manual` dans `conveyors.ts`). La vitesse de marche et le temps de prise (`CARRY`, `GRAB`) sont notre hypothèse. Avec l'option, les quais 1 à 3 font de même avec un tapis télescopique. Les autres camions arrivent sur palettes, déchargées au transpalette.
- Le matin, les canettes arrivent aux quais 5 à 7 et un chariot les emmène au stockage de masse par le passage du collecteur. L'après-midi, le passage est fermé : les canettes vont aux quais par la bande avant, au transpalette.
- L'après-midi, un chariot recharge un couloir à gravité par l'arrière (`refill` dans `model.ts`).
- Dans le plan v8, les portes font 3,70 m de large pour un pas de 3,70 m : elles se touchent. La scène met un poteau de 30 cm entre deux portes (`post` dans `build.ts`).
- Boîtes : 40 × 30 × 16 cm (`BOX` dans `model.ts`). C'est notre hypothèse, pour que les 70 boîtes du classeur tiennent sur une palette de 1,60 m. Le classeur ne donne pas leurs dimensions.
- Palette filmée = complète. Palette sans film = entamée (picking) ou montée sur place, avant la filmeuse.
- Cour à palettes : `yardStacks` garde un passage vers la porte ouest et la proportion du classeur entre piles EUR et piles 100×120. Le stock complet (82 et 26 piles) ne tient pas avec ce passage.
- Filmeuse à plateau et changeur de palettes à pinces : notre choix, le classeur ne donne pas leur type. Les emplacements dans la zone de transfert sont aussi notre choix.
- Les gestes sont accélérés et le nombre de palettes déplacées est réduit. Ce n'est pas une simulation des temps du classeur.
- La voie des camions et la route publique sont notre proposition : le JSON ne donne pas d'accès routier. Leurs positions sont dans `ROAD`, dans `model.ts`.
- `config/structure.json` : poteaux et charpente. C'est notre proposition : le JSON et le classeur n'ont aucun poteau. Ils font 18 cm, pour tenir entre deux rangées dos à dos sans perdre de place : le plan n'a que 8 places de rack de marge. Ce n'est pas un calcul de structure.
- Le stock affiché est le besoin au pic (`needs_at_peak`). Les emplacements remplis sont choisis au hasard, toujours les mêmes.
- Les pieds de la mezzanine sont placés par nous (`LEG_INSET`) : le plan n'en donne pas.
- `src/scene/office.ts` meuble la mezzanine : postes de travail, salle de réunion, coin café, rangements. Le plan ne donne que la surface, donc la disposition est notre proposition. Le nombre de postes suit `staff` dans le JSON (administratifs et superviseurs), arrondi au nombre pair. Chaque superviseur est à son bureau pendant son équipe.
- Le plan met l'escalier dans la zone « Staff entrance, stairs » (x = 86,6 à 94,1 m), loin de la mezzanine (x = 7 à 21 m). Aucun escalier n'est donc dessiné.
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
