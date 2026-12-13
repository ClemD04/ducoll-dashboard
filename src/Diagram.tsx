import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

interface View { k: number; x: number; y: number }
const MAX = 8, CLICK = 3, WHOLE: View = { k: 1, x: 0, y: 0 };

/**
 * Affiche un schéma en entier dans son cadre. Un clic agrandit l'endroit choisi, on déplace en glissant, un second clic revient au schéma entier.
 * `x` et `y` sont le décalage en pixels depuis la position centrée. L'image change de largeur et non d'échelle : le SVG reste net.
 */
export function Diagram({ file, alt }: { file: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState({ w: 16, h: 10 });
  const [view, setView] = useState(WHOLE), [held, setHeld] = useState(false);
  const touch = useRef({ points: new Map<number, { x: number; y: number }>(), moved: 0, pinched: false });

  /** Garde l'image dans le cadre : pas de vide quand elle est plus grande que lui. */
  const keep = ({ k, x, y }: View): View => {
    const { clientWidth: W, clientHeight: H } = box.current!, fit = Math.min(W / img.w, H / img.h) * k;
    const mx = Math.max(0, (img.w * fit - W) / 2), my = Math.max(0, (img.h * fit - H) / 2);
    return { k, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };
  /** Change le grossissement sans bouger le point visé, donné depuis le centre du cadre. */
  const zoom = (to: (k: number) => number, px = 0, py = 0) => setView((v) => {
    const k = Math.max(1, Math.min(MAX, to(v.k))), r = k / v.k;
    return keep({ k, x: px - (px - v.x) * r, y: py - (py - v.y) * r });
  });
  const from = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; };

  useEffect(() => {
    const o = new ResizeObserver(() => setView(WHOLE));
    o.observe(box.current!); return () => o.disconnect();
  }, []);
  // pincer sur un pavé tactile arrive comme une molette avec Ctrl ; la molette seule continue de faire défiler la page
  const pinch = useRef(zoom); pinch.current = zoom;
  useEffect(() => {
    const el = box.current!, wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const p = from(e); pinch.current((k) => k * Math.exp(-e.deltaY * 0.01), p.x, p.y); };
    el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel);
  }, []);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    const t = touch.current; if (!t.points.size) { t.moved = 0; t.pinched = false; }
    t.points.set(e.pointerId, from(e)); if (t.points.size > 1) t.pinched = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const t = touch.current, a = t.points.get(e.pointerId); if (!a) return;
    const b = from(e), other = [...t.points].find(([id]) => id !== e.pointerId)?.[1]; t.points.set(e.pointerId, b);
    t.moved += Math.hypot(b.x - a.x, b.y - a.y); if (t.moved > 5) setHeld(true);
    if (other) { const r = Math.hypot(b.x - other.x, b.y - other.y) / Math.max(1, Math.hypot(a.x - other.x, a.y - other.y)); zoom((k) => k * r, (b.x + other.x) / 2, (b.y + other.y) / 2); }
    else if (t.moved > 5) setView((v) => keep({ k: v.k, x: v.x + b.x - a.x, y: v.y + b.y - a.y }));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const t = touch.current, p = from(e); if (!t.points.delete(e.pointerId) || t.points.size) return;
    setHeld(false);
    if (e.type === "pointerup" && t.moved <= 5 && !t.pinched) view.k > 1 ? setView(WHOLE) : zoom(() => CLICK, p.x, p.y);
  };
  const keys = (e: KeyboardEvent) => {
    const step = 60, go: Record<string, () => void> = {
      "+": () => zoom((k) => k * 1.5), "=": () => zoom((k) => k * 1.5), "-": () => zoom((k) => k / 1.5), "0": () => setView(WHOLE), Escape: () => setView(WHOLE),
      ...(view.k > 1 && {
        ArrowLeft: () => setView((v) => keep({ ...v, x: v.x + step })), ArrowRight: () => setView((v) => keep({ ...v, x: v.x - step })),
        ArrowUp: () => setView((v) => keep({ ...v, y: v.y + step })), ArrowDown: () => setView((v) => keep({ ...v, y: v.y - step })),
      }),
    };
    if (go[e.key] && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go[e.key](); }
  };
  const on = view.k > 1.001;
  return (
    <>
      <div className="exhibit-bar">
        <div className="seg" role="group" aria-label="Diagram zoom">
          <button type="button" aria-label="Zoom out" disabled={!on} onClick={() => zoom((k) => k / 1.5)}>−</button>
          <button type="button" aria-label="Zoom in" disabled={view.k >= MAX} onClick={() => zoom((k) => k * 1.5)}>+</button>
          <button type="button" disabled={!on} aria-label="Show the whole diagram" onClick={() => setView(WHOLE)}>Fit</button>
        </div>
        <p className="note">{on ? "Drag to move. Click to see the whole diagram again." : "Click a part of the diagram to zoom in."}</p>
        <a href={file} target="_blank" rel="noreferrer">Open the original</a>
      </div>
      <div ref={box} className={`exhibit-view${on ? " zoomed" : ""}${held ? " held" : ""}`} style={{ aspectRatio: `${img.w} / ${img.h}` }} tabIndex={0} role="group"
        aria-label={`${alt}. Use plus and minus to zoom, the arrow keys to move.`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys}>
        <img src={file} alt={alt} draggable={false} onLoad={(e) => setImg({ w: e.currentTarget.naturalWidth || 16, h: e.currentTarget.naturalHeight || 10 })}
          style={{ width: `${view.k * 100}%`, height: `${view.k * 100}%`, left: `calc(${(1 - view.k) * 50}% + ${view.x}px)`, top: `calc(${(1 - view.k) * 50}% + ${view.y}px)` }} />
      </div>
    </>
  );
}
