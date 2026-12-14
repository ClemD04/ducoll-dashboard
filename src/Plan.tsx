import { useState } from "react";
import { ACCENT, ACTIVITIES, num, type Layout } from "./data";

interface Area { id: string; name: string; use: string; color: string; area?: number }

export const ZONE: Record<string, { name: string; use: string; act: keyof typeof ACTIVITIES; short?: string }> = {
  transfer: { name: "Transfer station", short: "Transfer", use: "100×120 pallets are swapped for EUR pallets.", act: "Receiving" },
  pallet: { name: "Bulk box palletizing", short: "Bulk", use: "Bulk boxes are put on pallets here.", act: "Receiving" },
  quays: { name: "Dock lanes", short: "Dock lanes", use: "One lane behind each door, reception in the morning, shipping in the afternoon.", act: "Other" },
  recep: { name: "Reception staging area", short: "Reception", use: "Staging and EAN 128 check of received goods.", act: "Receiving" },
  wrap: { name: "Wrapper", short: "Wrap", use: "Wrapping of built pallets and mixed pallets.", act: "Shipping" },
  ship: { name: "Shipping staging area", short: "Shipping", use: "Sorting by truck, labelling, final scan.", act: "Shipping" },
  noncomp: { name: "Non-compliant stock and destruction", use: "Blocked or obsolete stock, or stock to be destroyed.", act: "Storage" },
  charge: { name: "Battery charging", use: "Forklift charging, against the ventilated wall.", act: "Other" },
  facil: { name: "Staff rooms", use: "Lockers, toilets, break room.", act: "Other" },
  entry: { name: "Staff entrance", use: "Pedestrian access and stairs to the offices.", act: "Other" },
  cross_aisle: { name: "Main cross aisle", use: "Traffic between the front area and storage.", act: "Other" },
  rear_aisle: { name: "Rear aisle", use: "No dead-end aisles, escape route.", act: "Other" },
  collector_strip: { name: "Collector belt strip", use: "The collector belt runs along the front of the racks here, from the picking belts to the crossing.", act: "Other" },
  reserve: { name: "Reserve", short: "Reserve", use: "Growth or peak overflow.", act: "Other" },
};
const MASS = "#2aa7b8", YARD = "#b07a45", BELT = "#ff8a3d";
const tint = (c: string, p: number) => `color-mix(in srgb, ${c} ${p}%, #0b0b0e)`;

