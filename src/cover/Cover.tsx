import { Component, lazy, Suspense, useState, type ReactNode } from "react";
import group from "../../config/groupe.json";
import { DotBoard } from "../charts";

const Planet = lazy(() => import("./Planet")) as unknown as React.ComponentType<{ paused: boolean; onReady: (ok: boolean) => void }>;

/** Sans Internet ou sans carte graphique, la page de garde reste utilisable, seulement sans planète. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { console.warn("3D planet unavailable:", e.message); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function Cover() {
  const [paused, setPaused] = useState(false), [ready, setReady] = useState(false);
  return (
    <main className={ready ? "cover ready" : "cover"}>
      <h1 className="cover-title"><DotBoard text={group.titre} /></h1>
      <div className="cover-glow" aria-hidden="true" />
      <Quiet><Suspense fallback={null}><Planet paused={paused} onReady={setReady} /></Suspense></Quiet>
      <div className="cover-head"><p>{group.sujet}</p><p>{group.site}</p></div>
      <div className="cover-team">
        <h2>Presented by</h2>
        <ul>{group.membres.map((m, i) => <li key={i}>{m}</li>)}</ul>
      </div>
      <div className="cover-go">
        {ready && <button type="button" className="ghost" onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</button>}
        <a className="go" href="#overview">Open the dashboard</a>
      </div>
      <p className="cover-credit">3D planet by <a href="https://21st.dev/@fadeichev2121/components/orbit-delivery-hero">Maxim, 21st.dev</a></p>
    </main>
  );
}
