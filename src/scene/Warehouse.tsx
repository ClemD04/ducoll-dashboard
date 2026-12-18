import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Vector3, type Group, type Object3D } from "three";
import { type Layout, type Telescopic } from "../data";
import { Pills } from "../ui";
import { actors, DURATION } from "./actors";
import { at, build } from "./build";
import { loadModels, loadStaff, type Models, type Staff } from "./models";
import { office } from "./office";
import { trolleyAisles, workAisles, type Goods, type V3 } from "./model";
import type { ActId } from "./sim";
import { HORIZON } from "./sky";
import { ground, surroundings } from "./surroundings";

type View = "above" | "docks" | "unload" | "road" | "aisle" | "racks" | "mass" | "belts" | "crossing" | "trolley" | "office" | "arms";
const VIEWS: { id: View; label: string }[] = [
  { id: "above", label: "From above" }, { id: "docks", label: "Docks" }, { id: "unload", label: "Bulk unloading" }, { id: "road", label: "Road" }, { id: "aisle", label: "Main aisle" },
  { id: "racks", label: "Racks" }, { id: "mass", label: "Mass storage" }, { id: "belts", label: "Picking belt" }, { id: "crossing", label: "Belt crossing" }, { id: "trolley", label: "Picking trolleys" }, { id: "office", label: "Offices" },
];

