import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, DynamicDrawUsage, ExtrudeGeometry, Group, HemisphereLight, InstancedMesh, LineBasicMaterial,
  LineLoop, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, Points, PointsMaterial, ShadowMaterial, Shape, Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ACCENT, type Data } from "../data";
import { DEPTS, route, SAMPLES, SIZE, type Route } from "./geo";
import { key, tone, VOID } from "./scale";

type Row = Data["network"][number];
/** Hauteurs, en unités de carte (la France fait environ 600 unités). Au-dessus du socle, la hauteur suit la population. */
const FLOOR = 4, TALLEST = 46;
const WAITING = "#2b3266";
/** Heures de route par seconde d'écran, pour les camions qui tournent en continu, et durée d'un cycle. */
export const PACE = 0.65, CYCLE = 24;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Un petit semi-remorque, le nez vers +z. */
function truckShape() {
  const part = (w: number, h: number, l: number, y: number, z: number, c: string) => {
    const g = new BoxGeometry(w, h, l).translate(0, y, z), rgb = new Color(c), n = g.attributes.position.count;
    g.setAttribute("color", new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [rgb.r, rgb.g, rgb.b]).flat()), 3));
    return g;
  };
  const parts = [part(3.6, 3.8, 8.4, 2.9, -1.8, "#ffffff"), part(3.4, 3, 2.6, 2.4, 4.2, ACCENT), part(3, 1, 10, 0.6, -0.4, "#15151a")];
  const g = mergeGeometries(parts); parts.forEach((p) => p.dispose());
  return g;
}

export interface Pose { hours: number; ambient: number | null; focus: string | null; /** Le trajet suivi repart en boucle, à partir de `since`. */ picked: string | null; since: number; rise: number; still: boolean }

