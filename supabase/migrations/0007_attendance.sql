create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  class_id uuid not null,
  academic_year_id uuid not null,
  academic_date date not null,
  status text not null check (status in ('absent', 'justified')),
  notes text,
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint attendance_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id)
    on delete cascade,
  constraint attendance_class_fk
    foreign key (class_id, academic_year_id, school_id)
    references public.classes (id, academic_year_id, school_id)
    on delete cascade,
  unique (id, school_id),
  unique (student_id, academic_date)
);

create index attendance_school_id_idx on public.attendance (school_id);
create index attendance_student_id_idx on public.attendance (student_id);
create index attendance_class_date_idx
  on public.attendance (school_id, class_id, academic_date);

alter table public.attendance enable row level security;

revoke all on table public.attendance from anon, authenticated;
grant select, insert, update, delete on table public.attendance to authenticated;
grant all on table public.attendance to service_role;

create policy attendance_select_school_or_family on public.attendance
  for select
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'enseignant']::public.member_role[]
    )
    or public.is_parent_of(student_id)
    or public.is_student_self(student_id)
  );

create policy attendance_insert_staff on public.attendance
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create policy attendance_update_staff on public.attendance
  for update
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  )
  with check (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create policy attendance_delete_staff on public.attendance
  for delete
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create function public.validate_attendance_context()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.enrollments e
    where e.student_id = NEW.student_id
      and e.school_id = NEW.school_id
      and e.academic_year_id = NEW.academic_year_id
      and e.class_id = NEW.class_id
  ) then
    raise exception 'not_enrolled' using errcode = '23503';
  end if;

  return NEW;
end;
$$;

revoke all on function public.validate_attendance_context() from public, anon;

create trigger attendance_validate_context
  before insert or update of student_id, class_id, academic_year_id, school_id on public.attendance
  for each row execute function public.validate_attendance_context();