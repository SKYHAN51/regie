// Tenant (spec §4.1). Every tenant-scoped row carries tenant_id; isolation is
// enforced at the data layer via Postgres RLS (see 0006_rls.sql).
export type Region = "EU" | "TR";        // drives compliance profile defaults
export type TenantStatus = "active" | "paused"; // paused = worker halted (Art. 14 kill switch)

export interface Tenant {
  id: string;
  name: string;
  region: Region;
  vertical_bundle_id: string; // which bundle this tenant runs
  status: TenantStatus;
  created_at: string;
}
