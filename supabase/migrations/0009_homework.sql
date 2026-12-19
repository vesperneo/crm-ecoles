create function public.is_parent_of_class(p_class uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.student_guardians sg
      on sg.student_id = e.student_id
      and sg.school_id = e.school_id
    join public.guardians g
      on g.id = sg.guardian_id
      and g.school_id = sg.school_id
    join public.schools sc on sc.id = e.school_id
    where e.class_id = p_class
      and g.user_id = auth.uid()
      and sc.status = 'active'
  );
$$;

create function public.is_student_in_class(p_class uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.students s
      on s.id = e.student_id
      and s.school_id = e.school_id
    join public.schools sc on sc.id = e.school_id
    where e.class_id = p_class
      and s.user_id = auth.uid()
      and sc.status = 'active'
  );
$$;

revoke all on function public.is_parent_of_class(uuid) from public, anon;
revoke all on function public.is_student_in_class(uuid) from public, anon;
grant execute on function public.is_parent_of_class(uuid) to authenticated;
grant execute on function public.is_student_in_class(uuid) to authenticated;

create table public.homework (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  class_id uuid not null,
  academic_year_id uuid not null,
  title text not null check (btrim(title) <> ''),
  description text,
  due_date date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint homework_class_fk
    foreign key (class_id, academic_year_id, school_id)
    references public.classes (id, academic_year_id, school_id)
    on delete cascade,
  unique (id, school_id)
);

create index homework_school_id_idx on public.homework (school_id);
create index homework_class_idx
  on public.homework (school_id, class_id, academic_year_id);

alter table public.homework enable row level security;

revoke all on table public.homework from anon, authenticated;
grant select, insert, update, delete on table public.homework to authenticated;
grant all on table public.homework to service_role;

create policy homework_select_school_or_family on public.homework
  for select
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'enseignant']::public.member_role[]
    )
    or public.is_parent_of_class(class_id)
    or public.is_student_in_class(class_id)
  );

create policy homework_insert_staff on public.homework
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create policy homework_update_staff on public.homework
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

create policy homework_delete_staff on public.homework
  for delete
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );