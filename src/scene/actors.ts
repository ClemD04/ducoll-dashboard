import * as T from "three";
import type { Layout, Telescopic } from "../data";
import { boxSkin, instances } from "./build";
import { DECK, pile, WIDE, YARD, type Goods } from "./model";
import { crew, piece, type Models, type Person, type Stance } from "./models";
import { body, CONTAINERS, lining, liveries, own as plain, shell, uncover, VANS, type Cell } from "./livery";
import { axle, box, C, join, pair, palletWood, tint } from "./parts";
import { brandOf, crate, tinSkin } from "./tins";
import { chargingPost, electricJack, platformLift, reachTruck, scrubber } from "./machines";
import { traffic } from "./traffic";
import { conveyors } from "./conveyors";
import { cargoAt, DURATION, ease, filmed, plan, REAR, RISE, WRAP, type Act, type ActId, type Pose, type Track } from "./sim";

/**
 * Les engins et les personnes. Camions, transpalettes manuels et opérateurs viennent des modèles de l'équipe ;
 * la remorque, la filmeuse et le changeur de palettes sont dessinés ici ; chariot, transpalette électrique, nacelle et autolaveuse, dans machines.ts.
 * Repère local : x vers l'avant, y vers la gauche, z vers le haut, en mètres. Chaque pièce mobile est un objet à part.
 */