export function relief(rows: Row[]) {
  const group = new Group(), data = new Map(rows.map((r) => [key(r.department), r])), top = Math.max(...rows.map((r) => r.population));
  const trash: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };

  const edge = keep(new LineBasicMaterial({ color: "#0a0b1c" })), lit = keep(new LineBasicMaterial({ color: "#ffffff" }));
  const blocks = DEPTS.map((d) => {
    const row = data.get(d.key), color = new Color(row ? tone(row.hours) : VOID), mat = keep(new MeshLambertMaterial({ color: row ? WAITING : VOID }));
    const shapes = d.rings.map((r) => new Shape(r.map(([x, y]) => new Vector2(x, -y))));
    const mesh = new Mesh(keep(new ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false })), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.key = d.key;
    const lines = d.rings.map((r) => { const l = new LineLoop(keep(new BufferGeometry().setFromPoints(r.map(([x, y]) => new Vector3(x, -y, 1)))), edge); l.renderOrder = 1; mesh.add(l); return l; });
    group.add(mesh);
    return { d, row, mesh, mat, lines, color, full: row ? FLOOR + 3 + (row.population / top) * TALLEST : FLOOR, h: 0.5, glow: 0 };
  });
  const index = new Map(blocks.map((b, i) => [b.d.key, i])), site = blocks.find((b) => b.row?.hours === 0);
  const waiting = new Color(WAITING), white = new Color("#ffffff"), tint = new Color();

  // le sol : une trame de points, comme ailleurs sur le site, qui donne la profondeur quand on tourne
  const dots: number[] = [], step = 15, far = 470;
  for (let x = -far; x <= far; x += step) for (let z = -far; z <= far; z += step) if (Math.hypot(x, z) < far) dots.push(x, 0, z);
  const fade = dots.flatMap((_, i) => (i % 3 ? [] : [0, 0, 0].map(() => 1 - ease(Math.hypot(dots[i], dots[i + 2]) / far))));
  const grid = keep(new BufferGeometry());
  grid.setAttribute("position", new BufferAttribute(new Float32Array(dots), 3)); grid.setAttribute("color", new BufferAttribute(new Float32Array(fade), 3));
  group.add(new Points(grid, keep(new PointsMaterial({ size: 2.8, color: "#6f7ff0", vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false }))));
  const floor = new Mesh(keep(new PlaneGeometry(SIZE.w * 2, SIZE.h * 2)), keep(new ShadowMaterial({ opacity: 0.5 })));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.2; floor.receiveShadow = true; group.add(floor);

  // au total, une face horizontale éclairée rend exactement la couleur de la légende
  const sun = new DirectionalLight("#ffffff", 2.1); sun.position.set(-300, 420, 190); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.6; sun.shadow.bias = -0.0006;
  Object.assign(sun.shadow.camera, { left: -430, right: 430, top: 430, bottom: -430, near: 50, far: 1100 });
  const up = sun.position.y / sun.position.length();
  group.add(sun, sun.target, new HemisphereLight("#ffffff", "#6f78c0", Math.PI - 2.1 * up));

  // les trajets : un ruban par département, posé sur le relief
  const trips: { b: (typeof blocks)[number]; r: Route; y: Float32Array; hours: number; shift: number }[] = site
    ? blocks.filter((b) => b.row && b !== site).sort((a, b) => a.row!.hours - b.row!.hours).map((b, i) => ({ b, r: route(site.d.center, b.d.center), y: new Float32Array(SAMPLES), hours: b.row!.hours, shift: (i * 0.618034) % 1 }))
    : [];
  const pos = new Float32Array(trips.length * SAMPLES * 6), col = new Float32Array(trips.length * SAMPLES * 8), idx: number[] = [];
  trips.forEach((_, t) => { for (let i = 0; i < SAMPLES - 1; i++) { const a = (t * SAMPLES + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const ribbon = keep(new BufferGeometry()); ribbon.setIndex(idx);
  const pa = new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage), ca = new BufferAttribute(col, 4).setUsage(DynamicDrawUsage);
  ribbon.setAttribute("position", pa); ribbon.setAttribute("color", ca);
  const roads = new Mesh(ribbon, keep(new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2 })));
  roads.frustumCulled = false; roads.renderOrder = 2; group.add(roads);
  const fleet = new InstancedMesh(keep(truckShape()), keep(new MeshLambertMaterial({ vertexColors: true })), Math.max(1, trips.length));
  fleet.frustumCulled = false; fleet.castShadow = true; fleet.count = trips.length; keep(fleet); group.add(fleet);

  const raw = new Float32Array(SAMPLES), high = new Float32Array(SAMPLES), lime = new Color(ACCENT), dummy = new Object3D(), ahead = new Vector3();
  const span = (src: Float32Array, i: number, f: (a: number, b: number) => number, from: number) => { let v = from; for (let k = Math.max(0, i - 2); k <= Math.min(SAMPLES - 1, i + 2); k++) v = f(v, src[k]); return v; };
  /** La route passe au-dessus du plus haut voisin, puis on lisse : les camions montent et descendent sans traverser un bloc. */
  const lay = (t: (typeof trips)[number]) => {
    t.r.below.forEach((k, i) => { raw[i] = k < 0 ? 0 : blocks[k].h; });
    for (let i = 0; i < SAMPLES; i++) high[i] = span(raw, i, Math.max, 0);
    for (let i = 0; i < SAMPLES; i++) t.y[i] = span(high, i, (a, b) => a + b, 0) / (Math.min(SAMPLES - 1, i + 2) - Math.max(0, i - 2) + 1) + 0.9;
  };
  const point = (t: (typeof trips)[number], s: number, out: Vector3) => {
    const f = Math.min(0.9999, Math.max(0, s)) * (SAMPLES - 1), i = Math.floor(f), k = f - i, [x0, z0] = t.r.points[i], [x1, z1] = t.r.points[i + 1];
    return out.set(mix(x0, x1, k), mix(t.y[i], t.y[i + 1], k), mix(z0, z1, k));
  };

  let drawn = "";
  return {
    group, blocks, index, site, meshes: blocks.map((b) => b.mesh),
    /** Avance d'une image. Rend `true` tant que quelque chose bouge encore. */
    update(p: Pose, dt: number) {
      let moving = false; const k = p.still ? 1 : 1 - Math.exp(-dt * 7);
      for (const b of blocks) {
        const there = !!b.row && b.row.hours <= p.hours + 1e-6, on = b.d.key === p.focus;
        const goal = Math.max(0.5, (there ? b.full : FLOOR) * p.rise) + (on ? 5 : 0);
        if (Math.abs(goal - b.h) > 0.02) { b.h = mix(b.h, goal, k); moving = true; } else b.h = goal;
        if (b.row) {
          const was = b.mesh.userData.there as boolean | undefined;
          if (there && was === false && !p.still) b.glow = 1; b.mesh.userData.there = there;
          b.glow = there ? Math.max(0, b.glow - dt * 1.6) : 0; if (b.glow) moving = true;
          b.mat.color.copy(there ? b.color : waiting).lerp(white, b.glow * 0.75);
        }
        b.mat.emissive.copy(b.mat.color).multiplyScalar(on && !there ? 0.5 : 0);
        b.mesh.scale.z = b.h; for (const l of b.lines) { l.material = on ? lit : edge; l.renderOrder = on ? 3 : 1; }
      }
      // une fois le relief en place, seuls les camions bougent
      const state = `${p.focus} ${p.hours}`, redo = moving || state !== drawn; drawn = state;
      trips.forEach((t, n) => {
        if (redo) lay(t);
        const on = t.b.d.key === p.focus, done = Math.min(1, p.hours / t.hours);
        // pendant que la carte se déploie, aucun camion, sauf sur le trajet choisi ; ensuite ils partent un par un
        const follow = t.b.d.key === p.picked, wait = (p.ambient ?? 0) - t.shift * CYCLE;
        const s = p.ambient == null ? (follow ? p.hours / t.hours : 0) : follow ? (((p.ambient - (p.since <= p.ambient ? p.since : 0)) % (t.hours / PACE + 1.5)) * PACE) / t.hours : wait < 0 ? 0 : ((wait % CYCLE) * PACE) / t.hours;
        const w = on ? 1.5 : 0.55, alpha = on ? 1 : p.focus && p.focus !== site!.d.key ? 0.12 : 0.42; tint.copy(on ? lime : white);
        if (redo) for (let i = 0; i < SAMPLES; i++) {
          const [x, z] = t.r.points[i], [xa, za] = t.r.points[Math.max(0, i - 1)], [xb, zb] = t.r.points[Math.min(SAMPLES - 1, i + 1)];
          const l = Math.hypot(xb - xa, zb - za) || 1, nx = (-(zb - za) / l) * w, nz = ((xb - xa) / l) * w, v = (n * SAMPLES + i) * 2;
          pos.set([x - nx, t.y[i] + (on ? 0.3 : 0), z - nz, x + nx, t.y[i] + (on ? 0.3 : 0), z + nz], v * 3);
          const a = i / (SAMPLES - 1) <= done ? alpha : 0; col.set([tint.r, tint.g, tint.b, a, tint.r, tint.g, tint.b, a], v * 4);
        }
        if (s <= 0 || s >= 1) dummy.scale.setScalar(0);
        else {
          point(t, s, dummy.position); point(t, Math.min(1, s + 0.02), ahead); dummy.lookAt(ahead);
          dummy.scale.setScalar(Math.min(1, s * 12, (1 - s) * 12 + 0.3) * (on ? 1.9 : 1.45));
        }
        dummy.updateMatrix(); fleet.setMatrixAt(n, dummy.matrix);
      });
      if (redo) pa.needsUpdate = ca.needsUpdate = true;
      fleet.instanceMatrix.needsUpdate = true;
      return moving;
    },
    dispose() { for (const t of trash) t.dispose(); sun.shadow.map?.dispose(); },
  };
}
export type Relief = ReturnType<typeof relief>;
