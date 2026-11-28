"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { projectMission, type MissionState } from "@/core/projection/mission";
import { apiFetch } from "../_lib/api";
import type { LedgerEntry } from "@/core/ledger/types";
import type { LeadState } from "@/core/lead/types";

const POLL_MS = 4000;
const HOT: LeadState[] = ["WON", "BOOKED"];

const tc = (iso: string) =>
  new Date(iso).toLocaleTimeString("nl-NL", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const euro = (n: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

function MissionInner() {
  const tenant = useSearchParams().get("tenant") ?? process.env.NEXT_PUBLIC_REGIE_TENANT ?? "";
  const [m, setM] = useState<MissionState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!tenant) return;
    try {
      const res = await apiFetch(`/api/ledger?tenant=${encodeURIComponent(tenant)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`ledger ${res.status}`);
      const { entries } = (await res.json()) as { entries: LedgerEntry[] };
      setM(projectMission(entries));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [tenant]);

  useEffect(() => {
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const resolve = async (seq: number, decision: "approve" | "reject") => {
    setBusy(seq);
    try {
      await apiFetch("/api/gate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenant_id: tenant, ledger_seq: seq, decision }),
      });
      await load();
    } finally {
      setBusy(null);
    }
  };

  if (!tenant) {
    return (
      <main className="rk-land">
        <h1>DE REGIEKAMER</h1>
        <p>Geen tenant geselecteerd. Open de missie met een tenant, bijvoorbeeld <span className="rk-note">/mission?tenant=&lt;id&gt;</span>.</p>
      </main>
    );
  }

  return (
    <main className="rk-main">
      <section className="rk-recovered">
        <div className="lbl">Herstelde omzet · deze periode</div>
        <div className="amt">{euro(m?.recoveredRevenue ?? 0)}<small>{(m?.wonReceipts.length ?? 0)} gewonnen</small></div>
        <div className="sub">Elk bedrag is herleidbaar tot een ondertekende ledger-regel. {err ? `· verbinding: ${err}` : "· bron: /api/ledger"}</div>
        {m && m.wonReceipts.length > 0 && (
          <div className="rk-receipts">
            {m.wonReceipts.map((r) => (
              <div className="rk-receipt" key={r.seq}>
                <span>lead {r.lead_id.slice(0, 8)}</span>
                <span><b>{euro(r.value)}</b> <span className="bron">bron: #{r.seq} · {tc(r.ts)}</span></span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="rk-cols">
        {/* Approval queue */}
        <div className="rk-panel">
          <div className="rk-panel-h"><h2>Wacht op akkoord</h2><span className="rk-count">{m?.approvalQueue.length ?? 0}</span></div>
          <div className="rk-panel-b rk-scroll">
            {!m || m.approvalQueue.length === 0 ? (
              <div className="rk-empty">Geen openstaande acties.<br />De werker stelt voor, jij beslist.</div>
            ) : (
              m.approvalQueue.map((g) => (
                <div className="rk-gate" key={g.seq}>
                  <div className="rk-gate-top">
                    <span className="rk-gate-intent">{g.intent ?? "actie"}</span>
                    {g.confidence != null && <span className="rk-conf">zekerheid {(g.confidence * 100).toFixed(0)}%</span>}
                  </div>
                  {g.draft_text && <div className="rk-gate-draft">{g.draft_text}</div>}
                  {g.rationale && <div className="rk-gate-why">waarom: {g.rationale}</div>}
                  <div className="rk-gate-why">bron: #{g.seq} · lead {g.lead_id?.slice(0, 8)} · {tc(g.ts)}</div>
                  <div className="rk-gate-actions">
                    <button className="rk-btn" data-v="approve" disabled={busy === g.seq} onClick={() => resolve(g.seq, "approve")}>Akkoord</button>
                    <button className="rk-btn" data-v="reject" disabled={busy === g.seq} onClick={() => resolve(g.seq, "reject")}>Afwijzen</button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Live worker feed */}
        <div className="rk-panel">
          <div className="rk-panel-h"><h2>Live werkerstroom</h2><span className="rk-count">{m?.feed.length ?? 0}</span></div>
          <div className="rk-panel-b rk-scroll">
            {!m || m.feed.length === 0 ? (
              <div className="rk-empty">Nog geen activiteit.<br />Zodra er een bericht binnenkomt, verschijnt het hier.</div>
            ) : (
              m.feed.map((f) => (
                <div className="rk-feed-item" key={f.seq}>
                  <div className="rk-feed-tc">{tc(f.ts)}</div>
                  <div className="rk-feed-body">
                    <div className="rk-feed-top">
                      <span className="rk-badge" data-a={f.actor}>{f.actor}</span>
                      <span className="rk-feed-meta">{f.action_type}{f.lead_id ? ` · lead ${f.lead_id.slice(0, 8)}` : ""}</span>
                      {f.confidence != null && <span className="rk-conf">{(f.confidence * 100).toFixed(0)}%</span>}
                    </div>
                    {f.rationale && <div className="rk-feed-r">{f.rationale}</div>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Lead board */}
        <div className="rk-panel">
          <div className="rk-panel-h"><h2>Leadbord</h2><span className="rk-count">bron: ledger</span></div>
          <div className="rk-panel-b">
            {!m ? (
              <div className="rk-empty">Verbinden…</div>
            ) : (
              (Object.entries(m.leadBoard) as [LeadState, number][]).map(([state, n]) => (
                <div className="rk-leadrow" key={state} data-hot={HOT.includes(state) && n > 0}>
                  <span className="s">{state}</span>
                  <span className="n">{n}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export default function MissionPage() {
  return (
    <Suspense fallback={<main className="rk-main"><div className="rk-empty">Verbinden…</div></main>}>
      <MissionInner />
    </Suspense>
  );
}
