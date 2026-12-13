import { FIRST, num, withUnit, type Data, type Kpi } from "../data";
import { Monthly } from "../charts";
import { Table, TabChecks, Tile } from "../ui";

const dec = (v: number) => (Number.isInteger(v) ? 0 : 1);
const target = (k: Kpi) => (k.target == null ? "monitor" : `${k.op} ${withUnit(num(k.target, dec(k.target)), k.unit)}`);

export function Kpis({ data: d }: { data: Data }) {
  const { list, demo } = d.kpi;
  const ok = (k: Kpi, v: number) => (k.target == null || k.op === "≈" ? null : k.op === "≥" ? v >= k.target : v <= k.target);
  const serie = (id: string) => list.find((k) => k.id === id)!;
  const otd = serie("otd3"), pick = serie("picking");
  const pickLow = Math.min(pick.target!, ...demo.series.picking);
  return (
    <>
      <h1>{list.length} indicators reviewed every month with Ducoll</h1>
      <div className="bento">
      <Tile title="KPI list" span={12} source="targets proposed by the team (exhibit 5), model values calculated from the workbook">
        <Table rows={list} cols={[
          { head: "KPI", cell: (k) => <b>{k.name}</b> }, { head: "Definition", cell: (k) => k.definition },
          { head: "Target", num: true, cell: target },
          { head: "Model value", num: true, cell: (k) => k.baseline?.value != null ? <span title={k.baseline.source}>{withUnit(num(k.baseline.value, 1), k.unit)}</span> : "not calculated" },
          { head: "Basis", cell: (k) => k.basis },
        ]} />
      </Tile>
      <Tile title={`Monthly dashboard, ${demo.month}`} span={12} className="demo" source="exhibit 5">
        <p className="chip">Example: demo values, made up to show the format</p>
        <ul className="tiles">
          {list.filter((k) => k.id in demo.values).map((k) => {
            const v = demo.values[k.id], s = ok(k, v);
            return (
              <li key={k.id}>
                <span>{k.name}</span>
                <b>{num(v, dec(v))}<small>{k.unit === "%" ? "%" : ` ${k.unit}`}</small></b>
                <em className={s == null ? "" : s ? "good" : "bad"}>{s == null ? "Monitored, no target" : `${s ? "✓ Met" : "✕ Not met"}, target ${target(k)}`}</em>
              </li>
            );
          })}
        </ul>
        <div className="duo">
          <div><h3>On-time delivery D+3 (%)</h3>
            <Monthly kind="line" unit="%" digits={1} min={96} max={100} height={200} target={{ value: otd.target!, label: "Target" }}
              series={[{ name: "On-time D+3", color: FIRST, values: demo.series.otd3 }]} /></div>
          <div><h3>Picking productivity (boxes per hour)</h3>
            <Monthly kind="line" unit="boxes per hour" digits={1} min={Math.floor(pickLow / 2) * 2 - 2} max={Math.floor(pickLow / 2) * 2 + 6} height={200} target={{ value: pick.target!, label: "Target" }}
              series={[{ name: "Boxes per hour", color: FIRST, values: demo.series.picking }]} /></div>
        </div>
      </Tile>
      <TabChecks checks={d.checks} tab="kpi" />
      </div>
    </>
  );
}
