import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, DynamicDrawUsage, ExtrudeGeometry, Group, HemisphereLight, InstancedMesh, LineBasicMaterial,
  LineLoop, Mesh, MeshLambertMaterial, MeshPhongMaterial, Object3D, PlaneGeometry, Points, PointsMaterial, ShadowMaterial, Shape, Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ACCENT, type Data } from "../data";
import { DEPTS, route, SAMPLES, SIZE, type Route } from "./geo";
import { key, tone, VOID } from "./scale";

type Row = Data["network"][number];
/** Hauteurs, en unités de carte (la France fait environ 600 unités). La même pour tous les départements atteints : seule la couleur porte une donnée. */
const FLOOR = 4, RAISED = 18;
const WAITING = "#2b3266";
/** Heures de route par seconde d'écran, pour les camions qui tournent en continu, et durée d'un cycle. */
export const PACE = 0.65, CYCLE = 24;
/** Heures de route par seconde d'écran quand la carte se déploie : environ quatre secondes en tout. */
export const SPREAD = 2.2;
/** Le tour d'un fil : le nombre de côtés suffit pour qu'il paraisse rond. */
const SIDES = 7, RING = Array.from({ length: SIDES }, (_, k) => [Math.cos((k / SIDES) * 2 * Math.PI), Math.sin((k / SIDES) * 2 * Math.PI)]);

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
  const group = new Group(), data = new Map(rows.map((r) => [key(r.department), r]));
  const trash: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };

  const edge = keep(new LineBasicMaterial({ color: "#0a0b1c" })), lit = keep(new LineBasicMaterial({ color: "#ffffff" }));
  const blocks = DEPTS.map((d) => {
    const row = data.get(d.key), color = new Color(row ? tone(row.hours) : VOID), mat = keep(new MeshLambertMaterial({ color: row ? WAITING : VOID }));
    const shapes = d.rings.map((r) => new Shape(r.map(([x, y]) => new Vector2(x, -y))));
    const mesh = new Mesh(keep(new ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false })), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.key = d.key;
    const lines = d.rings.map((r) => { const l = new LineLoop(keep(new BufferGeometry().setFromPoints(r.map(([x, y]) => new Vector3(x, -y, 1)))), edge); l.renderOrder = 1; mesh.add(l); return l; });
    group.add(mesh);
    return { d, row, mesh, mat, lines, color, full: row ? RAISED : FLOOR, h: 0.5, glow: 0 };
  });
  const index = new Map(blocks.map((b, i) => [b.d.key, i])), site = blocks.find((b) => b.row?.hours === 0);
  const waiting = new Color(WAITING), white = new Color("#ffffff");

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

  // les trajets : un fil rond par département, en arc au-dessus du relief. Les camions, eux, restent au sol, sous leur fil.
  const trips = site
    ? blocks.filter((b) => b.row && b !== site).sort((a, b) => a.row!.hours - b.row!.hours).map((b, i) => {
      const r: Route = route(site.d.center, b.d.center), long = Math.hypot(b.d.center[0] - site.d.center[0], b.d.center[1] - site.d.center[1]);
      return { b, r, long, arc: Math.min(78, 12 + long * 0.2), y: new Float32Array(SAMPLES), hours: b.row!.hours, shift: (i * 0.618034) % 1, color: new Color("#ffffff").lerp(b.color, 0.6) };
    })
    : [];
  const pos = new Float32Array(trips.length * SAMPLES * SIDES * 3), nor = new Float32Array(pos.length), col = new Float32Array(trips.length * SAMPLES * SIDES * 4), idx: number[] = [];
  trips.forEach((_, t) => {
    for (let i = 0; i < SAMPLES - 1; i++) for (let k = 0; k < SIDES; k++) {
      const a = (t * SAMPLES + i) * SIDES, b = a + SIDES, q = (k + 1) % SIDES; idx.push(a + k, b + k, a + q, a + q, b + k, b + q);
    }
  });
  const tubes = keep(new BufferGeometry()); tubes.setIndex(idx);
  const live = [new BufferAttribute(pos, 3), new BufferAttribute(nor, 3), new BufferAttribute(col, 4)].map((a) => a.setUsage(DynamicDrawUsage));
  ["position", "normal", "color"].forEach((name, i) => tubes.setAttribute(name, live[i]));
  const wires = new Mesh(tubes, keep(new MeshPhongMaterial({ vertexColors: true, transparent: true, side: DoubleSide, specular: "#8f9bff", shininess: 45 })));
  wires.frustumCulled = false; wires.castShadow = true; wires.renderOrder = 2; group.add(wires);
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

  const P = new Vector3(), A = new Vector3(), B = new Vector3(), side = new Vector3(), over = new Vector3();
  /** Un arc lisse du site au département : il ne suit pas le relief, il passe au-dessus. */
  const wire = (t: (typeof trips)[number], s: number, out: Vector3) => { point(t, s, out); out.y = mix(site!.h, t.b.h, s) + 0.9 + 4 * s * (1 - s) * t.arc; return out; };
  /** Dessine le fil jusqu'à `done` (0 à 1). Le bout est effilé, comme un fil qui avance. */
  const draw = (t: (typeof trips)[number], n: number, done: number, width: number, color: Color, alpha: number) => {
    for (let i = 0; i < SAMPLES; i++) {
      const s = Math.min(i / (SAMPLES - 1), done), r = done <= 0 ? 0 : width * Math.min(1, 0.55 + s * 2, ((done - s) * t.long) / 7 + (done < 1 ? 0 : 0.35));
      wire(t, s, P); wire(t, Math.max(0, s - 0.012), A); wire(t, Math.min(1, s + 0.012), B); B.sub(A).normalize();
      side.set(-B.z, 0, B.x).normalize(); over.crossVectors(side, B);
      for (let k = 0; k < SIDES; k++) {
        const c = RING[k][0], d = RING[k][1], v = (n * SAMPLES + i) * SIDES + k, x = side.x * c + over.x * d, y = side.y * c + over.y * d, z = side.z * c + over.z * d;
        pos[v * 3] = P.x + x * r; pos[v * 3 + 1] = P.y + y * r; pos[v * 3 + 2] = P.z + z * r; nor[v * 3] = x; nor[v * 3 + 1] = y; nor[v * 3 + 2] = z;
        col[v * 4] = color.r; col[v * 4 + 1] = color.g; col[v * 4 + 2] = color.b; col[v * 4 + 3] = alpha;
      }
    }
  };

  let drawn = "";
  return {
    group, blocks, index, site, meshes: blocks.map((b) => b.mesh),
    /** Avance d'une image. Rend `true` tant que quelque chose bouge encore. */
    update(p: Pose, dt: number) {
      let moving = false; const k = p.still ? 1 : 1 - Math.exp(-dt * 11);
      for (const b of blocks) {
        const there = !!b.row && b.row.hours <= p.hours + 1e-6, on = b.d.key === p.focus;
        const goal = Math.max(0.5, (there ? b.full : FLOOR) * p.rise) + (on ? 5 : 0);
        if (Math.abs(goal - b.h) > 0.02) { b.h = mix(b.h, goal, k); moving = true; } else b.h = goal;
        if (b.row) {
          const was = b.mesh.userData.there as boolean | undefined;
          if (there && was === false && !p.still) b.glow = 1; b.mesh.userData.there = there;
          b.glow = there ? Math.max(0, b.glow - dt * 2.8) : 0; if (b.glow) moving = true;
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
        if (redo) draw(t, n, done, on ? 2.3 : 1.45, on ? lime : t.color, !on && p.focus && p.focus !== site!.d.key ? 0.16 : 1);
        if (s <= 0 || s >= 1) dummy.scale.setScalar(0);
        else {
          point(t, s, dummy.position); point(t, Math.min(1, s + 0.02), ahead); dummy.lookAt(ahead);
          dummy.scale.setScalar(Math.min(1, s * 12, (1 - s) * 12 + 0.3) * (on ? 1.9 : 1.45));
        }
        dummy.updateMatrix(); fleet.setMatrixAt(n, dummy.matrix);
      });
      if (redo) for (const a of live) a.needsUpdate = true;
      fleet.instanceMatrix.needsUpdate = true;
      return moving;
    },
    dispose() { for (const t of trash) t.dispose(); sun.shadow.map?.dispose(); },
  };
}
export type Relief = ReturnType<typeof relief>;