function shapes() {
  const G = YARD, hub = G + 0.5;
  // sous la cabine du modèle : longerons, réservoirs, sellette et feux
  const chassis = join([
    ...pair(-1.3, 2.6, 0.36, 0.48, G + 0.6, G + 0.85, C.grey), ...pair(0.5, 1.75, 0.6, 1.2, G + 0.35, G + 0.9, C.steel, 0.12), box(-0.5, 0.5, -0.45, 0.45, G + 0.85, G + 0.98, C.dark),
    ...pair(-1.05, 0.45, 0.85, 1.24, G + 1.08, G + 1.12, C.dark), ...pair(-1.32, -1.28, 0.7, 1.1, G + 0.65, G + 0.8, C.red), ...axle(-0.3, 0.7, G + 0.54, 0.54, 0.3),
  ]);
  // remorque fourgon de 13,60 m, creuse : on voit l'intérieur depuis le quai
  const trailer = (c: Cell) => join([shell(-REAR, 1.626, 0, 2.806, 1.279, c), ...[
    box(-REAR, 1.6, -1.27, 1.27, -0.14, 0, C.grey), lining(-REAR, 1.626, 0, 2.806, 1.279, 0.05, C.light),
    ...pair(-REAR, 1.6, 1.275, 1.29, -0.14, 0, C.steel), ...pair(-REAR, 1.2, 0.4, 0.52, -0.5, -0.14, C.grey),
    ...pair(-5.6, -1.6, 1.18, 1.22, G + 0.35, -0.2, C.steel), ...pair(-1.3, -1.15, 0.7, 0.85, G + 0.12, -0.14, C.grey), box(-REAR + 0.02, -REAR + 0.14, -1.2, 1.2, G + 0.45, G + 0.62, C.steel),
    ...pair(-REAR - 0.02, -REAR + 0.04, 0.8, 1.2, G + 0.66, G + 0.82, C.red), ...[-1.31, 0, 1.31].flatMap((d) => axle(-7.7 + d, 1.05, hub, 0.5, 0.36)),
  ].map(plain)]);
  // caisse du conteneur : le châssis vient du modèle, les parois et les portes sont redessinées
  const container = (c: Cell) => join([shell(-REAR, 1.606, -0.12, 2.746, 1.281, c), body(lining(-REAR, 1.606, -0.12, 2.746, 1.281, 0.045, "#8b8f94"), c), plain(box(-REAR, 1.6, -1.235, 1.235, -0.12, 0, "#6f5334"))]);
  const leaf = (c: Cell, low = 0.02) => join([body(box(-0.05, 0, 0, 1.25, low, 2.74, "#ffffff"), c), ...[0.35, 0.85].flatMap((y) => [box(-0.08, -0.05, y, y + 0.04, low + 0.03, 2.7, C.steel), box(-0.1, -0.05, y - 0.05, y + 0.09, 1.05, 1.1, C.steel)]).map(plain)]);

  const base = join([box(-0.95, 0.95, -0.95, 0.95, 0, 0.05, C.grey), box(1.15, 1.45, -0.28, 0.28, 0, 2.35, C.orange, 0.04), box(0.95, 1.2, -0.12, 0.12, 0, 0.12, C.dark)]);
  const disc = tint(new T.CylinderGeometry(0.86, 0.86, 0.03, 36).translate(0, 0.065, 0), C.steel);
  const film = tint(new T.CylinderGeometry(0.11, 0.11, 0.5, 16).translate(1.04, 0, 0), C.light);

  // changeur de palettes : deux plaques serrent la charge et la lèvent, le temps de remplacer la palette. Ouvert vers l'arrière.
  const press = join([
    box(-0.75, 1.15, -1.15, 1.15, 0, 0.02, C.grey), ...pair(0.85, 1.1, 0.85, 1.1, 0.02, 2.2, C.orange, 0.03), box(0.88, 1.07, -0.85, 0.85, 1.98, 2.16, C.orange), box(0.9, 1.05, -0.85, 0.85, 0.02, 0.2, C.orange),
    box(0.93, 1.02, -0.85, 0.85, 1.2, 1.26, C.steel), box(0.86, 1.08, -1.4, -1.14, 0.9, 1.4, C.dark, 0.03), box(0.83, 0.87, -1.34, -1.2, 1.22, 1.32, C.lamp), ...pair(-0.75, 0.85, 1.1, 1.15, 0.02, 0.08, C.lamp),
  ]);
  const plate = join([box(-0.6, 0.6, 0, 0.05, 0.22, 1.5, C.steel), box(-0.6, 0.6, 0.05, 0.1, 0.5, 0.62, C.dark), box(-0.6, 0.6, 0.05, 0.1, 1.1, 1.22, C.dark), box(0.6, 0.92, 0.02, 0.1, 0.5, 0.62, C.dark), box(0.6, 0.92, 0.02, 0.1, 1.1, 1.22, C.dark)]);
  return { press, plate, chassis, trailer, container, leaf, ...reachTruck(), ejack: electricJack(), lift: platformLift(), scrubber: scrubber(), charger: chargingPost(), base, disc, film };
}

/** Réunit des pièces de modèles et de code : mêmes attributs, sans index, avec une teinte facultative. */
function fuse(parts: { g: T.BufferGeometry; tint?: string }[]) {
  const list = parts.map(({ g, tint: c }) => {
    const n = new T.BufferGeometry(), f = g.index ? g.toNonIndexed() : g;
    for (const k of ["position", "normal", "color"]) n.setAttribute(k, f.getAttribute(k).clone());
    if (c) { const q = new T.Color(c), a = n.getAttribute("color"); for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * q.r, a.getY(i) * q.g, a.getZ(i) * q.b); }
    if (f !== g) f.dispose();
    return n;
  });
  return join(list);
}