export function Plan({ layout: l }: { layout: Layout }) {
  const [sel, setSel] = useState<string>("racks");
  const { width_x: W, depth_y: D } = l.building;
  const apron = l.outside.truck_apron, yard = l.outside.pallet_yard, m = l.mezzanine;
  const Y = (y: number) => D - y;
  const lanesG = l.racks.rows.filter((r) => r.kind === "gravity"), racks = l.racks.rows.filter((r) => r.kind !== "gravity" && !r.ground_level.startsWith("picking"));
  const pick = l.racks.rows.filter((r) => r.ground_level.startsWith("picking"));
  const areaOf = (z: { x0: number; x1: number; y0: number; y1: number; area_m2?: number }) => z.area_m2 ?? (z.x1 - z.x0) * (z.y1 - z.y0);

  const areas: Area[] = [
    { id: "racks", name: "Racks", color: ACTIVITIES.Storage.color,
      use: `${racks.length} of the ${l.racks.rows.length} rack rows. All rows together have ${num(l.racks.total_bays)} bays of ${l.racks.levels} levels and give ${num(l.racks.capacity_positions)} positions for a peak need of ${num(l.needs_at_peak.rack_storage + l.needs_at_peak.picking_slots)}. Aisles ${num(l.racks.aisle_width, 2)} m wide.` },
    { id: "picking", name: "Racks with ground-level picking", color: ACTIVITIES.Preparation.color,
      use: `${pick.length} rows: picking at ground level with trolleys, stock above. ${num(l.needs_at_peak.picking_slots)} picking slots needed, gravity lanes included.` },
    { id: "gravity", name: "Belt aisles and gravity lanes", color: BELT,
      use: `${l.belt_aisles.length} belt aisles of ${num(l.belt_aisles[0].width)} m, for walking only. The ${lanesG.length} rows around them are two pallets deep: ${num(l.racks.gravity_lanes.places)} gravity lane places hold the ${num(l.racks.gravity_lanes.references)} tier A references, refilled from the rear.` },
    { id: "mass", name: "Mass storage, cans", color: MASS,
      use: `${num(l.mass_storage.lane_blocks.reduce((s, b) => s + b.lanes, 0))} lanes, ${l.mass_storage.lane_depth_pallets} pallets deep and ${l.mass_storage.stack_height} high. ${num(l.mass_storage.capacity_positions)} positions for a peak need of ${num(l.needs_at_peak.cans_mass)}.` },
    ...l.zones.map((z) => ({ id: z.id, name: ZONE[z.id]?.name ?? z.name, use: ZONE[z.id]?.use ?? "", color: ACTIVITIES[ZONE[z.id]?.act ?? "Other"].color, area: areaOf(z) })),
    { id: "mezz", name: "Mezzanine offices", color: ACTIVITIES.Administration.color, use: `Above the reception staging area, ${num(m.z, 1)} m up, overlooking the docks.`, area: areaOf(m) },
    { id: "yard", name: "Covered pallet yard", color: YARD, use: "Empty EUR pallets and 100×120 pallets for resale, outside the building.", area: yard.area_m2 },
    { id: "apron", name: "Truck apron", color: "#8b8b96", use: `${l.dock_doors.length} doors, with ${num(apron.y1 - apron.y0)} m of manoeuvring depth.`, area: areaOf(apron) },
  ];
  const cur = areas.find((a) => a.id === sel)!;
  const hot = (id: string) => ({
    className: sel === id ? "zone on" : "zone", tabIndex: 0, role: "button", "aria-pressed": sel === id,
    "aria-label": areas.find((a) => a.id === id)!.name,
    onPointerEnter: () => setSel(id), onFocus: () => setSel(id), onClick: () => setSel(id),
  });
  const ry = { y: Y(l.racks.row_y1), height: l.racks.row_y1 - l.racks.row_y0 }, own = (r: (typeof racks)[number]) => ({ x: r.x0, width: r.x1 - r.x0, y: Y(r.y1), height: r.y1 - r.y0 });
  const hit = (rows: typeof racks) => <rect x={rows[0].x0} width={rows[rows.length - 1].x1 - rows[0].x0} {...ry} fill="transparent" />;
  const tag = (x: number, y: number, t: string, size = 2.1) => <text x={x} y={y} fontSize={size} textAnchor="middle" className="plan-tag">{t}</text>;
  const lanes = l.mass_storage.lane_blocks, belts = l.conveyors.belt_modules, gate = belts.collector.gated_crossing;
  const mid = (rows: { x0: number; x1: number }[]) => (rows[0].x0 + rows[rows.length - 1].x1) / 2;

  return (
    <figure className="plan">
      <svg viewBox={`-24 -2 ${W + 26} ${D + 25}`} role="group" aria-label="Warehouse layout to scale, selectable areas">
        <g {...hot("apron")}>
          <rect x={apron.x0} y={D} width={apron.x1 - apron.x0} height={23} fill="#17171c" />
          {l.dock_doors.map((d) => (
            <g key={d.id}>
              <rect x={d.x_center - 1.28} y={D + 0.8} width={2.55} height={13.6} rx={0.2} fill="#33333c" stroke="#6d6d78" strokeWidth={0.15} />
              <rect x={d.x_center - 1.28} y={D + 14.9} width={2.55} height={2.2} rx={0.4} fill="#c9c9d2" />
              {tag(d.x_center, D + 20.6, d.id, 2)}
            </g>
          ))}
        </g>
        <g {...hot("yard")}>
          <rect x={yard.x0} y={Y(yard.y1)} width={yard.x1 - yard.x0} height={yard.y1 - yard.y0} fill={tint(YARD, 30)} stroke={YARD} strokeWidth={0.25} strokeDasharray="1 .6" />
          {tag((yard.x0 + yard.x1) / 2, Y((yard.y0 + yard.y1) / 2) - 0.3, "Pallet")}{tag((yard.x0 + yard.x1) / 2, Y((yard.y0 + yard.y1) / 2) + 2.2, "yard")}
        </g>
        <rect x={0} y={0} width={W} height={D} fill="#0b0b0e" />
        {l.zones.map((z) => {
          const i = ZONE[z.id], c = ACTIVITIES[i?.act ?? "Other"].color;
          return (
            <g key={z.id} {...hot(z.id)}>
              <rect x={z.x0} y={Y(z.y1)} width={z.x1 - z.x0} height={z.y1 - z.y0} fill={tint(c, i?.act === "Other" ? 18 : 46)} stroke="#0b0b0e" strokeWidth={0.2} />
              {i?.short && z.x1 - z.x0 < 5 && <text transform={`translate(${(z.x0 + z.x1) / 2 + 0.6} ${Y((z.y0 + z.y1) / 2)}) rotate(-90)`} fontSize={1.75} textAnchor="middle" className="plan-tag">{i.short}</text>}
              {i?.short && z.x1 - z.x0 >= 5 && tag((z.x0 + z.x1) / 2, Y((z.y0 + z.y1) / 2) + (z.id === "recep" ? 1.2 : 0.7), i.short, z.id === "transfer" ? 1.6 : 2.1)}
            </g>
          );
        })}
        <g {...hot("racks")}>{racks.map((r) => <rect key={r.id} {...own(r)} fill={ACTIVITIES.Storage.color} />)}{hit(racks)}</g>
        <g {...hot("picking")}>{pick.map((r) => <rect key={r.id} {...own(r)} fill={ACTIVITIES.Preparation.color} />)}{hit(pick)}</g>
        <g {...hot("gravity")}>{lanesG.map((r) => <rect key={r.id} {...own(r)} fill={tint(BELT, 60)} />)}{hit(lanesG)}</g>
        <g {...hot("mass")}>
          <rect x={l.mass_storage.lane_blocks[0].x0} width={l.mass_storage.lane_blocks[l.mass_storage.lane_blocks.length - 1].x1 - l.mass_storage.lane_blocks[0].x0} {...ry} fill="transparent" />
          {l.mass_storage.lane_blocks.map((b) => (
            <g key={b.x0}>
              <rect x={b.x0 + 0.1} y={Y(b.y1)} width={b.x1 - b.x0 - 0.2} height={b.y1 - b.y0} fill={tint(MASS, 62)} />
              {Array.from({ length: b.lanes - 1 }, (_, i) => Y(b.y1) + ((i + 1) * (b.y1 - b.y0)) / b.lanes).map((y) => (
                <line key={y} x1={b.x0 + 0.1} x2={b.x1 - 0.1} y1={y} y2={y} stroke="#0b0b0e" strokeWidth={0.14} />
              ))}
            </g>
          ))}
        </g>
        <g pointerEvents="none" stroke={BELT} fill="none" strokeWidth={0.8}>
          {belts.items.map((b) => <line key={b.id} x1={b.x_center} x2={b.x_center} y1={Y(b.y1)} y2={Y(b.y0)} />)}
          <polyline points={belts.collector.path.map(([x, y]) => `${x},${Y(y)}`).join(" ")} />
          <rect x={gate.x - 1.4} y={Y(gate.y1)} width={2.8} height={gate.y1 - gate.y0} stroke={ACCENT} strokeWidth={0.35} strokeDasharray=".8 .5" />
        </g>
        <g className="plan-band">
          {[{ x: mid(racks), t: "Racks", y: 0 }, { x: mid(pick), t: "Ground picking", y: 0 }, { x: mid(lanesG), t: "Gravity lanes", y: 7 }, { x: mid(lanes), t: "Mass, cans", y: 0 }].map((b) => (
            <g key={b.t}><rect x={b.x - b.t.length * 0.72 - 1} y={21.6 + b.y} width={b.t.length * 1.44 + 2} height={4.2} rx={2.1} fill="#000" />{tag(b.x, 24.6 + b.y, b.t, 2.6)}</g>
          ))}
        </g>
        <g {...hot("mezz")}><rect x={m.x0} y={Y(m.y1)} width={m.x1 - m.x0} height={m.y1 - m.y0} fill="transparent" stroke={ACTIVITIES.Administration.color} strokeWidth={0.3} strokeDasharray="1.2 .7" /></g>
        <rect x={0} y={0} width={W} height={D} fill="none" stroke="#fff" strokeOpacity={0.75} strokeWidth={0.35} pointerEvents="none" />
        {l.dock_doors.map((d) => <rect key={d.id} x={d.x_center - d.width / 2} y={D - 0.5} width={d.width} height={1} fill={ACCENT} pointerEvents="none" />)}
        {l.fire_exits.map((e) => <rect key={`${e.x}-${e.y}`} x={e.x - 0.7} y={Y(e.y) - 0.7} width={1.4} height={1.4} fill="#39d98a" stroke="#0b0b0e" strokeWidth={0.2} pointerEvents="none"><title>Fire exit</title></rect>)}
      </svg>
      <figcaption aria-live="polite">
        <i style={{ background: cur.color }} />
        <div><strong>{cur.name}{cur.area != null && `, ${num(cur.area)} m²`}</strong><p>{cur.use}</p></div>
      </figcaption>
      <p className="note">Hover over or select an area. Green squares: fire exits. Bright yellow lines: dock doors. Orange lines: picking belts. Yellow dashes: the only place where the belt crosses the main aisle. Purple dashes: mezzanine.</p>
    </figure>
  );
}
