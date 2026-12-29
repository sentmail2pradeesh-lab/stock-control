-- Run this in Supabase SQL Editor AFTER:
--   1. Installing the updated app/APK (with Login screen)
--   2. Creating your store account(s) under Authentication -> Users (or via Sign up)
--   3. Confirming you can sign in on BOTH the CX1000 and Vercel
--
-- This locks down `public.rfid_docs` so unauthenticated visitors with only
-- the public URL / publishable key CANNOT read, edit, or delete store data.

drop policy if exists "prototype_open_access" on public.rfid_docs;
drop policy if exists "authenticated_only" on public.rfid_docs;

revoke all on public.rfid_docs from anon;
grant select, insert, update, delete on public.rfid_docs to authenticated;

create policy "authenticated_only"
  on public.rfid_docs
  for all
  to authenticated
  using (true)
  with check (true);
