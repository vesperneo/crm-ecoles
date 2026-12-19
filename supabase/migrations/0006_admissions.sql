create table public.leads (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  first_name text not null check (btrim(first_name) <> ''),
  last_name text not null check (btrim(last_name) <> ''),
  email text not null check (btrim(email) <> ''),
  phone text,
  desired_cycle public.education_cycle not null,
  desired_level text not null check (btrim(desired_level) <> ''),
  status text not null default 'new'
    check (status in ('new', 'contacted', 'visit', 'enrolled', 'lost')),
  notes text,
  student_id uuid references public.students (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index leads_school_id_idx on public.leads (school_id);
create index leads_school_status_idx on public.leads (school_id, status);

alter table public.leads enable row level security;

revoke all on table public.leads from anon, authenticated;
grant select, insert, update, delete on table public.leads to authenticated;
grant all on table public.leads to service_role;

create function public.validate_lead_student()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if NEW.student_id is not null then
    if not exists (
      select 1
      from public.students s
      where s.id = NEW.student_id
        and s.school_id = NEW.school_id
    ) then
      raise exception 'lead_student_mismatch' using errcode = '23514';
    end if;
  end if;

  return NEW;
end;
$$;

revoke all on function public.validate_lead_student() from public, anon;

create trigger leads_validate_student
  before insert or update of student_id, school_id on public.leads
  for each row execute function public.validate_lead_student();

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  NEW.updated_at = now();
  return NEW;
end;
$$;

create trigger leads_touch_updated_at
  before update on public.leads
  for each row execute function public.touch_updated_at();

create policy leads_select_staff on public.leads
  for select
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy leads_insert_staff on public.leads
  for insert
  to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy leads_update_staff on public.leads
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy leads_delete_staff on public.leads
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );
