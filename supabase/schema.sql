-- Run this once in your Supabase project:
-- Dashboard -> SQL Editor -> New query -> Paste -> Run

create table if not exists public.rfid_docs (
  col text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);

-- Keep updated_at current on every update
create or replace function public.rfid_docs_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_rfid_docs_updated_at on public.rfid_docs;
create trigger trg_rfid_docs_updated_at
  before update on public.rfid_docs
  for each row execute function public.rfid_docs_touch_updated_at();

-- Enable real-time sync between CX1000, PC browser, and Vercel
alter publication supabase_realtime add table public.rfid_docs;

-- Row Level Security
alter table public.rfid_docs enable row level security;

-- Starter policy for initial prototype / store setup testing (no login screen yet).
-- IMPORTANT: Before running a live store with sensitive data, add Supabase Auth
-- and replace this policy so only authenticated staff accounts can read/write.
drop policy if exists "prototype_open_access" on public.rfid_docs;
create policy "prototype_open_access"
  on public.rfid_docs
  for all
  to anon, authenticated
  using (true)
  with check (true);
