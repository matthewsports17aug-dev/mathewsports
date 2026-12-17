-- ── Product categories (Matthew Sports inventory) ─────────────────
-- Categories are created in Inventory, then products are filed under them.
-- Deleting a category keeps its products; they just become uncategorised.

create table if not exists product_categories (
  id         text primary key default gen_random_uuid()::text,
  name       text not null unique,
  created_at timestamptz not null default now()
);

alter table products add column if not exists category_id text references product_categories(id) on delete set null;

alter table product_categories enable row level security;
grant select, insert, update, delete on product_categories to service_role;
