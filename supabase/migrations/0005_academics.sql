create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  label text not null check (btrim(label) <> ''),
  starts_on date,
  ends_on date,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  unique (school_id, label),
  constraint academic_years_dates_check
    check (starts_on is null or ends_on is null or ends_on >= starts_on)
);

create index academic_years_school_id_idx
  on public.academic_years (school_id);
create unique index academic_years_current_unique
  on public.academic_years (school_id)
  where is_current;

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  academic_year_id uuid not null,
  name text not null check (btrim(name) <> ''),
  cycle public.education_cycle not null,
  level text not null check (btrim(level) <> ''),
  created_at timestamptz not null default now(),
  unique (id, school_id),
  unique (id, academic_year_id, school_id),
  unique (school_id, academic_year_id, name),
  constraint classes_year_fk
    foreign key (academic_year_id, school_id)
    references public.academic_years (id, school_id)
    on delete cascade
);

create index classes_school_id_idx on public.classes (school_id);
create index classes_academic_year_id_idx
  on public.classes (academic_year_id);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  class_id uuid not null,
  academic_year_id uuid not null,
  status text not null default 'active'
    check (status in ('active', 'completed', 'withdrawn')),
  created_at timestamptz not null default now(),
  unique (student_id, academic_year_id),
  constraint enrollments_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id)
    on delete cascade,
  constraint enrollments_class_fk
    foreign key (class_id, academic_year_id, school_id)
    references public.classes (id, academic_year_id, school_id)
    on delete cascade
);

create index enrollments_school_id_idx on public.enrollments (school_id);
create index enrollments_student_id_idx on public.enrollments (student_id);
create index enrollments_class_id_idx on public.enrollments (class_id);

alter table public.academic_years enable row level security;
alter table public.classes enable row level security;
alter table public.enrollments enable row level security;

revoke all on table public.academic_years from anon, authenticated;
revoke all on table public.classes from anon, authenticated;
revoke all on table public.enrollments from anon, authenticated;

grant select, insert, update, delete on table public.academic_years to authenticated;
grant select, insert, update, delete on table public.classes to authenticated;
grant select, insert, update, delete on table public.enrollments to authenticated;
grant all on table public.academic_years to service_role;
grant all on table public.classes to service_role;
grant all on table public.enrollments to service_role;

create function public.validate_enrollment_level()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student public.students%rowtype;
  v_class public.classes%rowtype;
begin
  select * into v_student
  from public.students s
  where s.id = NEW.student_id
    and s.school_id = NEW.school_id;

  select * into v_class
  from public.classes c
  where c.id = NEW.class_id
    and c.academic_year_id = NEW.academic_year_id
    and c.school_id = NEW.school_id;

  if v_student.id is null or v_class.id is null then
    raise exception 'invalid_enrollment' using errcode = '23503';
  end if;

  if v_student.cycle <> v_class.cycle or v_student.level <> v_class.level then
    raise exception 'class_mismatch' using errcode = '23514';
  end if;

  return NEW;
end;
$$;

revoke all on function public.validate_enrollment_level() from public, anon;

create trigger enrollments_validate_level
  before insert or update of student_id, class_id, academic_year_id, school_id
  on public.enrollments
  for each row execute function public.validate_enrollment_level();

create policy academic_years_select_members on public.academic_years
  for select
  to authenticated
  using (public.is_member(school_id));

create policy academic_years_insert_staff on public.academic_years
  for insert
  to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy academic_years_update_staff on public.academic_years
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy academic_years_delete_staff on public.academic_years
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy classes_select_members on public.classes
  for select
  to authenticated
  using (public.is_member(school_id));

create policy classes_insert_staff on public.classes
  for insert
  to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy classes_update_staff on public.classes
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy classes_delete_staff on public.classes
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy enrollments_select on public.enrollments
  for select
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'enseignant', 'comptable']::public.member_role[]
    )
    or public.is_parent_of(student_id)
    or public.is_student_self(student_id)
  );

create policy enrollments_insert_staff on public.enrollments
  for insert
  to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy enrollments_update_staff on public.enrollments
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy enrollments_delete_staff on public.enrollments
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );
