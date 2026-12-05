-- Additive installation: no previous app tables, data or private-media bucket are modified.
-- Run in the existing Supabase SQL Editor. Safe to re-run this file.
begin;
create table if not exists public.couple_v2_members (
  slot smallint primary key check (slot in (1,2)),
  pass_hash text not null,
  display_name text not null default '',
  avatar_id uuid,
  theme text not null default 'rose',
  created_at timestamptz not null default now()
);
create table if not exists public.couple_v2_pair (
  id smallint primary key default 1 check (id=1),
  paired boolean not null default false,
  initiated_by smallint references public.couple_v2_members(slot),
  code_hash text,
  code_expires timestamptz,
  paired_at timestamptz
);
insert into public.couple_v2_pair(id) values(1) on conflict do nothing;
create table if not exists public.couple_v2_sessions (
  token_hash text primary key, slot smallint not null references public.couple_v2_members(slot),
  expires_at timestamptz not null, created_at timestamptz not null default now()
);
create index if not exists couple_v2_sessions_slot_idx on public.couple_v2_sessions(slot);
create table if not exists public.couple_v2_settings (
  id smallint primary key default 1 check(id=1),
  title text not null default 'Our Little World',
  tagline text not null default 'Two hearts, one little world.',
  since date, banner_id uuid
);
insert into public.couple_v2_settings(id) values(1) on conflict do nothing;
create table if not exists public.couple_v2_media (
  id uuid primary key, owner smallint not null references public.couple_v2_members(slot),
  path text not null unique, mime text not null, bytes integer not null check(bytes between 1 and 3000000),
  created_at timestamptz not null default now()
);
create table if not exists public.couple_v2_events (
  id uuid primary key default gen_random_uuid(),
  owner smallint not null references public.couple_v2_members(slot),
  kind text not null check(kind in ('memory','story','feeling','note','letter','song','station','date','bucket','capsule','sticker')),
  title text not null default '', body text not null default '', mood text not null default '',
  media_id uuid references public.couple_v2_media(id), url text,
  event_date timestamptz, expires_at timestamptz, done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists couple_v2_events_created_idx on public.couple_v2_events(created_at desc);
create table if not exists public.couple_v2_reactions (
  event_id uuid not null references public.couple_v2_events(id) on delete cascade,
  slot smallint not null references public.couple_v2_members(slot), emoji text not null,
  primary key(event_id,slot)
);
create table if not exists public.couple_v2_notifications (
  id uuid primary key default gen_random_uuid(), recipient smallint not null references public.couple_v2_members(slot),
  actor smallint not null references public.couple_v2_members(slot), kind text not null,
  read_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists couple_v2_notifications_recipient_idx on public.couple_v2_notifications(recipient,created_at desc);
create table if not exists public.couple_v2_subscriptions (
  endpoint text primary key, slot smallint not null references public.couple_v2_members(slot),
  session_hash text not null references public.couple_v2_sessions(token_hash) on delete cascade,
  subscription jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.couple_v2_rate (
  key text primary key, window_start timestamptz not null default now(), hits integer not null default 0
);
-- Transactional, server-only rate limiting.
create or replace function public.couple_v2_rate_hit(p_key text,p_seconds integer,p_limit integer)
returns boolean language plpgsql set search_path=public as $$
declare n integer;
begin
  insert into public.couple_v2_rate(key,window_start,hits) values(p_key,now(),1)
  on conflict(key) do update set
    hits=case when couple_v2_rate.window_start < now()-make_interval(secs=>p_seconds) then 1 else couple_v2_rate.hits+1 end,
    window_start=case when couple_v2_rate.window_start < now()-make_interval(secs=>p_seconds) then now() else couple_v2_rate.window_start end
  returning hits into n;
  return n<=p_limit;
end $$;
create or replace function public.couple_v2_pair_start(p_slot smallint,p_hash text)
returns boolean language plpgsql set search_path=public as $$
begin
  update public.couple_v2_pair set initiated_by=p_slot,code_hash=p_hash,code_expires=now()+interval '15 minutes'
    where id=1 and not paired;
  return found;
end $$;
create or replace function public.couple_v2_pair_confirm(p_slot smallint,p_hash text)
returns boolean language plpgsql set search_path=public as $$
begin
  update public.couple_v2_pair set paired=true,paired_at=now(),initiated_by=null,code_hash=null,code_expires=null
    where id=1 and not paired and initiated_by<>p_slot and code_hash=p_hash and code_expires>now();
  return found;
end $$;
-- Password change and session revocation in a single transaction.
create or replace function public.couple_v2_change_pass(p_slot smallint,p_old text,p_other_hash text,p_new text,p_keep text)
returns boolean language plpgsql set search_path=public as $$
begin
  perform 1 from public.couple_v2_members order by slot for update;
  if not exists(select 1 from public.couple_v2_members where slot<>p_slot and pass_hash=p_other_hash) then return false; end if;
  update public.couple_v2_members set pass_hash=p_new where slot=p_slot and pass_hash=p_old;
  if not found then return false; end if;
  delete from public.couple_v2_sessions where slot=p_slot and token_hash<>p_keep;
  return true;
end $$;
-- Emergency privacy lock requires current passcode in the API. Retains stored data.
create or replace function public.couple_v2_lock_space(p_slot smallint,p_hash text)
returns boolean language plpgsql set search_path=public as $$
begin
  if not exists(select 1 from public.couple_v2_members where slot=p_slot and pass_hash=p_hash) then return false; end if;
  update public.couple_v2_pair set paired=false,initiated_by=null,code_hash=null,code_expires=null where id=1;
  delete from public.couple_v2_sessions;
  return true;
end $$;
-- No browser database access. Service-role access only; no RLS policies granted.
do $$ declare t text; begin
  foreach t in array array['members','pair','sessions','settings','media','events','reactions','notifications','subscriptions','rate'] loop
    execute format('alter table public.%I enable row level security','couple_v2_'||t);
    execute format('revoke all on public.%I from public,anon,authenticated','couple_v2_'||t);
    execute format('grant select,insert,update,delete on public.%I to service_role','couple_v2_'||t);
  end loop;
end $$;
revoke execute on function public.couple_v2_rate_hit(text,integer,integer),public.couple_v2_pair_start(smallint,text),public.couple_v2_pair_confirm(smallint,text),public.couple_v2_change_pass(smallint,text,text,text,text),public.couple_v2_lock_space(smallint,text) from public,anon,authenticated;
grant execute on function public.couple_v2_rate_hit(text,integer,integer),public.couple_v2_pair_start(smallint,text),public.couple_v2_pair_confirm(smallint,text),public.couple_v2_change_pass(smallint,text,text,text,text),public.couple_v2_lock_space(smallint,text) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('couple-v2-media','couple-v2-media',false,3000000,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=3000000,allowed_mime_types=excluded.allowed_mime_types;
-- Restrict this bucket even if the earlier app has permissive generic storage policies.
-- The server service_role bypasses RLS; anonymous/authenticated browser clients do not.
drop policy if exists couple_v2_browser_isolation on storage.objects;
create policy couple_v2_browser_isolation on storage.objects as restrictive for all to anon,authenticated
  using (bucket_id <> 'couple-v2-media') with check (bucket_id <> 'couple-v2-media');
commit;
