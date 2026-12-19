create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_id uuid not null,
  created_at timestamptz not null default now()
);

create index audit_log_school_id_created_at_idx
  on public.audit_log (school_id, created_at desc);

alter table public.audit_log enable row level security;

revoke all on table public.audit_log from anon, authenticated;
grant select on table public.audit_log to authenticated;
grant all on table public.audit_log to service_role;

create policy audit_log_select_direction on public.audit_log
  for select
  to authenticated
  using (public.has_role(school_id, array['direction']::public.member_role[]));

create function public.log_membership_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    insert into public.audit_log (school_id, actor_id, action, target_id)
    values (OLD.school_id, auth.uid(), 'delete', OLD.id);
    return OLD;
  end if;

  insert into public.audit_log (school_id, actor_id, action, target_id)
  values (NEW.school_id, auth.uid(), lower(tg_op), NEW.id);
  return NEW;
end;
$$;

create function public.protect_last_direction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if OLD.role = 'direction' then
      if not exists (
        select 1
        from public.memberships m
        where m.school_id = OLD.school_id
          and m.role = 'direction'
          and m.id <> OLD.id
      ) then
        raise exception 'last_direction' using errcode = 'P0001';
      end if;
    end if;
    return OLD;
  end if;

  if OLD.role = 'direction'
    and (
      NEW.role <> 'direction'
      or NEW.school_id <> OLD.school_id
    ) then
    if not exists (
      select 1
      from public.memberships m
      where m.school_id = OLD.school_id
        and m.role = 'direction'
        and m.id <> OLD.id
    ) then
      raise exception 'last_direction' using errcode = 'P0001';
    end if;
  end if;

  return NEW;
end;
$$;

create trigger memberships_protect_last_direction
  before update or delete on public.memberships
  for each row execute function public.protect_last_direction();

create trigger memberships_audit
  after insert or update or delete on public.memberships
  for each row execute function public.log_membership_change();