/** La cabine verte du porte-conteneur, dans une autre couleur, sans les initiales posées sur ses portes. */
function repaint(g: T.BufferGeometry, color: string) {
  const n = new T.BufferGeometry(), from = g.getAttribute("color"), p = g.getAttribute("position"), to = new Float32Array(from.count * 3), c = new T.Color(color), q = g.index!;
  for (const k of ["position", "normal"]) n.setAttribute(k, g.getAttribute(k));
  const green = (i: number) => { const [r, v, b] = [from.getX(i), from.getY(i), from.getZ(i)]; return v > 0.02 && v >= r && v > b * 1.6 ? v : 0; };
  const door = (i: number) => Math.abs(p.getZ(i)) > 1 && p.getX(i) > 2 && p.getX(i) < 3.4 && p.getY(i) > 0.3 && p.getY(i) < 1.1, letter = (i: number) => door(i) && !green(i) && from.getZ(i) > 0.15;
  // le vert de la porte sert de référence : il devient la couleur demandée, et les nuances restent
  const list = Array.from({ length: from.count }, (_, i) => (door(i) ? green(i) : 0)).filter(Boolean).sort((a, b) => a - b), full = list[list.length >> 1] || 1;
  for (let i = 0; i < from.count; i++) { const v = green(i), k = Math.min(1.2, v / full); to.set(v ? [c.r * k, c.g * k, c.b * k] : [from.getX(i), from.getY(i), from.getZ(i)], i * 3); }
  const keep: number[] = [];
  for (let i = 0; i < q.count; i += 3) { const t = [q.getX(i), q.getX(i + 1), q.getX(i + 2)]; if (!t.every(letter)) keep.push(...t); }
  return n.setIndex(keep).setAttribute("color", new T.BufferAttribute(to, 3));
}

export interface Actors { group: T.Group; doors: (act: ActId, t: number) => number[]; update: (act: ActId, t: number) => void; dispose: () => void }

/** Tenue du superviseur : gilet jaune à bandes grises et casque bleu, au lieu du gilet orange et du casque blanc. Seules ces deux zones de l'image changent. */
function chiefSkin(base: T.MeshStandardMaterial) {
  const src = base.map!.image as CanvasImageSource & { width: number }, n = src.width, e = document.createElement("canvas"); e.width = e.height = n;
  const c = e.getContext("2d", { willReadFrequently: true })!; c.drawImage(src, 0, 0);
  const tint = (x: number, y: number, w: number, h: number, dye: (r: number, g: number, b: number) => [number, number, number] | null) => {
    const im = c.getImageData(x * n, y * n, w * n, h * n), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const k = dye(d[i], d[i + 1], d[i + 2]); if (k) [d[i], d[i + 1], d[i + 2]] = k; }
    c.putImageData(im, x * n, y * n);
  };
  tint(0, 0, 0.46, 0.34, (r, g, b) => (r - b < 90 ? null : g > r * 0.75 ? [r * 0.95, r * 0.97, r] : [r * 0.86, r * 0.95, r * 0.1]));
  tint(0.238, 0.518, 0.322, 0.218, (r, g, b) => (Math.min(r, g, b) < 95 || Math.max(r, g, b) - Math.min(r, g, b) > 26 ? null : [r * 0.1, g * 0.38, b * 0.86]));
  const map = new T.CanvasTexture(e); map.flipY = false; map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  const m = base.clone(); m.map = map; return m;
}