/** Position et cible de la caméra, calculées sur le plan. À l'intérieur, on est à hauteur d'œil. */
function shots(l: Layout, narrow: boolean): Record<View, [V3, V3]> {
  const { width_x: W } = l.building, mid = (a: { x0: number; x1: number }) => (a.x0 + a.x1) / 2;
  const cross = l.zones.find((z) => z.id === "cross_aisle") ?? { y0: 14, y1: 18 }, cy = (cross.y0 + cross.y1) / 2;
  const rack = mid(workAisles(l)[1] ?? l.racks.aisles[0]), mass = mid(l.mass_storage.access_aisles[0]);
  // face aux engins qui travaillent à l'entrée des allées, sans être sur leur trajet
  const deep = l.racks.row_y0 + 12.5, { items, collector: { end_station: end, gated_crossing: gate } } = l.conveyors.belt_modules;
  const m = l.mezzanine, trolley = mid(trolleyAisles(l)[0] ?? l.racks.aisles[0]);
  return {
    // au-dessus du collecteur, dans l'axe de l'allée du tapis
    belts: [[items[0].x_center + 0.5, cross.y0 - 1, 3.6], [items[0].x_center, cross.y1 + 7, 0.5]],
    // depuis la zone de palettisation : le poste des commandes, puis le passage dans l'allée principale
    crossing: [[end.x + 8.2, end.y + 0.2, 5], [gate.x - 0.6, gate.y0 - 0.4, 0.3]],
    // une allée de picking sans tapis, depuis l'allée principale
    trolley: [[trolley, cross.y1 - 1.6, 1.9], [trolley, cross.y1 + 12, 1.2]],
    // depuis le coin café de la mezzanine : les bureaux, puis les quais derrière la vitre
    office: [[m.x0 + 5.9, m.y0 + 1, m.z + 2.1], [m.x0 + 11.2, m.y0 + 8, m.z + 0.9]],
    // dans le bâtiment, face à la porte du quai 1 et à sa remorque de colis en vrac : deux porteurs, un palettiseur
    unload: [[l.dock_doors[0].x_center + 1.4, 7.2, 2.4], [l.dock_doors[0].x_center - 0.2, -3, 1]],
    // depuis la voie du quai 4, face aux trois remorques
    arms: [[l.dock_doors[2].x_center + 3.3, 6.4, 3.2], [l.dock_doors[0].x_center + 1, 0.4, 0.6]],
    // de trois quarts pour voir le soleil ; de face sur téléphone, sinon les étiquettes se chevauchent
    above: narrow ? [[W * 0.58, -102, 46], [W * 0.49, 14, 8]] : [[W * 1.1, -78, 40], [W * 0.47, 14, 10]],
    docks: [[l.dock_doors[l.dock_doors.length - 1].x_center + 18, -29, 5.5], [l.dock_doors[Math.floor(l.dock_doors.length / 2)].x_center, 0, 2]],
    road: [[W * 1.02, -66, 9], [W * 0.5, -22, 0]],
    aisle: [[3, cy, 1.75], [15, cy + 0.6, 2]],
    racks: [[rack, deep, 1.75], [rack, cross.y0, 2.6]],
    mass: [[mass, deep, 1.75], [mass, cross.y0, 2.4]],
  };
}
/** En pause dès l'ouverture, on montre un moment où il se passe quelque chose. */
const START = 34;
/** Au-dessus de cette hauteur, en mètres, la caméra survole le bâtiment et les arbres proches. */
const TALL = 14;
/** Distance minimale entre la caméra et le sol, en mètres. Rotation maximale vers le bas, quand le sol ne gêne pas. */
const CLEAR = 0.6, TILT = Math.PI * 0.62;
/** Recul nécessaire pour garder tout le bâtiment sur un écran étroit. */
const retreat = (w: number, h: number) => Math.max(1, Math.min((1.5 * h) / w, 2.2));
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Rig({ layout, view, closed, showStock, size, active, tags, act, playing, onEnd, veil, models, staff, option, onShown }: {
  layout: Layout; view: { id: View; n: number }; closed: boolean; showStock: boolean; size: Goods; active: boolean; tags: RefObject<HTMLDivElement | null>;
  act: ActId; playing: boolean; onEnd: () => void; veil: RefObject<HTMLDivElement | null>; models: Models | null; staff: Staff | null; option: Telescopic | null; /** La scène est affichée, engins et équipe compris. */ onShown: () => void;
}) {
  const { camera, gl, scene, invalidate, size: px } = useThree();
  const built = useMemo(() => build(layout, size), [layout, size]);
  // trois temps : le bâtiment et son décor (0), les engins et l'équipe (1), les bureaux (2). Le suivant se calcule une fois le précédent dessiné.
  const [step, setStep] = useState(0);
  const cast = useMemo(() => (step > 0 ? models && actors(layout, size, models, option) : null), [layout, size, models, option, step > 0]); // eslint-disable-line
  const desks = useMemo(() => (step > 1 ? staff && office(layout, staff) : null), [layout, staff, step > 1]); // eslint-disable-line
  const area = useMemo(() => surroundings(layout), [layout]);
  const clock = useRef(START), opening = useRef(true), road = useRef(0);
  const narrow = px.width < 560, cams = useMemo(() => shots(layout, narrow), [layout, narrow]);
  const controls = useRef<OrbitControls | null>(null);
  const trip = useRef<{ t: number; p: Vector3; q: Vector3; P: Vector3; Q: Vector3 } | null>(null);
  const first = useRef(true), moved = useRef(false), ready = useRef(false);

  useEffect(() => {
    // relire les erreurs de chaque programme graphique bloque la page : utile en développement seulement
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    scene.add(built.group); gl.shadowMap.autoUpdate = false;
    return () => { scene.remove(built.group); built.dispose(); };
  }, [built, gl, scene]);
  useEffect(() => { scene.add(area.land, area.town); return () => { scene.remove(area.land, area.town); area.dispose(); }; }, [area, scene]);
  /**
   * Ajoute un groupe quand la carte graphique a préparé ses programmes. Elle les prépare en parallèle, sans bloquer la page :
   * affiché tout de suite, chaque programme ferait attendre le suivant.
   */
  const enter = (group: Group, shown?: () => void, parent: Object3D = scene) => {
    let on = true; const show = () => { if (!on) return; group.visible = true; gl.shadowMap.needsUpdate = true; invalidate(); shown?.(); };
    group.visible = false; parent.add(group); gl.compileAsync(group, camera, scene).then(show, show);
    return () => { on = false; parent.remove(group); };
  };
  useEffect(() => {
    let on = true; const go = () => { if (!on) return; ready.current = true; gl.shadowMap.needsUpdate = true; invalidate(); };
    ready.current = false; gl.compileAsync(scene, camera).then(go, go);
    return () => { on = false; };
  }, [built, area, gl, scene, camera, invalidate]);
  useEffect(() => { if (!cast) return; const leave = enter(cast.group, onShown); return () => { leave(); cast.dispose(); }; }, [cast, gl, scene]); // eslint-disable-line
  useEffect(() => { if (!desks) return; const leave = enter(desks.group); return () => { leave(); desks.dispose(); }; }, [desks, gl, scene]); // eslint-disable-line
  useEffect(() => { if (models && step > 0) return enter(area.fleet(models), undefined, area.town); }, [area, models, gl, scene, step > 0]); // eslint-disable-line
  useEffect(() => { clock.current = playing ? 0 : START; opening.current = !cast; invalidate(); }, [act, invalidate]); // eslint-disable-line
  useEffect(() => { invalidate(); }, [playing, cast, invalidate]);
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    Object.assign(c, { enableDamping: false, maxPolarAngle: TILT, minDistance: 0.5, maxDistance: 170, rotateSpeed: 0.6, screenSpacePanning: false });
    // la caméra ne passe jamais sous le sol : la rotation s'arrête juste au-dessus, au lieu de traverser
    const floor = (p: Vector3) => { const y = -p.z, { width_x: W, depth_y: D } = layout.building; return (p.x > 0 && p.x < W && y > 0 && y < D ? 0 : ground(p.x, y, layout.outside.truck_apron.y0)) + CLEAR; };
    const turn = c.update.bind(c);
    c.update = (dt) => {
      const d = camera.position.distanceTo(c.target);
      c.maxPolarAngle = d ? Math.min(TILT, Math.acos(Math.max(-1, Math.min(1, (floor(camera.position) - c.target.y) / d)))) : TILT;
      return turn(dt);
    };
    c.addEventListener("change", () => {
      // un zoom ou un déplacement peut encore franchir le sol : on remonte
      const low = floor(camera.position);
      if (camera.position.y < low) { camera.position.y = low; camera.lookAt(c.target); }
      invalidate();
    });
    c.addEventListener("start", () => { trip.current = null; moved.current = true; });
    c.listenToKeyEvents(gl.domElement.parentElement!);
    controls.current = c;
    return () => { c.stopListenToKeyEvents(); c.dispose(); };
  }, [camera, gl, invalidate, layout]);
  useEffect(() => { if (controls.current) controls.current.enableZoom = active; }, [active]);
  useEffect(() => {
    const c = controls.current!, [p, q] = cams[view.id].map(at), indoors = !["above", "docks", "road"].includes(view.id);
    // à l'intérieur, la cible est juste devant l'œil : on tourne sur place et les flèches font avancer
    if (indoors) q.sub(p).setLength(1.5).add(p);
    Object.assign(c, { keyPanSpeed: indoors ? 300 : 40, panSpeed: indoors ? 5 : 1 });
    moved.current = false;
    // un écran étroit recule la caméra pour garder tout le bâtiment
    if (view.id === "above") p.sub(q).multiplyScalar(retreat(px.width, px.height)).add(q);
    if (first.current || still()) { first.current = false; camera.position.copy(p); c.target.copy(q); c.update(); trip.current = null; }
    else trip.current = { t: 0, p: camera.position.clone(), q: c.target.clone(), P: p, Q: q };
    invalidate();
    // la vue ne bouge que sur demande, pas au redimensionnement
  }, [view, cams]); // eslint-disable-line
  // plein écran ou fenêtre changée : le recul de la vue d'ensemble suit le format, sauf si le visiteur a déjà bougé la caméra
  useEffect(() => {
    const c = controls.current!; c.maxDistance = px.width < px.height * 0.7 ? 280 : 170; // un téléphone tenu droit demande plus de recul
    if (view.id === "above" && !moved.current && !trip.current) {
      const [p, q] = cams.above.map(at);
      camera.position.copy(p.sub(q).multiplyScalar(retreat(px.width, px.height)).add(q)); c.target.copy(q); c.update();
    }
    invalidate();
  }, [px.width, px.height]); // eslint-disable-line
  useEffect(() => { built.stock.visible = showStock; gl.shadowMap.needsUpdate = true; invalidate(); }, [built, showStock, gl, invalidate]);
  useEffect(() => { invalidate(); }, [closed, invalidate]);

  const v = useMemo(() => new Vector3(), []);
  useFrame((_, dt) => {
    const c = controls.current;
    if (c && trip.current) {
      const s = trip.current; s.t = Math.min(1, s.t + Math.min(dt, 0.05) / 1.4);
      const e = s.t < 0.5 ? 4 * s.t ** 3 : 1 - (-2 * s.t + 2) ** 3 / 2;
      camera.position.lerpVectors(s.p, s.P, e); c.target.lerpVectors(s.q, s.Q, e); c.update();
      if (s.t === 1) trip.current = null;
      invalidate();
    }
    // la journée avance ; un fondu cache le retour au début
    if (playing && cast) {
      clock.current += Math.min(dt, 0.1); road.current += Math.min(dt, 0.1); // l'A6 continue pendant le fondu
      if (clock.current >= DURATION) { clock.current = 0; opening.current = false; onEnd(); }
      invalidate();
    }
    const now = clock.current;
    cast?.update(act, now); desks?.update(act, now); built.doors(cast ? cast.doors(act, now) : layout.dock_doors.map(() => 0));
    if (veil.current) veil.current.style.opacity = playing ? String(Math.max(0, 1 - Math.min(opening.current ? DURATION : now, DURATION - now) / 0.6)) : "0";
    // vue de l'extérieur : on retire le toit et les murs qui cachent l'intérieur, sauf bâtiment fermé
    const { width_x: W, depth_y: D, clear_height_m: H } = layout.building, p = camera.position;
    const inside = p.x > 0 && p.x < W && -p.z > 0 && -p.z < D && p.y < H, all = closed || inside;
    built.roof.visible = all;
    if (playing) area.update(road.current);
    built.sides.south.visible = all || p.z < 0; built.sides.north.visible = all || -p.z < D;
    built.sides.west.visible = all || p.x > 0; built.sides.east.visible = all || p.x < W;
    // vu de haut, rien n'est près de l'œil : on éloigne le premier plan, la carte graphique sépare alors bien mieux deux surfaces proches
    const near = Math.min(6, Math.max(0.2, (p.y - TALL) * 0.2));
    if (Math.abs(near - camera.near) > 0.02) { camera.near = near; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(); // sinon les étiquettes ont une image de retard
    // une étiquette qui en couvrirait une autre est cachée : la première de la liste garde sa place
    const placed: [number, number, number, number][] = [];
    for (const el of (tags.current?.children ?? []) as Iterable<HTMLElement>) {
      const [x, y, z] = el.dataset.at!.split(",").map(Number);
      v.set(x, z, -y);
      const d = v.distanceTo(p); v.project(camera);
      const sx = ((v.x + 1) / 2) * px.width, sy = ((1 - v.y) / 2) * px.height, hw = el.offsetWidth / 2, hh = el.offsetHeight / 2;
      const on = !inside && !closed && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && d < 300 && !placed.some(([a, b, w, h]) => Math.abs(a - sx) < w + hw - 4 && Math.abs(b - sy) < h + hh - 2);
      if (on) placed.push([sx, sy, hw, hh]);
      el.style.visibility = on ? "visible" : "hidden";
      if (on) el.style.transform = `translate(-50%, -50%) translate(${sx}px, ${sy}px)`;
    }
  });
  // une priorité donne le dessin à cette fonction : rien n'est dessiné avant que le décor soit prêt
  useFrame(() => {
    if (!ready.current) return;
    gl.render(scene, camera);
    const next = cast?.group.visible ? 2 : 1; if (step < next) setTimeout(() => setStep(next));
  }, 1);
  return null;
}

