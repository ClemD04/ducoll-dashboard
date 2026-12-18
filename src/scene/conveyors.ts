import * as T from "three";
import type { Layout, Telescopic } from "../data";
import { BOX, gravityLanes } from "./model";
import type { Person, Stance } from "./models";
import { box, C, join, pair, rod, wheel } from "./parts";
import { builderAt, type Act, type ActId, type Truck } from "./sim";

/**
 * Les tapis. Celui de picking, dans son allée, et son collecteur font partie de l'offre et du plan. Les trois tapis
 * télescopiques des quais 1 à 3 sont une option, absente au départ. Leur place vient des portes du plan en cours.
 * Le plan ne donne aucune hauteur : `TOP` est notre choix.
 * Comme le reste de la scène, chaque position est une fonction du temps `t`.
 */
const TOP = 0.92, LOW = 0.78;
/** Vitesse des tapis, et rythme des gestes en secondes. */
const FAST = 0.9, SLOW = 0.8, UNLOAD = 4, PICK = 6, STOP = SLOW * PICK;
/** Sans tapis, un carton porté à la main : vitesse de marche (m/s) et temps pour le prendre ou le poser (s). Notre hypothèse. */
const CARRY = 1.1, GRAB = 1.2;
/** Tapis télescopique : la tête, dans le bâtiment, et le bout le plus loin dans la remorque, en mètres depuis la porte. Notre proposition. */
const HEAD = 1.2, FAR = -15.5, SECTIONS = 5;
const ease = (x: number) => { const v = Math.min(1, Math.max(0, x)); return v * v * (3 - 2 * v); };
/** Un geste de prise et de pose, `u` de 0 à 1 : face à la source, demi-tour chargé, pose à 0,5, retour. */
const swing = (u: number) => (u < 0.5 ? ease((u - 0.14) / 0.32) : 1 - ease((u - 0.55) / 0.32));
const holding = (u: number) => u > 0.1 && u < 0.5;
const SOUTH = -Math.PI / 2, NORTH = Math.PI / 2;

export interface Moving { group: T.Group; update: (id: ActId, t: number) => void; dispose: () => void }
interface Hand { p: Person; load: T.Mesh }

