import { Component, lazy, Suspense, useMemo, type ReactNode } from "react";
import { num, sum, type Data, type Layout } from "../data";
import { Plan } from "../Plan";
import { structureFacts, type Goods } from "../scene/model";
import { Facts, Tile } from "../ui";

const Warehouse = lazy(() => import("../scene/Warehouse"));

/** Sans carte graphique, l'onglet garde le plan et les cotes. */
class Fallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { console.warn("3D view unavailable:", e.message); }
  render() { return this.state.failed ? <p className="note">The 3D view needs WebGL, which this browser does not provide. The layout is below.</p> : this.props.children; }
}

export function Scene3D({ data: d, layout: l }: { data: Data; layout: Layout }) {
  const s = d.storage, m = l.mass_storage, b = l.building, need = l.needs_at_peak, lane = l.zones.find((z) => z.id === "quays")!;
  const { pallet_width: w, pallet_length: len, pallet_height: h, yard_eur: eur, yard_wide: wide, yard_per_stack: stack } = s, { boxes_per_pallet: boxes, boxes_per_mixed_pallet: mixed } = d.inputs;
  const size = useMemo((): Goods | null => (w.value && len.value && h.value && boxes.value && mixed.value && eur.value && wide.value && stack.value
    ? { w: w.value, l: len.value, h: h.value, boxes: boxes.value, mixed: mixed.value, yard: { eur: eur.value, wide: wide.value, stack: stack.value } } : null),
  [w.value, len.value, h.value, boxes.value, mixed.value, eur.value, wide.value, stack.value]);
  const st = useMemo(() => size && structureFacts(l, size), [l, size]);
  return (
    <>
      <h1>The warehouse to scale, with its stock at peak</h1>
      <div className="bento">
      <Tile span={12} className="scene-tile">
        {size ? <Fallback><Suspense fallback={<div className="scene-view" />}><Warehouse layout={l} size={size} team={{ average: d.opening.people_avg.value, peak: d.opening.people_peak.value }} telescopic={d.telescopic?.scene} /></Suspense></Fallback>
          : <p className="note">The pallet figures are missing from the workbook, so the scene cannot be drawn.</p>}
      </Tile>
      {st && <Tile title="Columns, our proposal" span={12}
        note="The layout file has no columns, and a building this deep needs some inside. These lines run between back-to-back rows and between can lanes, and keep every door, aisle and fire exit clear. One line stops at the racks, where a beam takes over above the dock doors. They are yellow in the scene and are not a structural calculation."
        source={`config/structure.json and ${d.meta.layout}. Frame inspired by “Warehouse #7” by iliayurchenkov, CC BY 4.0.`}>
        <Facts cols items={[
          { label: "Inside columns", value: num(st.count), detail: `${st.lines.length} lines, at x = ${st.lines.map((x) => num(x, 1)).join(", ")} m` },
          { label: "Roof spans", value: `${num(Math.min(...st.spans), 1)} to ${num(Math.max(...st.spans), 1)} m` },
          { label: "Distance between frames", value: `${num(Math.min(...st.spacing), 1)} to ${num(Math.max(...st.spacing), 1)} m` },
          { label: "Rack positions lost", value: num(st.lost.racks), detail: `${num(st.left.racks)} left for a peak need of ${num(need.rack_storage)}` },
          { label: "Picking slots lost", value: num(st.lost.picking), detail: `${num(st.left.picking)} left for a peak need of ${num(need.picking_slots)}` },
          { label: "Mass storage positions lost", value: num(st.lost.mass), detail: `${num(st.left.mass)} left for a peak need of ${num(need.cans_mass)}` },
        ]} />
      </Tile>}
      <Tile title="Dimensions" span={12} source={`${d.meta.layout}, Forklift Cost Calculator for the trucks`}>
        <Facts cols items={[
          { label: "Building", value: `${num(b.width_x)} × ${num(b.depth_y)} m`, detail: `${num(b.clear_height_m)} m clear height` },
          { label: "Dock doors", value: num(l.dock_doors.length), detail: `one every ${num(l.dock_doors[1].x_center - l.dock_doors[0].x_center, 1)} m, shared by reception and shipping` },
          { label: "Dock lanes", value: `${num(lane.y1 - lane.y0, 1)} m`, detail: "behind each door" },
          { label: "Fire exits", value: num(l.fire_exits.length), detail: `never more than ${num(l.fire_exit_max_gap_m)} m apart along the walls` },
          { label: "Picking belt", value: num(l.conveyors.belt_modules.count), detail: `one picker, in a ${num(l.belt_aisles[0].width)} m aisle closed to trucks` },
          { label: "Gravity lanes", value: `${num(l.racks.gravity_lanes.places)} places`, detail: `for the ${num(l.racks.gravity_lanes.references)} tier A references, refilled from the rear` },
          { label: "Reach trucks", value: num(d.forklift.count), detail: d.forklift.model.replace(/ \(.*/, "") },
          { label: "Racks", value: `${num(l.racks.total_bays)} bays`, detail: `${l.racks.rows.length} rows, ${l.racks.levels} levels, ${num(l.racks.capacity_positions)} positions` },
          { label: "Mass storage", value: `${num(sum(m.lane_blocks.map((x) => x.lanes)))} lanes`, detail: `${m.lane_depth_pallets} pallets deep, ${m.stack_height} high` },
          { label: "Loaded pallet", value: `${num(w.value, 1)} × ${num(len.value, 1)} × ${num(h.value, 1)} m`, detail: "width, length, height" },
        ]} />
      </Tile>
      <Tile title="Reference layout" span={12}><Plan layout={l} /></Tile>
      </div>
    </>
  );
}
