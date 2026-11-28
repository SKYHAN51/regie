"use client";

import { useState } from "react";

interface MessageResult {
  outcome: "gate" | "dispatch" | "none";
  draft: { channel: string; text: string } | null;
  rationale: string;
  confidence: number;
  gate_seq: number | null;
}

const PRESETS = [
  "Wat is Regie?",
  "Is dit een echte AI?",
  "Kan de AI zomaar dingen doen zonder toestemming?",
];

const STEPS = [
  { key: "observe", label: "Observeren" },
  { key: "decide",  label: "Beslissen" },
  { key: "approve", label: "Goedkeuren" },
  { key: "execute", label: "Uitvoeren" },
] as const;

function getSessionId(): string {
  const key = "regie_demo_session_id";
  let id = window.localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(key, id);
  }
  return id;
}

export default function DemoPage() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<MessageResult | null>(null);
  const [resolved, setResolved] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function sendMessage(message: string) {
    setLoading(true);
    setError(null);
    setResult(null);
    setResolved(null);
    try {
      const res = await fetch("/api/demo/message", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session_id: getSessionId(), text: message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "onbekende fout");
      setResult(data as MessageResult);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function resolveGate(decision: "approve" | "reject") {
    if (!result?.gate_seq) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/demo/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session_id: getSessionId(), ledger_seq: result.gate_seq, decision }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "onbekende fout");
      setResolved(decision);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setText("");
    setResult(null);
    setResolved(null);
    setError(null);
  }

  // Which step the visitor's own message is currently at, for the flow diagram.
  const currentStepIndex =
    resolved != null ? 3 :
    result?.outcome === "gate" ? 2 :
    result ? 1 :
    loading ? 0 :
    -1;

  return (
    <main className="rk-main">
      <div className="rk-demo">
        <header className="rk-demo-head">
          <h1>Regie: glass-box demo</h1>
          <p>
            Stuur een bericht als klant. Bekijk wat de AI voorstelt en keur het zelf goed
            voor er iets &quot;verstuurd&quot; wordt.
          </p>
          <p className="rk-demo-technote">
            Technisch: elke stap hieronder is een echte, hash-chained ledger-entry, geen mockup.
          </p>
        </header>

        <div className="rk-flow" aria-hidden="true">
          {STEPS.map((s, i) => (
            <div
              key={s.key}
              className="rk-flow-step"
              data-active={i <= currentStepIndex}
              data-current={i === currentStepIndex}
            >
              {i > 0 && <span className="rk-flow-line" />}
              <span className="rk-flow-dot" />
              <span className="rk-flow-label">{s.label}</span>
            </div>
          ))}
        </div>

        <section className="rk-panel">
          <div className="rk-panel-h">
            <h2>Stuur een bericht</h2>
            <span className="rk-count">kanaal: web_form</span>
          </div>
          <div className="rk-panel-b">
            <div className="rk-presets">
              {PRESETS.map((p) => (
                <button key={p} type="button" className="rk-preset" disabled={loading} onClick={() => sendMessage(p)}>
                  {p}
                </button>
              ))}
            </div>

            <form
              className="rk-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) sendMessage(text.trim());
              }}
            >
              <input
                className="rk-input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Schrijf je eigen klantvraag…"
                disabled={loading}
                maxLength={500}
              />
              <button className="rk-btn" data-v="approve" type="submit" disabled={loading || !text.trim()}>
                Verwerken
              </button>
            </form>
          </div>
        </section>

        <section className="rk-panel">
          <div className="rk-panel-h">
            <h2>Wat de werker voorstelt</h2>
            {result ? (
              <button type="button" className="rk-reset" onClick={reset}>
                Opnieuw beginnen
              </button>
            ) : (
              <span className="rk-count">bron: ledger</span>
            )}
          </div>
          <div className="rk-panel-b">
            {error && <div className="rk-empty rk-error">{error}</div>}

            {loading && !result && <div className="rk-empty">AI denkt na…</div>}

            {!loading && !result && !error && (
              <div className="rk-empty">
                Nog geen bericht verstuurd.
                <br />
                Kies een vraag hierboven of schrijf je eigen.
              </div>
            )}

            {result &&
              (result.outcome === "none" ? (
                <div className="rk-empty">
                  De AI besloot geen antwoord te sturen voor dit bericht.
                  {result.rationale && (
                    <>
                      <br />
                      waarom: {result.rationale}
                    </>
                  )}
                </div>
              ) : (
                <div className="rk-gate">
                  <div className="rk-gate-top">
                    <span className="rk-gate-intent">
                      {result.outcome === "gate" ? "wacht op akkoord" : "verstuurd"}
                    </span>
                    <span className="rk-conf">zekerheid {(result.confidence * 100).toFixed(0)}%</span>
                  </div>

                  {result.draft?.text && <div className="rk-gate-draft">{result.draft.text}</div>}
                  {result.rationale && <div className="rk-gate-why">waarom: {result.rationale}</div>}
                  <div className="rk-gate-why">
                    kanaal: {result.draft?.channel ?? "—"}
                    {result.gate_seq != null ? ` · bron: #${result.gate_seq}` : ""}
                  </div>

                  {result.outcome === "gate" && result.gate_seq != null && !resolved && (
                    <div className="rk-gate-actions">
                      <button
                        className="rk-btn"
                        data-v="approve"
                        disabled={loading}
                        onClick={() => resolveGate("approve")}
                      >
                        Akkoord
                      </button>
                      <button
                        className="rk-btn"
                        data-v="reject"
                        disabled={loading}
                        onClick={() => resolveGate("reject")}
                      >
                        Afwijzen
                      </button>
                    </div>
                  )}

                  {resolved === "approve" && (
                    <div className="rk-resolved" data-v="approve">
                      ✓ Goedgekeurd en vastgelegd in de ledger (bron: #{result.gate_seq}).
                    </div>
                  )}
                  {resolved === "reject" && (
                    <div className="rk-resolved" data-v="reject">
                      Afgewezen. Ook dit staat vastgelegd in de ledger.
                    </div>
                  )}
                </div>
              ))}
          </div>
        </section>

        <p className="rk-note">
          Vertrouwensniveau 0: elke actie wacht op een mens. Deze demo draait op een apart,
          gesandboxed tenant: er wordt nooit echt iets naar een kanaal verstuurd, alleen de
          ledger wordt geschreven, precies zoals bij een echte tenant.
          <br />
          Wat dit bewijst: de AI stelt voor, u beslist, en elke stap is een verifieerbare
          ledger-entry, geen mockup. Wat dit niet laat zien: hoe het systeem zich gedraagt op
          hogere vertrouwensniveaus (auto-approve zonder gate). Deze demo staat altijd vast op
          niveau 0.
        </p>
      </div>
    </main>
  );
}
