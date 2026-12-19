create table public.grades (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  class_id uuid not null,
  academic_year_id uuid not null,
  subject text not null check (btrim(subject) <> ''),
  value numeric(4,2) not null check (value >= 0 and value <= 20),
  coefficient numeric(4,2) not null default 1 check (coefficient > 0),
  term int not null default 1 check (term in (1, 2)),
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint grades_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id)
    on delete cascade,
  constraint grades_class_fk
    foreign key (class_id, academic_year_id, school_id)
    references public.classes (id, academic_year_id, school_id)
    on delete cascade,
  unique (id, school_id)
);

create index grades_school_id_idx on public.grades (school_id);
create index grades_student_id_idx on public.grades (student_id);
create index grades_class_term_idx
  on public.grades (school_id, class_id, academic_year_id, term);

alter table public.grades enable row level security;

revoke all on table public.grades from anon, authenticated;
grant select, insert, update, delete on table public.grades to authenticated;
grant all on table public.grades to service_role;

create policy grades_select_school_or_family on public.grades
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

create policy grades_insert_staff on public.grades
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create policy grades_update_staff on public.grades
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

create policy grades_delete_staff on public.grades
  for delete
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create function public.validate_grade_context()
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

revoke all on function public.validate_grade_context() from public, anon;

create trigger grades_validate_context
  before insert or update of student_id, class_id, academic_year_id, school_id on public.grades
  for each row execute function public.validate_grade_context();