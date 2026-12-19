-- Sanjos: schema, RLS, voting RPC, storage, realtime.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table public.people (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  nickname text,
  photo_path text,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table public.nominations (
  category_id uuid not null references public.categories(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  primary key (category_id, person_id)
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);

-- At most one open round at any time.
create unique index rounds_one_open on public.rounds ((true)) where status = 'open';
create index rounds_category_idx on public.rounds (category_id);

create table public.votes (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  voter_id uuid not null,
  person_id uuid not null references public.people(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (round_id, voter_id)
);
create index votes_round_idx on public.votes (round_id);

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Emails that become admins as soon as they sign in (see trigger below).
create table public.admin_emails (
  email text primary key
);

-- ---------------------------------------------------------------- helpers

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Promote a new auth user to admin when their email is on the allow-list.
create or replace function public.handle_new_user_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null
     and exists (select 1 from public.admin_emails where lower(email) = lower(new.email)) then
    insert into public.admins (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_admin
after insert or update of email on auth.users
for each row execute function public.handle_new_user_admin();

-- ---------------------------------------------------------------- RPCs

create or replace function public.cast_vote(p_round_id uuid, p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_category uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select category_id into v_category
  from public.rounds
  where id = p_round_id and status = 'open';

  if v_category is null then
    raise exception 'round_not_open' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.nominations
    where category_id = v_category and person_id = p_person_id
  ) then
    raise exception 'not_nominated' using errcode = 'P0001';
  end if;

  insert into public.votes (round_id, voter_id, person_id)
  values (p_round_id, v_uid, p_person_id)
  on conflict (round_id, voter_id)
  do update set person_id = excluded.person_id, updated_at = now();
end;
$$;

-- Opens a round for a category, closing any open round in the same transaction.
create or replace function public.open_round(p_category_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.rounds set status = 'closed', closed_at = now() where status = 'open';
  insert into public.rounds (category_id) values (p_category_id) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.close_round(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.rounds set status = 'closed', closed_at = now()
  where id = p_round_id and status = 'open';
end;
$$;

-- Reopens a closed round (keeping its votes), closing any other open round.
create or replace function public.reopen_round(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.rounds set status = 'closed', closed_at = now()
  where status = 'open' and id <> p_round_id;
  update public.rounds set status = 'open', closed_at = null where id = p_round_id;
end;
$$;

-- Deletes all rounds (and their votes) of one category.
create or replace function public.reset_category(p_category_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.rounds where category_id = p_category_id;
end;
$$;

-- Deletes every round and vote.
create or replace function public.reset_all_votes()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.votes where true;
  delete from public.rounds where true;
end;
$$;

revoke all on function public.cast_vote(uuid, uuid) from public, anon;
grant execute on function public.cast_vote(uuid, uuid) to authenticated;
revoke all on function public.open_round(uuid) from public, anon;
revoke all on function public.close_round(uuid) from public, anon;
revoke all on function public.reopen_round(uuid) from public, anon;
revoke all on function public.reset_category(uuid) from public, anon;
revoke all on function public.reset_all_votes() from public, anon;
grant execute on function public.open_round(uuid) to authenticated;
grant execute on function public.close_round(uuid) to authenticated;
grant execute on function public.reopen_round(uuid) to authenticated;
grant execute on function public.reset_category(uuid) to authenticated;
grant execute on function public.reset_all_votes() to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.people enable row level security;
alter table public.categories enable row level security;
alter table public.nominations enable row level security;
alter table public.rounds enable row level security;
alter table public.votes enable row level security;
alter table public.admins enable row level security;
alter table public.admin_emails enable row level security;

-- Public read
create policy people_read on public.people for select using (true);
create policy categories_read on public.categories for select using (true);
create policy nominations_read on public.nominations for select using (true);
create policy rounds_read on public.rounds for select using (true);

-- Admin write
create policy people_admin_write on public.people for all
  using (public.is_admin()) with check (public.is_admin());
create policy categories_admin_write on public.categories for all
  using (public.is_admin()) with check (public.is_admin());
create policy nominations_admin_write on public.nominations for all
  using (public.is_admin()) with check (public.is_admin());
create policy rounds_admin_write on public.rounds for all
  using (public.is_admin()) with check (public.is_admin());

-- Votes: own row or admin; no direct writes (no insert/update policies).
create policy votes_read_own on public.votes for select
  using (voter_id = auth.uid() or public.is_admin());
create policy votes_admin_delete on public.votes for delete
  using (public.is_admin());
revoke insert, update on public.votes from anon, authenticated;

-- Admins: a user can see whether they are an admin.
create policy admins_read_self on public.admins for select
  using (user_id = auth.uid());
-- admin_emails: no policies => no client access.

-- ---------------------------------------------------------------- storage

insert into storage.buckets (id, name, public)
values ('people-photos', 'people-photos', true)
on conflict (id) do update set public = true;

create policy people_photos_read on storage.objects for select
  using (bucket_id = 'people-photos');
create policy people_photos_admin_insert on storage.objects for insert
  with check (bucket_id = 'people-photos' and public.is_admin());
create policy people_photos_admin_update on storage.objects for update
  using (bucket_id = 'people-photos' and public.is_admin());
create policy people_photos_admin_delete on storage.objects for delete
  using (bucket_id = 'people-photos' and public.is_admin());

-- ---------------------------------------------------------------- realtime

alter table public.votes replica identity full;
alter table public.rounds replica identity full;
alter table public.nominations replica identity full;

alter publication supabase_realtime add table
  public.people, public.categories, public.nominations, public.rounds, public.votes;
