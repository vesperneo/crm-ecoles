create type public.education_cycle as enum ('primaire', 'college');

create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  first_name text not null check (btrim(first_name) <> ''),
  last_name text not null check (btrim(last_name) <> ''),
  birth_date date,
  cycle public.education_cycle not null,
  level text not null check (btrim(level) <> ''),
  user_id uuid unique references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint students_account_college_only
    check (cycle = 'college' or user_id is null),
  unique (id, school_id)
);

create index students_school_id_idx on public.students (school_id);

create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  first_name text not null check (btrim(first_name) <> ''),
  last_name text not null check (btrim(last_name) <> ''),
  email text not null check (btrim(email) <> ''),
  phone text,
  created_at timestamptz not null default now(),
  unique (id, school_id)
);

create index guardians_school_id_idx on public.guardians (school_id);
create unique index guardians_school_user_unique
  on public.guardians (school_id, user_id)
  where user_id is not null;
create unique index guardians_school_email_unique
  on public.guardians (school_id, lower(email));

create table public.student_guardians (
  student_id uuid not null,
  guardian_id uuid not null,
  school_id uuid not null references public.schools (id) on delete cascade,
  relationship text not null check (btrim(relationship) <> ''),
  created_at timestamptz not null default now(),
  primary key (student_id, guardian_id),
  constraint student_guardians_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id)
    on delete cascade,
  constraint student_guardians_guardian_fk
    foreign key (guardian_id, school_id)
    references public.guardians (id, school_id)
    on delete cascade
);

create index student_guardians_guardian_id_idx
  on public.student_guardians (guardian_id);
create index student_guardians_school_id_idx
  on public.student_guardians (school_id);

alter table public.students enable row level security;
alter table public.guardians enable row level security;
alter table public.student_guardians enable row level security;

revoke all on table public.students from anon, authenticated;
revoke all on table public.guardians from anon, authenticated;
revoke all on table public.student_guardians from anon, authenticated;

grant select, insert, update, delete on table public.students to authenticated;
grant select, insert, update, delete on table public.guardians to authenticated;
grant select, insert, update, delete on table public.student_guardians to authenticated;
grant all on table public.students to service_role;
grant all on table public.guardians to service_role;
grant all on table public.student_guardians to service_role;

create function public.is_parent_of(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.student_guardians sg
    join public.guardians g
      on g.id = sg.guardian_id
      and g.school_id = sg.school_id
    join public.students s
      on s.id = sg.student_id
      and s.school_id = sg.school_id
    join public.schools sc on sc.id = s.school_id
    where sg.student_id = p_student
      and g.user_id = auth.uid()
      and sc.status = 'active'
  );
$$;

create function public.is_student_self(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.schools sc on sc.id = s.school_id
    where s.id = p_student
      and s.user_id = auth.uid()
      and sc.status = 'active'
  );
$$;

revoke all on function public.is_parent_of(uuid) from public, anon;
revoke all on function public.is_student_self(uuid) from public, anon;
grant execute on function public.is_parent_of(uuid) to authenticated;
grant execute on function public.is_student_self(uuid) to authenticated;

create function public.validate_student_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if NEW.user_id is not null then
    if NEW.cycle <> 'college' then
      raise exception 'student_account_college_only' using errcode = '23514';
    end if;

    if not exists (
      select 1
      from public.memberships m
      where m.school_id = NEW.school_id
        and m.user_id = NEW.user_id
        and m.role = 'eleve'
    ) then
      raise exception 'student_membership_required' using errcode = '23514';
    end if;
  end if;

  return NEW;
end;
$$;

revoke all on function public.validate_student_account() from public, anon;
grant execute on function public.validate_student_account() to authenticated;

create trigger students_validate_account
  before insert or update of user_id, cycle, school_id on public.students
  for each row execute function public.validate_student_account();

create policy students_select_school_staff on public.students
  for select
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'comptable', 'enseignant']::public.member_role[]
    )
    or (user_id = (select auth.uid()) and public.is_member(school_id))
    or public.is_parent_of(id)
  );

create policy students_insert_staff on public.students
  for insert
  to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy students_update_staff on public.students
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy students_delete_staff on public.students
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy guardians_select_staff_or_self on public.guardians
  for select
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or (user_id = (select auth.uid()) and public.is_member(school_id))
  );

create policy guardians_insert_staff on public.guardians
  for insert
  to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy guardians_update_staff on public.guardians
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy guardians_delete_staff on public.guardians
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy student_guardians_select on public.student_guardians
  for select
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or public.is_parent_of(student_id)
    or public.is_student_self(student_id)
  );

create policy student_guardians_insert_staff on public.student_guardians
  for insert
  to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy student_guardians_update_staff on public.student_guardians
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy student_guardians_delete_staff on public.student_guardians
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );
