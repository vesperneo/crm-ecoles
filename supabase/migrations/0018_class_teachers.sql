create table public.class_teachers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  class_id uuid not null,
  academic_year_id uuid not null,
  teacher_user_id uuid not null references auth.users (id) on delete cascade,
  subject text check (subject is null or btrim(subject) <> ''),
  created_at timestamptz not null default now(),
  unique (id, school_id),
  unique (class_id, academic_year_id, teacher_user_id),
  constraint class_teachers_class_fk
    foreign key (class_id, academic_year_id, school_id)
    references public.classes (id, academic_year_id, school_id)
    on delete cascade
);

create index class_teachers_school_id_idx on public.class_teachers (school_id);
create index class_teachers_teacher_idx
  on public.class_teachers (school_id, teacher_user_id);
create index class_teachers_class_idx
  on public.class_teachers (school_id, class_id, academic_year_id);

alter table public.class_teachers enable row level security;

revoke all on table public.class_teachers from anon, authenticated;
grant select, insert, update, delete on table public.class_teachers to authenticated;
grant all on public.class_teachers to service_role;

create policy class_teachers_select_staff_or_self on public.class_teachers
  for select
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
    or teacher_user_id = (select auth.uid())
  );

create policy class_teachers_insert_staff on public.class_teachers
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create policy class_teachers_update_staff on public.class_teachers
  for update
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  )
  with check (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create policy class_teachers_delete_staff on public.class_teachers
  for delete
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create function public.validate_class_teacher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.memberships m
    where m.school_id = NEW.school_id
      and m.user_id = NEW.teacher_user_id
      and m.role = any (
        array['enseignant', 'direction']::public.member_role[]
      )
  ) then
    raise exception 'invalid_teacher' using errcode = '23514';
  end if;

  return NEW;
end;
$$;

revoke all on function public.validate_class_teacher() from public, anon;
grant execute on function public.validate_class_teacher() to authenticated;

create trigger class_teachers_validate_teacher
  before insert or update of teacher_user_id, school_id
  on public.class_teachers
  for each row execute function public.validate_class_teacher();