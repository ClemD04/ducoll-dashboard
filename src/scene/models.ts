import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { CAST_FILES, SCENE_DIR, STAFF_FILES } from "../files";

/**
 * Les modèles 3D fournis par l'équipe, allégés et remis au repère des engins : x vers l'avant, y vers le haut, en mètres.
 * Auteurs et licences : CREDITS.md.
 */
export interface Models { container: T.Object3D; truck: T.Object3D; jack: T.Object3D; worker: T.Object3D; workerWoman: T.Object3D; traffic: T.Object3D }
/** Le mobilier et les employés des bureaux, chargés après le reste. */
export interface Staff { office: T.Object3D; clerk: T.Object3D; clerkWoman: T.Object3D }

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), get = (n: string) => loader.loadAsync(`${import.meta.env.BASE_URL}${SCENE_DIR}${n}`).then((g) => g.scene);
/** Charge une liste de fichiers une seule fois pour toute la visite. Un échec peut être retenté. */
function once<X>(files: string[], name: (o: T.Object3D[]) => X) { let cache: Promise<X> | null = null; return () => (cache ??= Promise.all(files.map(get)).then(name).catch((e) => { cache = null; throw e; })); }
export const loadModels = once(CAST_FILES, ([container, truck, jack, worker, workerWoman, traffic]): Models => ({ container, truck, jack, worker, workerWoman, traffic }));
export const loadStaff = once(STAFF_FILES, ([office, clerk, clerkWoman]): Staff => ({ office, clerk, clerkWoman }));
export const piece = (o: T.Object3D, name: string) => o.getObjectByName(name) as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;

/** Taille des opérateurs, casque compris, en mètres. */
const HEIGHT = 1.82;
export type Stance = "push" | "stand" | "sit" | "desk";
/** `live` anime une personne sur place : elle tourne la tête et, à un bureau, tape au clavier. */
export interface Person { body: T.Group; walk: (phase: number, amount: number) => void; live: (t: number) => void; dispose: () => void }