export function conveyors(telescopic: Telescopic | null, l: Layout, acts: Record<ActId, Act>, o: {
  paint: T.Material; cartons: T.Material[]; worker: (into: T.Object3D, stance: Stance) => Person;
}): Moving {
  const group = new T.Group(), made: T.BufferGeometry[] = [], own = <G extends T.BufferGeometry>(g: G) => { made.push(g); return g; };
  const mesh = (g: T.BufferGeometry, into: T.Object3D) => { const m = new T.Mesh(g, o.paint); m.receiveShadow = true; into.add(m); return m; };
  const carton = own(new T.BoxGeometry(1, 1, 1)), { items, collector } = l.conveyors.belt_modules, end = collector.end_station;
  const hand = (into: T.Object3D): Hand => {
    const p = o.worker(into, "push"), load = new T.Mesh(carton, o.cartons); load.scale.set(BOX.w, BOX.h, BOX.l); load.position.set(0.5, 1.1, 0); p.body.add(load); return { p, load };
  };
  const stand = (h: Hand, x: number, y: number, a: number, full: boolean) => { h.p.body.position.set(x, 0, -y); h.p.body.rotation.y = a; h.load.visible = full; };
  /** Un lot de cartons en mouvement : on les place un par un, le reste est caché. */
  const stream = (into: T.Object3D, n: number) => {
    const m = new T.InstancedMesh(carton, o.cartons, n), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), p = new T.Vector3(), s = new T.Vector3(BOX.w, BOX.h, BOX.l), m4 = new T.Matrix4();
    m.frustumCulled = false; m.receiveShadow = true; m.instanceMatrix.setUsage(T.DynamicDrawUsage); into.add(m);
    return { m, begin: () => { m.count = 0; }, put: (x: number, y: number, z: number, a: number) => { if (m.count < n) m.setMatrixAt(m.count++, m4.compose(p.set(x, z + BOX.h / 2, -y), q.setFromAxisAngle(up, a + NORTH), s)); }, done: () => { m.instanceMatrix.needsUpdate = true; } };
  };

  // --- tapis télescopiques : des sections emboîtées qui sortent dans la remorque
  const day = new T.Group(); group.add(day);
  const arms = (telescopic?.items ?? []).flatMap((t) => { const d = l.dock_doors.find((q) => q.id === t.door); return d ? [{ ...t, x_center: d.x_center, y_head: HEAD, y_trailer_end: FAR }] : []; }).map((it, i) => {
    const L = (it.y_head - it.y_trailer_end) / SECTIONS + 0.25, at = new T.Group(), w = it.width / 2; group.add(at); at.position.x = it.x_center; at.rotation.y = SOUTH;
    const sections = Array.from({ length: SECTIONS }, (_, k) => {
      const h = w - k * 0.055, z = TOP - k * 0.012;
      return mesh(own(join([box(0, L, -h + 0.05, h - 0.05, z - 0.05, z, C.dark), ...pair(0, L, h - 0.05, h, z - 0.26 + k * 0.02, z + 0.05, C.orange), box(0.04, L - 0.04, -h + 0.06, h - 0.06, z - 0.22 + k * 0.02, z - 0.07, C.grey)])), at);
    });
    // châssis de la première section, posé dans l'entrepôt
    mesh(own(join([...pair(0.12, 0.95, w - 0.14, w - 0.02, 0.12, TOP - 0.2, C.orange), box(0.12, 0.95, -w + 0.1, w - 0.1, 0.16, 0.5, C.dark), ...[0.25, 0.82].flatMap((x) => [...wheel(x, w - 0.08, 0.1, 0.1, 0.08), ...wheel(x, 0.08 - w, 0.1, 0.1, 0.08)])])), at);
    const truck = acts.morning.trucks.find((t) => t.load === "loose" && l.dock_doors[t.dock].id === it.door), b = acts.morning.builders[i];
    const van = new T.Mesh(carton, o.cartons); day.add(van); van.receiveShadow = true;
    return { it, L, at, sections, truck, b, van, crew: [hand(day), hand(day)], builder: hand(day) };
  });
  const unloaded = stream(day, Math.max(1, arms.length * 14));
  /** Le front des colis dans la remorque recule pendant la matinée, et le tapis le suit. */
  const face = (i: number, k: Truck, t: number) => k.track.at(0).y + 6.2 - i * 0.9 - (t / 150) * 3.4;

  // --- sans l'option, une remorque de colis en vrac se décharge à la main (classeur, les jours chargés) :
  // 2 manutentionnaires portent les cartons jusqu'au quai, le 3e monte la palette au quai
  const belted = new Set(arms.map((a) => a.it.door)), DROP = 1.25;
  const manual = acts.morning.trucks.filter((k) => k.load === "loose" && !belted.has(l.dock_doors[k.dock].id)).map((truck, j) => {
    const i = arms.length + j, van = new T.Mesh(carton, o.cartons); day.add(van); van.receiveShadow = true;
    // un aller-retour, réglé sur la distance au milieu de la matinée
    const period = (2 * Math.max(1, DROP - face(i, truck, 75) - 0.72)) / CARRY + 2 * GRAB;
    return { i, x: l.dock_doors[truck.dock].x_center, truck, b: acts.morning.builders[i], van, period, crew: [hand(day), hand(day)], builder: hand(day) };
  });

  // --- tapis de picking, collecteur et poste de montage des commandes
  const w2 = collector.width / 2, low = (x0: number, x1: number, y0: number, y1: number) => [box(x0, x1, y0, y1, LOW - 0.05, LOW, C.dark)];
  const run = (x0: number, x1: number, y0: number, y1: number, z: number) => {
    const along = x1 - x0 > y1 - y0, e = 0.05, rails = along ? [box(x0, x1, y0 - e, y0, z - 0.18, z + 0.05, C.orange), box(x0, x1, y1, y1 + e, z - 0.18, z + 0.05, C.orange)] : [box(x0 - e, x0, y0, y1, z - 0.18, z + 0.05, C.orange), box(x1, x1 + e, y0, y1, z - 0.18, z + 0.05, C.orange)];
    const len = along ? x1 - x0 : y1 - y0, n = Math.max(1, Math.round(len / 3)), legs = Array.from({ length: n + 1 }, (_, k) => (along ? x0 : y0) + 0.12 + (k * (len - 0.24)) / n);
    return [box(x0, x1, y0, y1, z - 0.05, z, C.dark), ...rails, ...legs.flatMap((s) => (along ? [y0, y1] : [x0, x1]).map((q) => (along ? rod([s, q, 0], [s, q, z - 0.1], 0.025, C.steel) : rod([q, s, 0], [q, s, z - 0.1], 0.025, C.steel))))];
  };
  const [p0, p1, p2] = collector.path, gate = collector.gated_crossing;
  const inset = 0.05;
  mesh(own(join([
    ...items.flatMap((b) => run(b.x_center - b.width / 2 + inset, b.x_center + b.width / 2 - inset, b.y0 + w2, b.y1, TOP)),
    ...run(p0[0] - w2, p1[0] - w2, p0[1] - w2 + inset, p0[1] + w2 - inset, LOW), ...low(p1[0] - w2, p1[0] + w2, p1[1] - w2, p1[1] + w2 - inset), ...run(p2[0] - w2 + inset, p2[0] + w2 - inset, p2[1], gate.y0, LOW),
  ])), group);
  const evening = new T.Group(); group.add(evening);
  // le passage dans l'allée principale : deux tronçons relevables, articulés à chaque bord. Baissés quand les tapis tournent, levés sinon.
  // Des barrières suivent le même mouvement. Le plan demande un passage fermé, sa forme est notre choix.
  const leaf = (gate.y1 - gate.y0) / 2, hinge = LOW - 0.1, open = new T.Group(); group.add(open);
  const flap = own(join([box(0, leaf - 0.02, -w2 + inset, w2 - inset, 0.05, 0.1, C.dark), ...pair(0, leaf - 0.02, w2 - inset, w2, -0.08, 0.15, C.orange), ...[0.3, 1, 1.7].map((x) => box(x - 0.03, x + 0.03, -w2 + inset, w2 - inset, -0.05, 0.05, C.steel))]));
  const arm = own(join(Array.from({ length: 8 }, (_, i) => box((i * (leaf * 2 - 0.1)) / 8, ((i + 1) * (leaf * 2 - 0.1)) / 8, -0.04, 0.04, -0.05, 0.05, i % 2 ? C.light : C.red))));
  mesh(own(join([-1, 1].flatMap((k) => [box(gate.x + k * 1.1 - 0.09, gate.x + k * 1.1 + 0.09, gate.y0 - 0.2, gate.y0 - 0.02, 0, 1.12, C.orange), box(gate.x + k * 1.1 - 0.05, gate.x + k * 1.1 + 0.05, gate.y1 - 0.02, gate.y1 + 0.08, 0, 0.95, C.grey)]))), group);
  for (const [into, up] of [[evening, 0], [open, 1.45]] as const) {
    const hang = (g: T.BufferGeometry, x: number, y: number, z: number, way: number) => { const at = new T.Group(), m = mesh(g, at); at.position.set(x, z, -y); at.rotation.y = way; m.rotation.z = up; into.add(at); };
    hang(flap, gate.x, gate.y0, hinge, NORTH); hang(flap, gate.x, gate.y1, hinge, SOUTH);
    for (const k of [-1, 1]) hang(arm, gate.x + k * 1.1, gate.y0 - 0.02, 1, NORTH);
  }
  const pickers = items.map(() => hand(evening)), packer = hand(evening), picked = stream(evening, items.length * 16), station = acts.afternoon.builders[0];
  // au bout du tapis, une personne debout à l'est prend les cartons à `desk` et les pose sur les palettes, au sud
  const desk = { x: end.x + 1.1, y: p2[1] + 0.75 };
  // chaque préparateur sert les couloirs à gravité des deux côtés de son tapis : il monte d'un côté, contourne le bout du tapis, redescend de l'autre
  const first = l.racks.row_y0 + 2.2, stops = Math.max(1, Math.floor((Math.min(...items.map((b) => b.y1 - 1.5), ...gravityLanes(l).slice(-1).map((q) => q.y)) - first) / STOP));
  const tail = (x: number) => p1[0] - x + (p1[1] - desk.y);
  /** La tournée : les arrêts côté ouest (`side` -1), un bloc entier pour contourner le bout du tapis (`trip`), puis le côté est. Il revient par le même chemin, car le collecteur ferme l'autre bout. */
  const bank = (side: number) => Array.from({ length: stops + 1 }, (_, k) => ({ side, y: first + k * STOP, trip: false })), west = bank(-1), east = bank(1), trip = { side: 0, y: 0, trip: true };
  const tour = [...west, trip, ...[...east].reverse(), ...east.slice(1), trip, ...west.slice(1).reverse()];
  const stop = (i: number, b: number) => tour[(((b + i * 3) % tour.length) + tour.length) % tour.length];
  // les départs sont réglés pour que les cartons de chaque allée arrivent l'un après l'autre sur le collecteur
  const phase = items.map((b, i) => (i * PICK) / items.length - (first - b.y0 + tail(b.x_center)) / SLOW);

  function morning(t: number) {
    unloaded.begin();
    arms.forEach(({ it, L, at, sections, truck, b, van, crew, builder }, i) => {
      if (!truck) { van.visible = false; return; }
      const tip = (s: number) => face(i, truck, s) + 1.35, reach = it.y_head - tip(t), front = truck.track.at(0).y - 1.5, f = face(i, truck, t);
      at.position.z = -it.y_head; sections.forEach((m, k) => { m.position.x = (k * (reach - L)) / (SECTIONS - 1); });
      van.position.set(it.x_center, 1.18, -(front + f) / 2); van.scale.set(2.36, 2.34, f - front);
      let last = -9;
      crew.forEach((h, k) => {
        const off = (k * UNLOAD) / 2 + i * 0.7, side = k ? 1 : -1, u = (((t - off) / UNLOAD + 0.5) % 1 + 1) % 1;
        stand(h, it.x_center + side * 0.58, f + 0.72, SOUTH + side * Math.PI * swing(u), holding(u));
        for (let n = Math.floor((t - off) / UNLOAD); n > (t - off) / UNLOAD - 7; n--) {
          const t0 = n * UNLOAD + off, y0 = tip(t0) + 0.2, y = y0 + (t - t0) * FAST;
          if (y < it.y_head - 0.1) unloaded.put(it.x_center + side * 0.2, y, TOP, NORTH); else { last = Math.max(last, t0 + (it.y_head - 0.1 - y0) / FAST); break; }
        }
      });
      const v = Math.min(1, 0.12 + (t - last) / (UNLOAD / 2)), { side } = builderAt(b, t);
      stand(builder, it.x_center, 1.9, SOUTH + side * (Math.PI / 2 + 0.35) * swing(v), holding(v));
    });
    unloaded.done();
    manual.forEach(({ i, x, truck, b, van, period, crew, builder }) => {
      const front = truck.track.at(0).y - 1.5, f = face(i, truck, t), from = f + 0.72, walk = period / 2 - GRAB;
      van.position.set(x, 1.18, -(front + f) / 2); van.scale.set(2.36, 2.34, f - front);
      let last = -9;
      crew.forEach((h, k) => {
        // les deux porteurs, décalés d'un demi-tour : prise face aux cartons, marche chargé, pose au quai, retour à vide
        const off = (k * period) / 2 + i * 0.7, s = (t - off) / period, u = s - Math.floor(s), at = u * period, lane = x + (k ? 0.55 : -0.55);
        last = Math.max(last, (Math.floor(s) + (at >= walk + GRAB * 1.5 ? 0 : -1)) * period + off + walk + GRAB * 1.5);
        if (at < GRAB) { stand(h, lane, from, SOUTH, at > GRAB / 2); h.p.walk(0, 0); }
        else if (at < GRAB + walk) { const y = from + (DROP - from) * ((at - GRAB) / walk); stand(h, lane, y, NORTH, true); h.p.walk(y * 4.2, 0.9); }
        else if (at < 2 * GRAB + walk) { stand(h, lane, DROP, NORTH, at < GRAB * 1.5 + walk); h.p.walk(0, 0); }
        else { const y = DROP + (from - DROP) * ((at - 2 * GRAB - walk) / walk); stand(h, lane, y, SOUTH, false); h.p.walk(y * 4.2, 0.9); }
      });
      const v = Math.min(1, 0.12 + (t - last) / (period / 4)), { side } = builderAt(b, t);
      stand(builder, x, 1.9, SOUTH + side * (Math.PI / 2 + 0.35) * swing(v), holding(v));
    });
  }

  function afternoon(t: number) {
    // en dehors de la réception, les tapis télescopiques sont repliés derrière la porte
    for (const { L, at, sections } of arms) { at.position.z = -(L + 0.05); sections.forEach((m, k) => { m.position.x = -k * 0.004; }); }
    picked.begin(); let last = -9;
    items.forEach((b, i) => {
      const s = (t - phase[i]) / PICK + 0.5, n = Math.floor(s), u = s - n, block = Math.floor(n / 4), off = b.width / 2 + 0.3, slot = n - block * 4;
      const round = stop(i, block).trip, { side, y: from } = stop(i, round ? block - 1 : block), soon = stop(i, block + 1), next = soon.trip ? stop(i, block + 2) : soon, to = next.y, h = pickers[i], x = b.x_center + side * off;
      if (round || slot === 3) {
        // un pas entre deux arrêts dure un temps de prise, le tour du tapis en dure cinq
        const long = next.side === side ? PICK : 5 * PICK, done = (u + (round ? slot + 1 : 0)) * PICK, away = ease(done / 0.84), back = ease((done - long + 0.84) / 0.84), go = ease((done - 0.6) / (long - 1.2)), stride = done > 0.7 && done < long - 0.7 ? 0.9 : 0;
        if (next.side === side) {
          const y = from + (to - from) * go, turn = (away - back) * Math.sign(to - from) * NORTH;
          stand(h, x, y, side > 0 ? turn : Math.PI - turn, false); h.p.walk(y * 4.2, stride);
        } else {
          // le tour du bout du tapis : on monte, on traverse, on redescend, avec deux virages arrondis
          const up = b.y1 + 0.55 - from, d = go * (2 * up + 2 * off), bend = (at: number) => ease((d - at + 0.3) / 0.6), turn = Math.PI - (away + bend(up) + bend(up + 2 * off) - back) * NORTH;
          stand(h, x - side * Math.min(2 * off, Math.max(0, d - up)), from + Math.min(d, up) - Math.max(0, d - up - 2 * off), side < 0 ? turn : Math.PI - turn, false); h.p.walk(d * 4.2, stride);
        }
      } else { stand(h, x, from, side > 0 ? Math.PI * swing(u) : Math.PI * (1 - swing(u)), holding(u)); h.p.walk(0, 0); }
      for (let k = n; k > n - 16; k--) {
        const q = Math.floor(k / 4), t0 = k * PICK + phase[i]; if (k - q * 4 === 3 || stop(i, q).trip || t < t0) continue;
        const down = stop(i, q).y - b.y0, d = (t - t0) * SLOW, across = p1[0] - b.x_center, south = p1[1] - desk.y;
        if (d < down) picked.put(b.x_center, b.y0 + down - d, TOP - (TOP - LOW) * ease((d - down + 0.5) / 0.4), NORTH);
        else if (d < down + across) picked.put(b.x_center + d - down, p0[1], LOW, 0);
        else if (d < down + across + south) picked.put(p1[0], p1[1] - (d - down - across), LOW, NORTH);
        else last = Math.max(last, t0 + (down + across + south) / SLOW);
      }
    });
    picked.done();
    const v = Math.min(1, 0.12 + (t - last) / (PICK / items.length)), { side } = builderAt(station, t);
    const step = station.x + side * (station.side ?? 0) - desk.x, moved = swing(v);
    stand(packer, desk.x + step * moved, desk.y, Math.PI + NORTH * moved, holding(v)); packer.p.walk((desk.x + step * moved) * 4.2, Math.abs(step) > 0.5 && moved > 0.02 && moved < 0.98 ? 0.8 : 0);
  }

  return {
    group,
    update: (id, t) => { day.visible = open.visible = id === "morning"; evening.visible = !day.visible; (day.visible ? morning : afternoon)(t); },
    dispose: () => { made.forEach((g) => g.dispose()); unloaded.m.dispose(); picked.m.dispose(); },
  };
}
