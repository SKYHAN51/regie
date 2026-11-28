"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

function useTimecode() {
  const [tc, setTc] = useState("--:--:--");
  useEffect(() => {
    const fmt = () =>
      new Date().toLocaleTimeString("nl-NL", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setTc(fmt());
    const id = setInterval(() => setTc(fmt()), 1000);
    return () => clearInterval(id);
  }, []);
  return tc;
}

export function TopBar({ tenant }: { tenant?: string }) {
  const path = usePathname();
  const sp = useSearchParams();
  const q = tenant ? `?tenant=${encodeURIComponent(tenant)}` : sp.get("tenant") ? `?tenant=${sp.get("tenant")}` : "";
  const tc = useTimecode();

  return (
    <header className="rk-topbar">
      <div className="rk-brand">
        <b>REGIE</b>
        <span>DE REGIEKAMER{tenant ? ` · ${tenant.toUpperCase()}` : ""}</span>
      </div>
      <nav className="rk-tabs">
        <a className="rk-tab" data-active={path?.includes("/mission")} href={`/mission${q}`}>MISSIE</a>
        <a className="rk-tab" data-active={path?.includes("/verantwoording")} href={`/verantwoording${q}`}>VERANTWOORDING</a>
      </nav>
      <div className="rk-status">
        <span className="rk-live"><i />LIVE</span>
        <span className="rk-timecode">{tc}</span>
      </div>
    </header>
  );
}
