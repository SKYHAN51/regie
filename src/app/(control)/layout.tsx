import { Suspense, type ReactNode } from "react";
import { TopBar } from "./_components/TopBar";

// Shared control-room chrome. The TopBar reads the URL, so it sits under
// Suspense (useSearchParams requirement in the App Router).
export default function ControlLayout({ children }: { children: ReactNode }) {
  return (
    <div className="rk-shell">
      <Suspense fallback={<div className="rk-topbar" />}>
        <TopBar />
      </Suspense>
      {children}
    </div>
  );
}
