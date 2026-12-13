import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Raycaster, Spherical, Vector2, Vector3 } from "three";
import { num, pct, sum, type Data } from "../data";
import { relief, PACE } from "./relief";
import { hm, key } from "./scale";

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Ouverture : la carte à plat se penche et le relief sort, puis les départements s'allument. Les camions ne partent qu'après. En secondes. */
const OPENING = 2.4, START = 1.3;
const FOV = 30, CENTER = new Vector3(26, 0, 14);
interface Clock { hours: number; ambient: number; opening: number }
/** `run` : le départ se joue. `hours` fixé par le curseur sinon. */
interface Play { run: boolean; moving: boolean; seen: boolean }

function Scene({ data, max, play, clock, onHours, onEnd, hover, setHover, picked, setPicked, tags, active, home }: {
  data: Data; max: number; play: Play; clock: RefObject<Clock>; onHours: (h: number) => void; onEnd: () => void; hover: string | null; setHover: (k: string | null) => void;
  picked: string | null; setPicked: (k: string | null) => void; tags: RefObject<HTMLDivElement | null>; active: boolean; home: number;
}) {
  const { camera, gl, scene, invalidate, size } = useThree();
  const map = useMemo(() => relief(data.network), [data.network]);
  const controls = useRef<OrbitControls | null>(null), pointer = useRef<Vector2 | null>(null), shown = useRef(-1), since = useRef(0);
  const trip = useRef<{ t: number; time: number; p: Spherical; P: Spherical; q: Vector3; Q: Vector3 } | null>(null);
  const tools = useMemo(() => ({ ray: new Raycaster(), v: new Vector3(), s: new Spherical() }), []);
  const narrow = size.width / size.height < 1.15, full = (565 / 2 / Math.tan((FOV * Math.PI) / 360)) * Math.max(1, 1.22 / (size.width / size.height));

  const fly = (Q: Vector3, P: Spherical, time: number) => {
    const c = controls.current!, p = new Spherical().setFromVector3(camera.position.clone().sub(c.target));
    if (still()) { c.target.copy(Q); camera.position.setFromSpherical(P).add(Q); c.update(); } else trip.current = { t: 0, time, p, P, q: c.target.clone(), Q };
    invalidate();
  };

  useEffect(() => { scene.add(map.group); invalidate(); return () => { scene.remove(map.group); map.dispose(); }; }, [map, scene, invalidate]);
  useEffect(() => {
    const el = gl.domElement, c = new OrbitControls(camera, el);
    Object.assign(c, { enablePan: false, minPolarAngle: 0.05, maxPolarAngle: 1.32, minDistance: 170, maxDistance: 2600, rotateSpeed: 0.55 });
    el.style.touchAction = "pan-y"; // au doigt, un geste vertical fait défiler la page, un geste horizontal tourne la carte
    c.addEventListener("change", () => invalidate()); c.addEventListener("start", () => { trip.current = null; });
    controls.current = c;
    // à plat et vue du dessus, sauf si l'ouverture est déjà passée
    const open = clock.current.opening < OPENING;
    c.target.copy(CENTER); camera.position.setFromSpherical(new Spherical(full, open ? 0.06 : 0.82, open ? 0 : -0.3)).add(CENTER); c.update();

    const at = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); };
    const hit = (v: Vector2) => { tools.ray.setFromCamera(v, camera); return (tools.ray.intersectObjects(map.meshes, false)[0]?.object.userData.key as string | undefined) ?? null; };
    let down: [number, number] | null = null;
    const move = (e: PointerEvent) => { if (e.pointerType === "mouse" && !e.buttons) { pointer.current = at(e); invalidate(); } };
    const leave = () => { pointer.current = null; setHover(null); };
    const press = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const lift = (e: PointerEvent) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { setHover(null); setPicked(hit(at(e))); } down = null; };
    el.addEventListener("pointermove", move); el.addEventListener("pointerleave", leave); el.addEventListener("pointerdown", press); el.addEventListener("pointerup", lift);
    return () => { c.dispose(); el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); el.removeEventListener("pointerdown", press); el.removeEventListener("pointerup", lift); };
    // la vue ne repart pas à zéro au redimensionnement
  }, [camera, gl, invalidate, map]); // eslint-disable-line
  useEffect(() => { if (controls.current) controls.current.enableZoom = active; }, [active]);

  // choisir un département cadre son trajet ; désélectionner rend la vue d'ensemble
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; fly(CENTER, new Spherical(full, narrow ? 0.7 : 0.82, narrow ? -0.12 : -0.3), OPENING); return; }
    since.current = clock.current.ambient;
    const b = picked == null ? null : map.blocks[map.index.get(picked)!], a = map.site, now = tools.s.setFromVector3(camera.position.clone().sub(controls.current!.target));
    if (b && !b.row) return; // hors du modèle : pas de trajet à suivre
    if (!b) { fly(CENTER, new Spherical(full, narrow ? 0.7 : 0.82, narrow ? -0.12 : -0.3), 1.1); return; }
    const [x, z] = b.d.center, [ax, az] = b.row && a ? a.d.center : b.d.center, long = Math.hypot(x - ax, z - az);
    fly(new Vector3((x + ax) / 2, 12, (z + az) / 2), new Spherical(Math.min(full, Math.max(240, 170 + long * 1.2) / 2 / Math.tan((FOV * Math.PI) / 360) * Math.max(1, size.height / size.width)), 0.95, now.theta), 1.1);
  }, [picked, home]); // eslint-disable-line
  useEffect(() => { invalidate(); }, [play, hover, invalidate]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), c = controls.current, k = clock.current; let busy = false;
    if (!c) return;
    if (k.opening < OPENING) { k.opening = still() ? OPENING : k.opening + dt; busy = true; }
    if (trip.current) {
      const s = trip.current; s.t = Math.min(1, s.t + dt / s.time); const e = s.t < 0.5 ? 4 * s.t ** 3 : 1 - (-2 * s.t + 2) ** 3 / 2, m = (a: number, b: number) => a + (b - a) * e;
      c.target.lerpVectors(s.q, s.Q, e); camera.position.setFromSpherical(tools.s.set(m(s.p.radius, s.P.radius), m(s.p.phi, s.P.phi), m(s.p.theta, s.P.theta))).add(c.target); c.update();
      if (s.t === 1) trip.current = null; busy = true;
    }
    if (play.moving && play.seen) {
      if (play.run && k.opening > START) { k.hours = Math.min(max, k.hours + dt * PACE); if (k.hours >= max) { k.ambient = 0; onEnd(); } } else if (k.hours >= max) k.ambient += dt;
      busy = true;
    }
    // seulement quand la souris bouge : pendant un vol, la carte glisse sous un curseur immobile
    if (pointer.current && !trip.current) { tools.ray.setFromCamera(pointer.current, camera); const h = (tools.ray.intersectObjects(map.meshes, false)[0]?.object.userData.key as string | undefined) ?? null; pointer.current = null; if (h !== hover) setHover(h); }
    const rise = Math.min(1, Math.max(0, (k.opening - 0.5) / 1.2));
    if (map.update({ hours: k.hours, ambient: k.hours >= max && !play.run ? k.ambient : null, focus: hover ?? picked, picked, since: since.current, rise: rise * rise * (3 - 2 * rise), still: still() }, dt)) busy = true;
    if (Math.abs(k.hours - shown.current) > 0.04 || (k.hours !== shown.current && k.hours >= max)) { shown.current = k.hours; onHours(k.hours); }
    camera.updateMatrixWorld();
    for (const el of (tags.current?.children ?? []) as Iterable<HTMLElement>) {
      const b = map.blocks[map.index.get(el.dataset.key!) ?? -1]; if (!b) continue;
      tools.v.set(b.d.center[0], b.h + 3, b.d.center[1]).project(camera);
      const on = k.opening > START && Math.abs(tools.v.x) < 1 && Math.abs(tools.v.y) < 1 && (b.row?.hours ?? 0) <= k.hours + 1e-6 || el.dataset.on === "1";
      el.style.visibility = on ? "visible" : "hidden";
      const x = Math.min(size.width - el.offsetWidth / 2 - 4, Math.max(el.offsetWidth / 2 + 4, ((tools.v.x + 1) / 2) * size.width));
      el.style.transform = `translate(-50%, -100%) translate(${x}px, ${Math.max(el.offsetHeight + 4, ((1 - tools.v.y) / 2) * size.height - 6)}px)`;
    }
    if (busy) invalidate();
  });
  return null;
}

