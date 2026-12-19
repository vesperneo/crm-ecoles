create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.platform_admins enable row level security;

revoke all on table public.platform_admins from anon, authenticated;
grant all on table public.platform_admins to service_role;

create function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins p
    where p.user_id = auth.uid()
  );
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.is_member(p_school uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.schools s on s.id = m.school_id
    where m.school_id = p_school
      and m.user_id = auth.uid()
      and s.status = 'active'
  );
$$;

create or replace function public.has_role(
  p_school uuid,
  p_roles public.member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.schools s on s.id = m.school_id
    where m.school_id = p_school
      and m.user_id = auth.uid()
      and s.status = 'active'
      and m.role = any (p_roles)
  );
$$;

revoke all on function public.is_member(uuid) from public, anon;
revoke all on function public.has_role(uuid, public.member_role[]) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.member_role[]) to authenticated;

drop policy memberships_select_self_or_staff on public.memberships;

create policy memberships_select_self_or_staff on public.memberships
  for select
  to authenticated
  using (
    (user_id = (select auth.uid()) and public.is_member(school_id))
    or public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create function public.create_school(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_name is null or btrim(p_name) = '' then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  insert into public.schools (name)
  values (btrim(p_name))
  returning id into v_id;

  return v_id;
end;
$$;

create function public.set_school_status(p_school uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('active', 'suspended') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  update public.schools
  set status = p_status
  where id = p_school;

  if not found then
    raise exception 'school_not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.create_school(text) from public, anon;
revoke all on function public.set_school_status(uuid, text) from public, anon;
grant execute on function public.create_school(text) to authenticated;
grant execute on function public.set_school_status(uuid, text) to authenticated;