/** Met un élément en plein écran. Là où le navigateur ne le permet pas (iPhone), l'élément couvre toute la page. */
function useFullScreen() {
  const ref = useRef<HTMLDivElement>(null), [big, setBig] = useState(false);
  const close = () => {
    const el = ref.current;
    if (document.fullscreenElement) void document.exitFullscreen();
    if (el?.hasAttribute("popover")) { el.hidePopover?.(); el.removeAttribute("popover"); }
    setBig(false);
  };
  const open = async () => {
    const el = ref.current!;
    // certains navigateurs intégrés ne répondent jamais à la demande : on n'attend pas plus de 0,7 seconde
    const late = new Promise((_, no) => setTimeout(no, 700));
    try { await Promise.race([el.requestFullscreen(), late]); }
    // la couche « popover » passe au-dessus de toute la page sans déplacer la scène, qui n'est donc pas rechargée
    catch { el.setAttribute("popover", "manual"); el.showPopover?.(); }
    setBig(true);
  };
  useEffect(() => {
    const change = () => {
      const el = ref.current, on = !!el && document.fullscreenElement === el;
      if (on) el.removeAttribute("popover"); // accordé après coup : le vrai plein écran remplace la couche
      setBig(on || !!el?.hasAttribute("popover"));
    };
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [big]);
  return { ref, big, toggle: () => (big ? close() : void open()) };
}

export default function Warehouse({ layout: l, size, telescopic = null }: { layout: Layout; size: Goods; telescopic?: Telescopic | null }) {
  const [view, setView] = useState<{ id: View; n: number }>({ id: "above", n: 0 });
  const [closed, setClosed] = useState(false), [showStock, setStock] = useState(true), [active, setActive] = useState(false), [option, setOption] = useState(false);
  const [act, setAct] = useState<ActId>("morning"), [playing, setPlaying] = useState(() => !still()), [seen, setSeen] = useState(true);
  const [models, setModels] = useState<Models | null>(null), [staff, setStaff] = useState<Staff | null>(null), [failed, setFailed] = useState(false), [shown, setShown] = useState(false);
  useEffect(() => { let on = true; loadModels().then((m) => on && setModels(m), () => on && setFailed(true));
    // les bureaux arrivent après ; s'ils manquent, le reste de la scène fonctionne
    loadStaff().then((m) => on && setStaff(m), (e: Error) => console.warn("Offices unavailable:", e.message)); return () => { on = false; }; }, []);
  const show = useCallback(() => setShown(true), []);
  const veil = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  // rien ne tourne quand la scène est hors de l'écran
  useEffect(() => { const o = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); o.observe(frame.current!); return () => o.disconnect(); }, []);
  const tags = useRef<HTMLDivElement>(null), full = useFullScreen();
  const b = l.building, rows = l.racks.rows, lanes = l.mass_storage.lane_blocks, y = (l.racks.row_y0 + l.racks.row_y1) / 2;
  const pick = rows.filter((r) => r.ground_level.startsWith("picking")), gravity = rows.filter((r) => r.kind === "gravity"), store = rows.filter((r) => !pick.includes(r) && !gravity.includes(r));
  const { collector: { gated_crossing: gate } } = l.conveyors.belt_modules;
  const mid = (a: { x0: number; x1: number }[]) => (a[0].x0 + a[a.length - 1].x1) / 2;
  const zone = (id: string, name: string, z = 0.5) => l.zones.filter((q) => q.id === id).map((q) => ({ name, at: [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, z] }));
  const m = l.mezzanine, yard = l.outside.pallet_yard, aisle = l.conveyors.belt_modules.items.map((q) => ({ x0: q.x_center, x1: q.x_center }));
  const labels = [
    { name: "Racks", at: [mid(store), y, 7.5] }, { name: "Ground picking", at: [mid(pick), y + 14, 7.5] }, { name: "Mass storage, cans", at: [mid(lanes), y, 6] },
    ...zone("transfer", "Transfer"), ...zone("wrap", "Wrapper", 3), ...zone("ship", "Shipping"), ...zone("noncomp", "Non-compliant", 4.5), ...zone("facil", "Staff rooms", 3.2), ...zone("charge", "Charging"),
    { name: "Offices above reception", at: [(m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2, m.z + 6] },
    { name: "Pallet yard", at: [(yard.x0 + yard.x1) / 2, (yard.y0 + yard.y1) / 2, 5] },
    { name: "Picking belt", at: [mid(aisle), 20, 5] }, { name: "Gravity lanes", at: [mid(gravity), l.racks.row_y0 + l.racks.gravity_lanes.lane_section_m - 2, 7.5] }, { name: "Belt crossing", at: [gate.x, (gate.y0 + gate.y1) / 2, 2.4] },
    ...(option && telescopic ? [{ name: "Telescopic conveyors", at: [l.dock_doors.find((q) => q.id === telescopic.items[1]?.door)?.x_center ?? 0, -20.5, 0] }] : []),
    ...l.dock_doors.map((d) => ({ name: d.id, at: [d.x_center, -3, 0] })),
  ];
  const acts: { id: ActId; label: string }[] = [{ id: "morning", label: `Receiving, ${l.operations.reception_window}` }, { id: "afternoon", label: `Shipping, ${l.operations.shipping_window}` }];
  const go = (id: View) => { setClosed(id === "docks" || id === "road"); setView({ id, n: view.n + 1 }); };
  return (
    <div className="scene">
      <div className={full.big ? "scene-stage wide-open" : "scene-stage"} ref={full.ref}>
      <div className="scene-bar">
        <Pills label="Choose a view" value={view.id} options={option ? [...VIEWS, { id: "arms" as const, label: "Telescopic conveyors" }] : VIEWS} onChange={go} />
        <Pills label="Choose a time of day" value={act} options={acts} onChange={setAct} />
        <div className="scene-toggles">
          <label><input type="checkbox" checked={playing} onChange={(e) => setPlaying(e.target.checked)} />Movement</label>
          <label><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />Walls and roof</label>
          <label><input type="checkbox" checked={showStock} onChange={(e) => setStock(e.target.checked)} />Stock</label>
          {telescopic && <label><input type="checkbox" checked={option} onChange={(e) => { setOption(e.target.checked); if (!e.target.checked && view.id === "arms") go("above"); }} />Telescopic conveyor option</label>}
        </div>
      </div>
      <div className="scene-view" ref={frame} tabIndex={0} role="group" aria-label={`3D model of the warehouse, ${b.width_x} by ${b.depth_y} metres. Arrow keys move the view.`}
        onPointerDown={() => setActive(true)} onFocus={() => setActive(true)} onBlur={() => setActive(false)} onPointerLeave={() => setActive(false)}>
        <Canvas shadows="percentage" frameloop="demand" dpr={[1, 1.75]} camera={{ fov: 48, near: 0.2, far: 1800 }} gl={{ antialias: true, stencil: true, powerPreference: "high-performance" }}>
          <color attach="background" args={[HORIZON]} />
          <fog attach="fog" args={[HORIZON, 180, 900]} />
          <hemisphereLight args={["#f4f7ff", "#4a4d55", 1.5]} />
          <Rig models={models} staff={staff} onShown={show} option={option ? telescopic : null} layout={l} view={view} closed={closed} showStock={showStock} size={size} active={active || full.big} tags={tags}
            act={act} playing={playing && seen} onEnd={() => setAct((a) => (a === "morning" ? "afternoon" : "morning"))} veil={veil} />
        </Canvas>
        {!shown && <p className="scene-wait" role="status">{failed ? "The 3D models could not be loaded. Reload the page to try again." : "Loading the trucks and the team"}</p>}
        <div className="scene-veil" ref={veil} aria-hidden="true" />
        <div className="scene-tags" ref={tags} aria-hidden="true">{labels.map((t) => <span key={t.name} data-at={t.at.join(",")} className={/^D\d/.test(t.name) ? "dock" : undefined}>{t.name}</span>)}</div>
        <button type="button" className="scene-full" onClick={full.toggle}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={full.big ? "M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" : "M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"} />
          </svg>
          {full.big ? "Exit full screen" : "Full screen"}
        </button>
      </div>
      </div>
    </div>
  );
}
