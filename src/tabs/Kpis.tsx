import type { CSSProperties } from "react";
import { exhibitName, FIRST, MONTHS_LONG, num, withUnit, type Data, type Kpi } from "../data";
import { DotNumber, Monthly } from "../charts";
import { Tile } from "../ui";
import { KpiRoute, target } from "./KpiRoute";

const dec = (v: number) => (Number.isInteger(v) ? 0 : 1);
const met = (k: Kpi, v: number) => (k.target == null || k.op === "≈" ? null : k.op === "≥" ? v >= k.target : v <= k.target);

/** La valeur face à sa cible, toujours au milieu. Un pourcentage élevé se lit près de 100 %, le reste part de zéro. La bande claire est le bon côté. */
function Bullet({ k, value }: { k: Kpi; value: number }) {
  if (k.target == null) return null;
  const top = k.unit === "%" && k.target > 50, lo = top ? 2 * k.target - 100 : 0, hi = top ? 100 : 2 * k.target;
  const x = Math.max(0, Math.min(1, (value - lo) / (hi - lo))) * 100, fmt = (v: number) => num(v, dec(v));
  return (
    <div className="bullet" data-side={k.op === "≥" ? "right" : "left"} data-ok={met(k, value) ?? undefined} style={{ "--x": `${x}%` } as CSSProperties} aria-hidden="true">
      <div><i /></div><p><span>{fmt(lo)}</span><span>{fmt(k.target)}</span><span>{fmt(hi)}</span></p>
    </div>
  );
}

export function Kpis({ data: d }: { data: Data }) {
  const { list, demo } = d.kpi;
  const serie = (id: string) => list.find((k) => k.id === id)!;
  const otd = serie("otd3"), pick = serie("picking");
  const pickLow = Math.min(pick.target!, ...demo.series.picking), pickHigh = Math.max(pick.target!, ...demo.series.picking);
  const shown = list.filter((k) => k.id in demo.values), judged = shown.filter((k) => met(k, demo.values[k.id]) != null);
  const bad = judged.filter((k) => !met(k, demo.values[k.id])), missed = (k: Kpi, id: string) => demo.series[id].filter((v) => !met(k, v)).length;
  const month = MONTHS_LONG.indexOf(demo.month);
  return (
    <>
      <h1>{list.length} indicators reviewed every month with Ducoll</h1>
      <div className="bento">
      <KpiRoute data={d} />
      <Tile title={`The monthly report, ${demo.month}`} span={12} className="demo" source={exhibitName(d.exhibits["5"]).toLowerCase()}>
        <p className="chip">Example: demo values, made up to show the format</p>
        <div className="hero-line">
          <DotNumber text={num(judged.length - bad.length)} />
          <p className="note"><b>of {num(judged.length)}</b> targets met<br />{bad.length ? `To discuss: ${bad.map((k) => k.name.toLowerCase()).join(", ")}` : "Nothing to discuss"}</p>
        </div>
        <ul className="tiles">
          {shown.map((k) => {
            const v = demo.values[k.id], s = met(k, v);
            return (
              <li key={k.id} data-bad={s === false || undefined}>
                <span>{k.name}</span>
                <b>{num(v, dec(v))}<small>{k.unit === "%" ? "%" : ` ${k.unit}`}</small></b>
                <Bullet k={k} value={v} />
                <em className={s == null ? "" : s ? "good" : "bad"}>{s == null ? "Monitored, no target" : `${s ? "✓ Met" : "✕ Not met"}, target ${target(k)}`}</em>
              </li>
            );
          })}
        </ul>
        <div className="duo">
          <div><h3>On-time delivery D+3 (%)</h3><p className="note">{missed(otd, "otd3")} months under {withUnit(num(otd.target), otd.unit)}, marked ✕</p>
            <Monthly kind="line" unit="%" digits={1} min={96} max={100} height={220} peak={month} miss={(v) => !met(otd, v)} target={{ value: otd.target!, label: "Target" }}
              series={[{ name: "On-time D+3", color: FIRST, values: demo.series.otd3 }]} /></div>
          <div><h3>Picking productivity (boxes per hour)</h3><p className="note">{missed(pick, "picking")} months under {num(pick.target)} boxes, marked ✕</p>
            <Monthly kind="line" unit="boxes per hour" digits={1} min={Math.floor(pickLow / 2) * 2 - 2} max={Math.ceil(pickHigh / 2) * 2 + 2} height={220} peak={month} miss={(v) => !met(pick, v)} target={{ value: pick.target!, label: "Target" }}
              series={[{ name: "Boxes per hour", color: FIRST, values: demo.series.picking }]} /></div>
        </div>
      </Tile>
      </div>
    </>
  );
}
