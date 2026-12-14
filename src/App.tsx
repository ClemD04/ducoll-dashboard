import { useEffect, useState } from "react";
import { clock, day, load, type Data, type Layout, type TabId } from "./data";
import { warm3D } from "./warm";
import { Cover } from "./cover/Cover";
import { Overview } from "./tabs/Overview";
import { Flows } from "./tabs/Flows";
import { Operations } from "./tabs/Operations";
import { Resources } from "./tabs/Resources";
import { Costs } from "./tabs/Costs";
import { Network } from "./tabs/Network";
import { Kpis } from "./tabs/Kpis";
import { Scene3D } from "./tabs/Scene3D";

const TABS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" }, { id: "flows", label: "Flows" }, { id: "operations", label: "Operations" },
  { id: "resources", label: "Resources" }, { id: "costs", label: "Costs and price" }, { id: "network", label: "Network" },
  { id: "kpi", label: "KPIs" }, { id: "3d", label: "3D view" },
];
// Sans onglet dans l'adresse, on arrive sur la page de garde.
const fromHash = (): TabId => TABS.find((t) => t.id === location.hash.slice(1))?.id ?? "cover";

export function App() {
  const [state, setState] = useState<{ data: Data; layout: Layout } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>(fromHash);

  useEffect(() => { load().then(setState, (e: Error) => setError(e.message)); }, []);
  useEffect(() => {
    const h = () => { setTab(fromHash()); scrollTo(0, 0); };
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);
  useEffect(() => {
    document.title = [TABS.find((t) => t.id === tab)?.label, "Ducoll"].filter(Boolean).join(", ");
    document.querySelector("nav [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [tab, state]);

  // sur la page de garde, c'est la planète qui passe d'abord : Cover s'en charge
  useEffect(() => { if (state && tab !== "cover" && tab !== "3d") warm3D(); }, [state, tab]);

  if (tab === "cover") return <Cover />;
  if (error) return (
    <main className="solo"><h1>Data not found</h1>
      <p>The file {error} could not be read. Run <code>npm run export</code> in the dashboard folder, then reload the page.</p></main>
  );
  if (!state) return <main className="solo"><p>Loading data…</p></main>;
  const { data, layout } = state;

  return (
    <>
      <header>
        <p className="brand"><a href="#cover" title="Cover page">Ducoll</a></p>
        <nav aria-label="Tabs">
          {TABS.map((t) => <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? "page" : undefined}>{t.label}</a>)}
        </nav>
      </header>
      <main>
        {data.meta.missing.length > 0 && (
          <div className="alert" role="status"><strong>Values not found in this workbook:</strong> {data.meta.missing.join("; ")}</div>
        )}
        {tab === "overview" && <Overview data={data} layout={layout} />}
        {tab === "flows" && <Flows data={data} />}
        {tab === "operations" && <Operations data={data} layout={layout} />}
        {tab === "resources" && <Resources data={data} />}
        {tab === "costs" && <Costs data={data} />}
        {tab === "network" && <Network data={data} />}
        {tab === "kpi" && <Kpis data={data} />}
        {tab === "3d" && <Scene3D data={data} layout={layout} />}
      </main>
      <footer>
        <p>Figures exported on {day(data.meta.exportedAt)} at {clock(data.meta.exportedAt)} from {data.meta.workbook}{data.meta.workbookModified && <>, saved on {day(data.meta.workbookModified)}</>}. Layout: {data.meta.layout}.</p>
      </footer>
    </>
  );
}
