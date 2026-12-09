-- Jehre — the capture of a mobile money transfer (Orange Money, MTN MoMo, Moov Money, Wave without a payment link).
-- The buyer sends the screenshot of her transfer with her order or her booking request: without it, nothing leaves.
-- The seller sees it in her dashboard and says « Paiement reçu » or « Pas reçu ».
--
-- The images live in a PRIVATE bucket. Only the `orders` and `bookings` functions (server key) write and read them;
-- the seller sees one through a link signed for a few minutes, after the function has checked the store is hers.
-- No storage policy is given to the browser on purpose.

alter table public.orders add column if not exists payment_proof text check (payment_proof is null or length(payment_proof) <= 200);
alter table public.appointments add column if not exists payment_proof text check (payment_proof is null or length(payment_proof) <= 200);

-- « a_verifier »: a capture waits for the seller; « refusee » / « refuse »: she did not receive the money
alter table public.orders drop constraint if exists orders_payment_status_valid;
alter table public.orders add constraint orders_payment_status_valid
  check (payment_status = any (array['', 'en_attente', 'a_verifier', 'payee', 'refusee', 'echouee', 'remboursee']));
alter table public.appointments drop constraint if exists appointments_deposit_valid;
alter table public.appointments add constraint appointments_deposit_valid
  check (deposit_status = any (array['', 'en_attente', 'a_verifier', 'recu', 'refuse', 'rembourse', 'garde']));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
