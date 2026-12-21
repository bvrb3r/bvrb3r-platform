-- PostgREST uses ON CONFLICT (barber_id) or (shop_id) without a predicate.
-- A partial index cannot satisfy that target. Ordinary unique indexes allow
-- multiple nulls, preserving the existing one-subject-per-wallet rule.
create unique index if not exists wallet_balances_barber_upsert_uidx
  on public.wallet_balances (barber_id);
create unique index if not exists wallet_balances_shop_upsert_uidx
  on public.wallet_balances (shop_id);
