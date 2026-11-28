"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { chainLabel, projectVerantwoording, type VerantwoordingState } from "@/core/projection/verantwoording";
import { apiFetch } from "../_lib/api";
import type { LedgerEntry } from "@/core/ledger/types";


const tc = (iso: string) => new Date(iso).toLocaleString("nl-NL", { hour12: false });
const pct = (n: number | null) => (n == null ? "—" : `${(n * 100).toFixed(0)}%`);

// Current halt state is itself derived from the ledger: the latest state_change
// carrying a tenant_status wins.
function isPaused(rows: LedgerEntry[]): boolean {
  for (let i = rows.length - 1; i >= 0; i--) {
    const s = (rows[i].output ?? {}) as { tenant_status?: string };
    if (rows[i].action_type === "state_change" && s.tenant_status) return s.tenant_status === "paused";
  }
  return false;
}

function VerantwoordingInner() {
  const tenant = useSearchParams().get("tenant") ?? process.env.NEXT_PUBLIC_REGIE_TENANT ?? "";
  const [v, setV] = useState<VerantwoordingState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!tenant) return;
    try {
      const res = await apiFetch(`/api/ledger?tenant=${encodeURIComponent(tenant)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`ledger ${res.status}`);
      const { entries, legacy_until_seq } = (await res.json()) as { entries: LedgerEntry[]; legacy_until_seq?: number };
      setV(projectVerantwoording(entries, { legacyUntilSeq: legacy_until_seq ?? 0 }));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [tenant]);

  useEffect(() => {
    load();
    const id = setInterval(load, 6000);
    return () => clearInterval(id);
  }, [load]);

  const paused = v ? isPaused(v.rows) : false;

  const toggleHalt = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/tenant/status", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenant_id: tenant, paused: !paused }),
      });
      await load();
    } finally { setBusy(false); }
  };

  const revert = async (seq: number) => {
    const reason = window.prompt("Reden voor terugdraaien?");
    if (!reason) return;
    const correction = window.prompt("Optioneel: corrigerend bericht (leeg = alleen loggen)") || undefined;
    await apiFetch("/api/revert", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenant_id: tenant, ledger_seq: seq, reason, correction }),
    });
    await load();
  };

  if (!tenant) {
    return <main className="rk-land"><h1>VERANTWOORDING</h1><p>Open met een tenant: <span className="rk-note">/verantwoording?tenant=&lt;id&gt;</span>.</p></main>;
  }

  return (
    <main className="rk-main">
      <section className="rk-vhead">
        <div className={`rk-chain ${v?.chain.ok === false ? "broken" : ""}`}>
          <span className="dot" />
          {v ? chainLabel(v.chain) : "KETEN INTACT · hash-geverifieerd"}
        </div>
        <div className="rk-vactions rk-noprint">
          <button className="rk-btn" onClick={() => window.print()}>Print / Export</button>
          <button className="rk-btn" data-v={paused ? "approve" : "reject"} disabled={busy} onClick={toggleHalt}>
            {paused ? "Hervat werker" : "Halt · stop werker"}
          </button>
        </div>
      </section>

      <div className="rk-stats">
        <div className="rk-stat"><span>Regels</span><b>{v?.total ?? "—"}</b></div>
        <div className="rk-stat"><span>Akkoordratio</span><b>{v ? pct(v.gate.approvalRate) : "—"}</b></div>
        <div className="rk-stat"><span>Gates</span><b>{v ? `${v.gate.approved}/${v.gate.requested}` : "—"}</b></div>
        <div className="rk-stat"><span>Teruggedraaid</span><b>{v?.reverts ?? "—"}</b></div>
        <div className="rk-stat"><span>Status</span><b style={{ color: paused ? "var(--red)" : "var(--lime)" }}>{paused ? "PAUZE" : "ACTIEF"}</b></div>
      </div>

      {v && v.executes.length > 0 && (
        <div className="rk-panel rk-noprint">
          <div className="rk-panel-h"><h2>Uitgevoerde acties · terugdraaibaar</h2><span className="rk-count">{v.executes.length}</span></div>
          <div className="rk-panel-b">
            {v.executes.map((e) => (
              <div className="rk-leadrow" key={e.seq}>
                <span className="s">#{e.seq} · {tc(e.ts)}</span>
                {e.reverted
                  ? <span className="rk-note">teruggedraaid</span>
                  : <button className="rk-btn" data-v="reject" onClick={() => revert(e.seq)}>Draai terug</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rk-panel rk-audit">
        <div className="rk-panel-h"><h2>Audit-log · {tenant}</h2><span className="rk-count">{err ? `bron: ${err}` : "bron: /api/ledger"}</span></div>
        <div className="rk-panel-b rk-scroll">
          <table className="rk-table">
            <thead><tr><th>#</th><th>tijd</th><th>actor</th><th>actie</th><th>onderwerp</th><th>hash</th></tr></thead>
            <tbody>
              {(v?.rows ?? []).map((r) => (
                <tr key={r.seq}>
                  <td>{r.seq}</td>
                  <td>{tc(r.ts)}</td>
                  <td><span className="rk-badge" data-a={r.actor}>{r.actor}</span></td>
                  <td>{r.action_type}</td>
                  <td className="rk-note">{r.subject_ref.lead_id?.slice(0, 8) ?? (r.subject_ref.ledger_seq != null ? `#${r.subject_ref.ledger_seq}` : "—")}</td>
                  <td className="rk-note">{r.hash.slice(0, 12)}…</td>
                </tr>
              ))}
              {(!v || v.rows.length === 0) && <tr><td colSpan={6} className="rk-empty">Geen regels.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}

export default function VerantwoordingPage() {
  return (
    <Suspense fallback={<main className="rk-main"><div className="rk-empty">Verbinden…</div></main>}>
      <VerantwoordingInner />
    </Suspense>
  );
}
