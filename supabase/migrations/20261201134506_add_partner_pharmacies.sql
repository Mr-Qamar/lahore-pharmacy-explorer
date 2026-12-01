alter table public.pharmacies
  add column if not exists is_partner boolean not null default false,
  add column if not exists partner_since timestamptz,
  add column if not exists partner_notes text;

create index if not exists pharmacies_is_partner_idx
  on public.pharmacies (is_partner)
  where is_partner = true;