/** Prépare une personne une fois, puis en fabrique autant que nécessaire. Ses gestes sont calculés ici, sans animation enregistrée. */
export function crew(model: T.Object3D, height = HEIGHT) {
  const root = new T.Group(), holder = new T.Group(), src = clone(model); holder.add(src); root.add(holder);
  holder.rotation.y = Math.PI / 2; // le modèle regarde vers z, les engins vers x
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(src, true), size = box.max.y - box.min.y;
  holder.scale.setScalar(height / size); holder.position.y = (-box.min.y * height) / size;
  root.updateMatrixWorld(true);

  type Bones = Record<string, T.Bone>;
  const find = (o: T.Object3D) => { const b: Bones = {}; o.traverse((q) => { if ((q as T.Bone).isBone) b[q.name.replace(/^mixamorig\d*/, "").replace(/_\d+$/, "")] = q as T.Bone; }); return b; };
  const ref = find(root), restQ: Record<string, T.Quaternion> = {}, restP: Record<string, T.Vector3> = {};
  for (const [n, b] of Object.entries(ref)) { restQ[n] = b.getWorldQuaternion(new T.Quaternion()); restP[n] = b.getWorldPosition(new T.Vector3()); }
  const hip = restP.LeftUpLeg.y, Z = new T.Vector3(0, 0, 1), q1 = new T.Quaternion(), q2 = new T.Quaternion();
  /** Donne à un os une rotation absolue, dans le repère du corps. `above` est celle de son parent. */
  const turn = (b: Bones, n: string, parent: string, r: T.Quaternion, above: T.Quaternion) => {
    b[n].quaternion.copy(q1.copy(above).multiply(restQ[parent]).invert()).multiply(q2.copy(r).multiply(restQ[n]));
  };
  const still = new T.Quaternion(), spin = (a: number) => new T.Quaternion().setFromAxisAngle(Z, a);
  /** Pose une main sur un point : on calcule le coude, puis on oriente le bras et l'avant-bras. */
  const reach = (b: Bones, side: "Left" | "Right", hand: T.Vector3, curl = 0.75) => {
    const s = restP[`${side}Arm`], e = restP[`${side}ForeArm`], w = restP[`${side}Hand`], a = s.distanceTo(e), f = e.distanceTo(w);
    const to = hand.clone().sub(s), d = Math.min(to.length(), (a + f) * 0.995), dir = to.normalize(), along = (a * a - f * f + d * d) / (2 * d);
    const out = new T.Vector3(-0.25, -1, side === "Left" ? -0.45 : 0.45), bend = out.sub(dir.clone().multiplyScalar(out.dot(dir))).normalize();
    const elbow = s.clone().addScaledVector(dir, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    const palm = s.clone().addScaledVector(dir, d), rest = w.clone().sub(s).normalize();
    const r1 = new T.Quaternion().setFromUnitVectors(rest, elbow.clone().sub(s).normalize()), r2 = new T.Quaternion().setFromUnitVectors(rest, palm.sub(elbow).normalize());
    turn(b, `${side}Arm`, `${side}Shoulder`, r1, still); turn(b, `${side}ForeArm`, `${side}Arm`, r2, r1);
    for (const n in b) if (n.startsWith(`${side}Hand`) && /[1-3]$/.test(n) && !n.includes("Thumb")) b[n].quaternion.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), curl));
  };
  const hands: Record<Stance, [number, number, number]> = { push: [0.36, 1.14, 0.13], stand: [0.06, 0.86, 0.3], sit: [0.4, hip + 0.32, 0.12], desk: [0.5, hip + 0.18, 0.13] };

  return (stance: Stance): Person => {
    const body = new T.Group(), copy = clone(root), b = find(copy); body.add(copy);
    const [x, y, z] = hands[stance]; const curl = stance === "desk" ? 0.25 : undefined; reach(b, "Left", new T.Vector3(x, y, -z), curl); reach(b, "Right", new T.Vector3(x, y, z), curl);
    const leg = (side: "Left" | "Right", thigh: number, shin: number) => {
      const r1 = spin(thigh), r2 = spin(shin);
      turn(b, `${side}UpLeg`, "Hips", r1, still); turn(b, `${side}Leg`, `${side}UpLeg`, r2, r1); turn(b, `${side}Foot`, `${side}Leg`, spin(shin * 0.6), r2);
    };
    if (stance === "sit") { leg("Left", 1.45, 0.1); leg("Right", 1.45, 0.1); copy.position.y = -hip; }
    if (stance === "desk") { leg("Left", 1.48, 0.12); leg("Right", 1.42, -0.1); copy.position.y = -hip + 0.1; }
    copy.traverse((o) => { if ((o as T.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false; });
    const skins: T.Skeleton[] = []; copy.traverse((o) => { if ((o as T.SkinnedMesh).isSkinnedMesh) skins.push((o as T.SkinnedMesh).skeleton); });
    let last = 0;
    const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), rest = { head: b.Head.quaternion.clone(), left: b.LeftHand.quaternion.clone(), right: b.RightHand.quaternion.clone() };
    return {
      body,
      walk: (phase, amount) => {
        if (amount === 0 && last === 0) return;
        last = amount;
        for (const [side, p] of [["Left", phase], ["Right", phase + Math.PI]] as const) { const a = Math.sin(p) * 0.45 * amount; leg(side, a, a - (0.12 + Math.max(0, Math.cos(p))) * 0.75 * amount); }
      },
      live: (t) => {
        const side = Math.sin(t * 0.31) * Math.sin(t * 0.13 + 1), desk = stance === "desk";
        b.Head.quaternion.copy(rest.head).multiply(q1.setFromAxisAngle(Y, side * (desk ? 0.35 : 0.6))).multiply(q2.setFromAxisAngle(X, desk ? 0.12 + Math.sin(t * 0.5) * 0.05 : 0.08));
        if (!desk) return;
        const typing = Math.max(0, Math.sin(t * 0.4)) * 0.09;
        b.LeftHand.quaternion.copy(rest.left).multiply(q1.setFromAxisAngle(X, Math.sin(t * 11) * typing)); b.RightHand.quaternion.copy(rest.right).multiply(q1.setFromAxisAngle(X, Math.sin(t * 13 + 1) * typing));
      },
      dispose: () => skins.forEach((s) => s.dispose()),
    };
  };
}