export function actors(l: Layout, size: Goods, models: Models, option: Telescopic | null = null): Actors {
  const group = new T.Group(), g = shapes(), acts = plan(l, size, option), made: T.BufferGeometry[] = [];
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08 });
  // les ombres du bâtiment sont calculées une fois : les engins ont une ombre simple, posée au sol
  const shade = new T.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = (q: T.BufferGeometry, into: T.Object3D, m0: T.Material = paint) => { const m = new T.Mesh(q, m0); m.receiveShadow = true; into.add(m); return m; };
  const shadow = (into: T.Object3D, x0: number, x1: number, w: number, z: number) => { const m = new T.Mesh(flat, shade); m.position.set((x0 + x1) / 2, z, 0); m.scale.set(x1 - x0, 1, w); m.renderOrder = 1; into.add(m); };
  const own = (q: T.BufferGeometry) => { made.push(q); return q; };
  const skin = liveries().paint, cabs = VANS.map(({ cab: c }) => own(fuse([{ g: piece(models.truck, "paint").geometry, tint: c }, { g: piece(models.truck, "rest").geometry }, { g: g.chassis }])));
  const hulls = VANS.map(({ cell: c }) => ({ box: own(g.trailer(c)), leaf: own(g.leaf(c)) })), frame = piece(models.container, "trailer"), base = own(uncover(frame.geometry, frame.matrix, [-REAR - 0.01, 1.61, -0.11, 2.75, 1.281])), crates = CONTAINERS.map(({ cell: c, cab }) => ({ cab: own(repaint(piece(models.container, "tractor").geometry, cab)), box: own(g.container(c)), leaf: own(g.leaf(c, -0.1)) }));
  // le timon du modèle est vertical : on l'incline vers l'opérateur
  const handle = piece(models.jack, "handle").geometry.clone().translate(0.53, -0.3, 0).rotateZ(0.2).translate(-0.53, 0.3, 0);
  const jack = own(fuse([{ g: piece(models.jack, "body").geometry }, { g: handle }])), rest = own(fuse([{ g: piece(models.jack, "body").geometry }, { g: piece(models.jack, "handle").geometry }])); handle.dispose();
  /* une femme, un homme, à tour de rôle, dans l'ordre où la scène les crée */ const team = [crew(models.workerWoman, 1.75), crew(models.worker)], people: Person[] = [], chiefs: Person[] = [], vest = chiefSkin(piece(models.worker, "body").material), road = traffic(l, models, (...a) => shadow(...a)); group.add(road.group);
  const worker = (into: T.Object3D, stance: Stance) => { const p = team[people.length % 2](stance); people.push(p); if (stance !== "sit") shadow(p.body, -0.22, 0.22, 0.46, 0.016); into.add(p.body); return p; };
  const boss = (into: T.Object3D) => {
    const p = team[1]("stand"); chiefs.push(p); shadow(p.body, -0.22, 0.22, 0.46, 0.016); into.add(p.body);
    p.body.traverse((o) => { const m = o as T.Mesh; if (m.isMesh && m.name === "body") m.material = vest; }); return p;
  };
  const skins = { film: boxSkin(true), bare: boxSkin(false), can: tinSkin(brandOf(-1)) }, layers = Math.ceil(size.boxes / 8), tall = size.h - DECK;
  const tin = own(crate()), wood = own(palletWood(size.l, size.w, DECK)), broad = own(palletWood(size.l, WIDE, DECK, "#a9a08f", "#7d7568")), shadeOf = new T.Color("#ffffff");

  function stage(a: Act) {
    const root = new T.Group(); group.add(root);
    const trucks = a.trucks.map((t, i) => {
      // chaque camion porte les couleurs d'un autre transporteur : la cabine et la remorque vont ensemble
      const before = a.trucks.slice(0, i).filter((q) => q.box === t.box).length, kind = t.box ? before % CONTAINERS.length : (before * 3 + (a.id === "morning" ? 0 : 2)) % VANS.length, hull = (t.box ? crates : hulls)[kind];
      const cab = new T.Group(), van = new T.Group(); root.add(cab, van);
      const add = (name: string, into: T.Object3D) => { const m = piece(models.container, name).clone(); m.receiveShadow = true; into.add(m); return m; };
      if (t.box) { add("tractor", cab).geometry = crates[kind].cab; add("trailer", van).geometry = base; }
      else mesh(cabs[kind], cab);
      mesh(hull.box, van, skin);
      shadow(cab, -1.3, 4.5, 2.4, YARD + 0.03); shadow(van, -REAR, 1.6, 2.5, YARD + 0.03);
      const leaves = [1, -1].map((s) => { const p = new T.Group(); p.position.set(-REAR, 0, -1.26 * s); van.add(p); if (s > 0) p.scale.z = -1; mesh(hull.leaf, p, skin); return p; });
      // les colis en vrac, contre la paroi avant : le volume restant après 18 palettes
      if (t.load === "bulk") { const b = new T.Mesh(own(new T.BoxGeometry(1, 1, 1)), skins.bare); b.position.set(-1.2, 0.79, 0); b.scale.set(5.3, 1.57, 2.36); van.add(b); }
      return { t, cab, van, leaves };
    });
    const movers = a.movers.map((k) => {
      const at = new T.Group(); root.add(at);
      if (k.kind === "reach") {
        mesh(g.truck, at); shadow(at, -1.25, 0.6, 1.35, 0.016);
        const mast = new T.Group(); at.add(mast); mesh(g.outer, mast);
        const middle = mesh(g.middle, mast), inner = mesh(g.inner, mast), carriage = mesh(g.carriage, mast);
        /* assis de côté : le dos à droite, les commandes à gauche */ const driver = worker(at, "sit").body; driver.position.set(-0.74, 0.88, 0.26); driver.rotation.y = Math.PI / 2;
        return { k, at, mast, middle, inner, carriage };
      }
      mesh(k.kind === "ejack" ? g.ejack : jack, at); shadow(at, k.kind === "ejack" ? -0.75 : -0.4, 1, 0.62, 0.016);
      return { k, at, walker: worker(root, "push") };
    });
    const idle = a.people.map((p) => { const w = p.boss ? boss(root) : worker(root, "stand"); w.body.position.set(p.x, 0, -p.y); w.body.rotation.y = p.h; return w; });
    // les palettes et les blocs de boîtes sont replacés à chaque image : `batch` compte ceux qui servent
    const batch = (m: T.InstancedMesh) => ({ m, put: (x: T.Matrix4, tone = 0.5) => { m.setMatrixAt(m.count, x); m.setColorAt(m.count++, shadeOf.setScalar(0.82 + 0.26 * tone)); } });
    const n = a.cargo.length, blocks = (kind: keyof typeof skins, each: number) => batch(instances(Array.from({ length: n * each }, () => new T.Matrix4()), skins[kind], false, kind === "can" ? tin : undefined));
    const sets = { eur: batch(new T.InstancedMesh(wood, paint, n)), wide: batch(new T.InstancedMesh(broad, paint, n)), film: blocks("film", 3), bare: blocks("bare", 3), can: blocks("can", 1) };
    for (const { m } of Object.values(sets)) { m.setColorAt(0, shadeOf); m.frustumCulled = false; m.receiveShadow = true; m.instanceMatrix.setUsage(T.DynamicDrawUsage); root.add(m); }
    // filmeuse, présente toute la journée
    const wrap = new T.Group(); wrap.position.set(a.table[0], 0, -a.table[1]); wrap.rotation.y = Math.PI / 2; /* mât côté racks, ouverte vers les quais */ mesh(g.base, wrap); const disc = mesh(g.disc, wrap), film = mesh(g.film, wrap); root.add(wrap);
    const press = new T.Group(); press.position.set(a.changer.at[0], 0, -a.changer.at[1]); press.rotation.y = Math.PI / 2; mesh(g.press, press); root.add(press);
    const plates = [1, -1].map((k) => { const m = mesh(g.plate, press); m.scale.z = k; return m; });
    return { a, root, trucks, movers, idle, sets, disc, film, plates };
  }
  const stages: Record<ActId, ReturnType<typeof stage>> = { morning: stage(acts.morning), afternoon: stage(acts.afternoon) };

  const put = (o: T.Object3D, x: number, y: number, h: number) => { o.position.set(x, 0, -y); o.rotation.y = h; };
  // les engins qui ne servent pas sont garés : le compte de chaque engin est celui du classeur. Les places sont notre proposition
  const E = l.equipment, zone = (id: string) => l.zones.find((z) => z.id === id)!, ship = zone("ship"), charge = zone("charge");
  const spare = (a: Act) => Math.max(0, E.manual_pallet_jacks.count - a.movers.filter((k) => k.kind === "jack").length);
  const bays = Math.max(spare(acts.morning), spare(acts.afternoon)), PITCH = 0.9, bay = (i: number) => ship.x0 + 3.6 + i * PITCH;
  for (const { a, root } of Object.values(stages)) for (let i = 0; i < spare(a); i++) { const p = new T.Group(); put(p, bay(i), 1.4, -Math.PI / 2); mesh(rest, p); shadow(p, -0.6, 1, 0.6, 0.016); root.add(p); }
  // marquage au sol des places, contre la façade, entre deux sorties de secours
  mesh(own(join([...Array.from({ length: bays + 1 }, (_, i) => bay(i - 0.5)).map((x) => box(x - 0.025, x + 0.025, 0.3, 2.2, 0, 0.012, "#e8eaee")), box(bay(-0.5) - 0.025, bay(bays - 0.5) + 0.025, 2.2, 2.25, 0, 0.012, "#e8eaee")])), group);
  // local de charge : un poste et une batterie de rechange par chariot, puis la nacelle et l'autolaveuse
  const stand = (q: T.BufferGeometry, x: number, y: number, h: number, [a, b, w]: [number, number, number]) => { const p = new T.Group(); put(p, x, y, h); mesh(q, p); shadow(p, a, b, w, 0.016); group.add(p); };
  for (let i = 0; i < E.reach_trucks.count; i++) stand(g.charger, charge.x0 + 1.5 + i * 2.2, charge.y0 + 0.15, Math.PI / 2, [0, 0.5, 1.8]);
  for (let i = 0; i < E.aerial_platform.count; i++) stand(g.lift, charge.x1 - 0.8 - i, charge.y1 - 1.2, -Math.PI / 2, [-0.7, 0.7, 0.8]);
  for (let i = 0; i < E.floor_scrubber.count; i++) stand(g.scrubber, charge.x1 - 2.3 - i, charge.y1 - 1, -Math.PI / 2, [-0.5, 0.45, 0.5]);

  const belts = conveyors(option, l, acts, { paint, cartons: skins.bare, worker }); group.add(belts.group);

  const stride = (w: Person, k: Track, t: number, p: Pose) => {
    const v = Math.min(1, Math.abs(k.at(t + 0.06).s - k.at(t - 0.06).s) / 0.15), still = v < 0.02;
    w.walk(p.s * 4.2, still ? 0 : v);
  };
  const m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), pos = new T.Vector3(), scale = new T.Vector3();

  function update(id: ActId, t: number) {
    road.update(t); belts.update(id, t);
    for (const key of Object.keys(stages) as ActId[]) stages[key].root.visible = key === id;
    const s = stages[id];
    for (const { t: k, cab, van, leaves } of s.trucks) {
      const on = t >= k.track.from && t <= k.track.gone; cab.visible = van.visible = on; if (!on) continue;
      const p = k.track.at(t); put(cab, p.x, p.y, p.h); put(van, p.x, p.y, p.h2);
      // les portes arrière s'ouvrent dans la cour, juste avant la marche arrière, et se referment après le départ
      const o = Math.min(ease((t - k.opens) / 1.4), 1 - ease((t - k.leaves - 3) / 1.2));
      leaves[0].rotation.y = -o * 4.66; leaves[1].rotation.y = o * 4.66;
    }
    for (const m of s.movers) {
      const p = m.k.at(t); put(m.at, p.x, p.y, p.h);
      if (m.mast) {
        m.mast.position.x = p.reach; m.carriage.position.y = p.lift;
        const rise = Math.max(0, p.lift - 1.05); m.inner.position.y = rise; m.middle.position.y = rise / 2;
      }
      if (m.walker) {
        // au picking, l'opérateur lâche le timon, va au rack et revient
        const back = m.k.kind === "ejack" ? -1.38 : -1.08, a = Math.abs(p.step), bx = back + a * 0.75, by = p.step * 0.82, c = Math.cos(p.h), si = Math.sin(p.h);
        put(m.walker.body, p.x + bx * c - by * si, p.y + bx * si + by * c, p.h + (p.step * Math.PI) / 2);
        if (a > 0.01 && a < 0.99) m.walker.walk(a * 9, 0.9); else stride(m.walker, m.k, t, p);
      }
    }
    s.idle.forEach((w, i) => { const p = s.a.people[i]; w.body.rotation.y = p.h + Math.sin(t * 0.8 + i * 2) * (p.boss ? 0.15 : 0.55); if (p.boss) w.live(t); });
    const { eur, wide, film, bare, can } = s.sets, all = [eur, wide, film, bare, can];
    for (const { m } of all) m.count = 0;
    for (const c of s.a.cargo) {
      const p = cargoAt(c, t); if (!p) continue;
      q.setFromAxisAngle(up, p.h);
      if (c.deck !== "none") (c.deck === "wide" ? wide : eur).put(m4.compose(pos.set(p.x, p.z, -p.y), q, scale.set(1, 1, 1)));
      if (c.kind === "can") { can.put(m4.compose(pos.set(p.x, p.z + DECK + tall / 2, -p.y), q, scale.set(size.l - 0.04, tall - 0.01, size.w - 0.04)), c.tone); continue; }
      if (!p.load) continue;
      const cs = Math.cos(p.h), sn = Math.sin(p.h);
      for (const b of pile(p.load, 4, 2, Math.floor(filmed(c, t) * layers + 1e-6))) {
        const u = (b.u0 + b.u1) / 2, v = (b.v0 + b.v1) / 2;
        (b.film ? film : bare).put(m4.compose(pos.set(p.x + u * cs - v * sn, p.z + DECK + (b.z0 + b.z1) / 2, -(p.y + u * sn + v * cs)), q, scale.set(b.u1 - b.u0, b.z1 - b.z0, b.v1 - b.v0)), c.tone);
      }
    }
    for (const { m } of all) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    // changeur : les plaques serrent, montent avec la charge, redescendent et s'ouvrent
    const grip = s.a.changer.grips.find((g) => t >= g.close && t <= g.open + 1), shut = grip ? Math.min(ease(t - grip.close), 1 - ease(t - grip.open)) : 0, raised = grip ? Math.min(ease(t - grip.rise), 1 - ease(t - grip.fall)) * RISE : 0;
    s.plates.forEach((m, i) => m.position.set(0, raised, (i ? 1 : -1) * (0.7 - shut * 0.29)));
    // le plateau tourne avec la palette, et le film monte puis descend
    const on = s.a.cargo.map((c) => [...c.moves].reverse().find((v) => v.t <= t)).find((v) => v?.spin), run = on ? t - Math.max(on.t, 0) : 99;
    s.disc.rotation.y = on ? Math.min(run, WRAP) * 3 : 0; s.film.position.y = 0.45 + (run < WRAP ? (1 - Math.cos(run)) * 0.5 : 0);
  }
  /** Ouverture de chaque porte de quai, de 0 à 1 : ouverte seulement quand un camion est à quai. */
  const doors = (id: ActId, t: number) => l.dock_doors.map((_, i) => Math.max(0, ...stages[id].a.trucks.filter((k) => k.dock === i).map((k) => Math.min(ease((t - k.docked) / 1.6), ease((k.leaves - 0.3 - t) / 1.6)))));
  const dispose = () => {
    [...people, ...chiefs].forEach((p) => p.dispose()); belts.dispose(); road.dispose();
    [...made, flat, ...Object.values(g).filter((x): x is T.BufferGeometry => x instanceof T.BufferGeometry)].forEach((x) => x.dispose());
    for (const s of Object.values(stages)) Object.values(s.sets).forEach((k) => k.m.dispose());
    for (const m of [...new Set([...skins.film, ...skins.bare]), paint, shade, vest] as T.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose(); }
  };
  return { group, doors, update, dispose };
}
export { DURATION };