export default function FranceMap({ data: d, onFocus }: { data: Data; onFocus: (k: string | null) => void }) {
  const s = d.networkStats, max = s.farthest.hours;
  const [calm] = useState(still);
  const clock = useRef<Clock>({ hours: calm ? max : 0, ambient: 0, opening: calm ? OPENING : 0 });
  const [hours, setHours] = useState(clock.current.hours), [run, setRun] = useState(!calm), [moving, setMoving] = useState(!calm), [seen, setSeen] = useState(true);
  const [hover, setHover] = useState<string | null>(null), [picked, setPicked] = useState<string | null>(null), [active, setActive] = useState(false), [home, setHome] = useState(0);
  const frame = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null);
  useEffect(() => { const o = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); o.observe(frame.current!); return () => o.disconnect(); }, []);
  const focus = hover ?? picked;
  useEffect(() => { onFocus(focus); }, [focus, onFocus]);
  const play = useMemo(() => ({ run, moving, seen }), [run, moving, seen]);

  const rows = useMemo(() => new Map(d.network.map((r) => [key(r.department), r])), [d.network]);
  const site = d.network.find((r) => r.hours === 0), cur = focus ? rows.get(focus) : null;
  const names = useMemo(() => d.network.filter((r) => r.hours > 0).map((r) => r.department).sort((a, b) => a.localeCompare(b, "fr")), [d.network]);
  const reached = d.network.filter((r) => r.hours <= hours + 1e-6), share = sum(reached.map((r) => r.population)) / s.population;
  const replay = () => { clock.current.hours = 0; clock.current.ambient = 0; setHours(0); setMoving(true); setRun(true); };
  const tag = (name: string, h: number, strong = false) => <span key={name} data-key={key(name)} data-on={strong ? "1" : undefined} className={h === 0 ? "dock" : undefined}>{name}{h > 0 && <small>{hm(h)}</small>}</span>;
  return (
    <div className="france">
      <div className="scene-view france-view" ref={frame} role="group" aria-label={`3D map of France. Colour shows the driving time from ${site?.department}, height shows the population. The table below gives the same figures.`}
        onPointerDown={() => setActive(true)} onPointerLeave={() => setActive(false)}>
        <Canvas flat shadows="percentage" frameloop="demand" dpr={[1, 1.75]} camera={{ fov: FOV, near: 20, far: 4000 }} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}>
          <Scene data={d} max={max} play={play} clock={clock} onHours={setHours} onEnd={() => setRun(false)} hover={hover} setHover={setHover} picked={picked} setPicked={setPicked} tags={tags} active={active} home={home} />
        </Canvas>
        <div className="scene-tags" ref={tags} aria-hidden="true">
          {site && tag(site.department, 0)}
          {(!cur || cur === s.farthest) && tag(s.farthest.department, s.farthest.hours)}
          {cur && cur.hours > 0 && cur.department !== s.farthest.department && tag(cur.department, cur.hours, true)}
        </div>
      </div>
      <div className="france-bar">
        <button type="button" className="france-go" onClick={replay}>Replay the animation</button>
        <label className="france-time"><span>Driving time</span>
          <input type="range" min={0} max={max} step={0.05} value={hours} aria-valuetext={hm(hours)}
            onChange={(e) => { const v = Number(e.target.value), h = max - v < 0.05 ? max : v; setRun(false); clock.current.hours = h; clock.current.opening = OPENING; setHours(h); }} />
          <output>{hm(hours)}</output></label>
      </div>
      <p className="france-count"><b>{num(reached.length)}</b> of {num(d.network.length)} departments within {hm(hours)}, <b>{pct(share)}</b> of their population</p>
      <div className="france-bar">
        <select aria-label="Find a department" value={cur && picked === key(cur.department) && cur.hours > 0 ? cur.department : ""} onChange={(e) => setPicked(e.target.value ? key(e.target.value) : null)}>
          <option value="">Find a department</option>{names.map((n) => <option key={n}>{n}</option>)}
        </select>
        <div className="scene-toggles">
          <label><input type="checkbox" checked={moving} onChange={(e) => setMoving(e.target.checked)} />Movement</label>
          <button type="button" className="link" onClick={() => { setPicked(null); setHome((n) => n + 1); }}>Reset the view</button>
        </div>
      </div>
    </div>
  );
}
