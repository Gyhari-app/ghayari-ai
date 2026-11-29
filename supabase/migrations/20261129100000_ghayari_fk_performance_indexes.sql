-- GHAYARI performance: index foreign-key columns used for joins and deletes.
-- Additive only: no rows, policies, grants, or existing indexes are changed.

create index if not exists marketplace_commissions_order_item_id_idx
  on public.marketplace_commissions (order_item_id);

create index if not exists marketplace_commissions_supplier_user_id_idx
  on public.marketplace_commissions (supplier_user_id);

create index if not exists supplier_applications_reviewed_by_idx
  on public.supplier_applications (reviewed_by);
