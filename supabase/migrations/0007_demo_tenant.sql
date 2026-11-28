-- Demo tenant for the public skyhan.app "glass-box" showcase
-- (docs/superpowers/specs/2026-08-27-regie-glassbox-demo-design.md).
-- Fixed id so the demo API routes can reference it via REGIE_DEMO_TENANT_ID
-- without a lookup. Trust for this tenant is intentionally never seeded —
-- missing trust_state rows default to level 0, so every demo action gates.
insert into tenant (id, name, region, vertical_bundle_id, status)
values ('a1c9f5e2-6b3d-4a2f-9d71-0f6b6a1e6001', 'Regie Public Demo', 'EU', 'demo', 'active');
