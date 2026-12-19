create type public.member_role as enum (
  'direction',
  'secretariat',
  'comptable',
  'enseignant',
  'parent',
  'eleve'
);

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  primary_color text,
  status text not null default 'active'
    check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null,
  created_at timestamptz not null default now(),
  unique (school_id, user_id, role)
);

create index memberships_user_id_idx on public.memberships (user_id);

alter table public.schools enable row level security;
alter table public.memberships enable row level security;

create function public.is_member(p_school uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.school_id = p_school
      and m.user_id = auth.uid()
  );
$$;

create function public.has_role(p_school uuid, p_roles public.member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.school_id = p_school
      and m.user_id = auth.uid()
      and m.role = any (p_roles)
  );
$$;

revoke all on function public.is_member(uuid) from public;
revoke all on function public.has_role(uuid, public.member_role[]) from public;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.member_role[]) to authenticated;

create policy schools_select_members on public.schools
  for select
  to authenticated
  using (public.is_member(id));

create policy schools_update_direction on public.schools
  for update
  to authenticated
  using (public.has_role(id, array['direction']::public.member_role[]))
  with check (public.has_role(id, array['direction']::public.member_role[]));

create policy memberships_select_self_or_staff on public.memberships
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create policy memberships_insert_direction on public.memberships
  for insert
  to authenticated
  with check (public.has_role(school_id, array['direction']::public.member_role[]));

create policy memberships_update_direction on public.memberships
  for update
  to authenticated
  using (public.has_role(school_id, array['direction']::public.member_role[]))
  with check (public.has_role(school_id, array['direction']::public.member_role[]));

create policy memberships_delete_direction on public.memberships
  for delete
  to authenticated
  using (public.has_role(school_id, array['direction']::public.member_role[]));

revoke all on table public.schools from anon, authenticated;
revoke all on table public.memberships from anon, authenticated;

grant select on table public.schools to anon, authenticated;
grant update (name, logo_url, primary_color) on table public.schools to authenticated;

grant select, insert, update, delete on table public.memberships to authenticated;

grant all on table public.schools to service_role;
grant all on table public.memberships to service_role;
