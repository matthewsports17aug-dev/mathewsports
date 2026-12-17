-- ── Product categories for POS 2 ──────────────────────────────────
-- Same as 0009, for the pos2_* tables: each branch keeps its own categories.
-- Deleting a category keeps its products; they just become uncategorised.

create table if not exists pos2_product_categories (
  id         text primary key default gen_random_uuid()::text,
  name       text not null unique,
  created_at timestamptz not null default now()
);

alter table pos2_products add column if not exists category_id text references pos2_product_categories(id) on delete set null;

alter table pos2_product_categories enable row level security;
grant select, insert, update, delete on pos2_product_categories to service_role;
