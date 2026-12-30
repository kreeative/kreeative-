-- Jehre — mobile money paid automatically with Jèko (migration `jeere_jeko`, project « Jehre », ref aezchxfvzfoqlvzchqyk).
--
-- Jehre is a Jèko « Service Provider »: a store links its OWN Jèko account to Jehre (she accepts in the Jèko app),
-- Jehre then opens Jèko's payment page for each order (Wave, Orange Money, MTN, Moov, Djamo), the money goes to the
-- store's Jèko account, never to Jehre. Jèko tells Jehre when it is paid (webhook TRANSACTION_COMPLETED), and the
-- order is marked paid on its own: no capture to check.
--
--   1. public.store_jeko: the store's link to Jèko (its business, its dedicated store, the key and the webhook
--      secret Jehre was given for it). Written and read only by the `jeko` Edge Function (service role); never
--      readable through the API (the function answers « relié » or not). The secrets never leave the server.
--   2. public.orders: nothing new (payment_status 'en_attente' → 'payee' | 'echouee', payment_ref = the Jèko
--      payment request, payment = « Wave (Jèko) »…), as the card already does.
-- Idempotent. Applying it changes no existing row.

create table if not exists public.store_jeko (
  store_id uuid primary key references public.stores (id) on delete cascade,
  -- the owner's Jèko phone (Côte d'Ivoire: +225 01|05|07 and 8 digits, Jèko's own rule)
  owner_phone text not null constraint store_jeko_phone check (owner_phone ~ '^\+225(01|05|07)[0-9]{8}$'),
  -- the link request sent to her Jèko app, and where it is
  link_request_id uuid,
  status text not null default 'demande' constraint store_jeko_status check (status in ('demande', 'lie', 'refuse', 'expire', 'detache')),
  merchant_business_id uuid,
  merchant_name text not null default '' check (char_length(merchant_name) <= 255),
  -- the store Jèko made for Jehre in her account (payments go there), the key Jehre made for it, its webhook
  jeko_store_id uuid,
  api_key_id text not null default '' check (char_length(api_key_id) <= 200),
  api_key text not null default '' check (char_length(api_key) <= 500),
  webhook_id uuid,
  webhook_secret text not null default '' check (char_length(webhook_secret) <= 500),
  -- the fee catalog Jehre assigned (Jehre's commission on these payments), empty when none
  fee_catalog_id uuid,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.store_jeko is 'Jehre: a store''s own Jèko account, linked to Jehre (Service Provider), for mobile money paid automatically. Written and read only by the `jeko` Edge Function.';
create index if not exists store_jeko_merchant on public.store_jeko (merchant_business_id);
create index if not exists store_jeko_request on public.store_jeko (link_request_id);
alter table public.store_jeko enable row level security;
-- no policy: only the service role (the function) reads or writes it
revoke all on public.store_jeko from anon, authenticated;
