// Root landing — the door into the control room. The product lives at /mission.
export default function Home() {
  return (
    <div className="rk-shell">
      <main className="rk-land">
        <h1>REGIE</h1>
        <p>
          De Regiekamer: mission control voor je AI-werkers. De werker stelt voor, jij beslist,
          en elke actie is zichtbaar, verklaarbaar en omkeerbaar. Elk cijfer is herleidbaar tot de ledger.
        </p>
        <a href="/mission">OPEN DE REGIEKAMER →</a>
      </main>
    </div>
  );
}
