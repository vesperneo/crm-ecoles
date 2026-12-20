create table public.timetable_entries (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  class_id uuid not null,
  academic_year_id uuid not null,
  day_of_week int not null check (day_of_week between 1 and 6),
  period int not null check (period between 1 and 12),
  subject text not null check (btrim(subject) <> ''),
  room text,
  created_at timestamptz not null default now(),
  constraint timetable_class_fk
    foreign key (class_id, academic_year_id, school_id)
    references public.classes (id, academic_year_id, school_id)
    on delete cascade,
  unique (id, school_id),
  unique (class_id, academic_year_id, day_of_week, period)
);

create index timetable_school_id_idx on public.timetable_entries (school_id);
create index timetable_class_idx
  on public.timetable_entries (school_id, class_id, academic_year_id);

alter table public.timetable_entries enable row level security;

revoke all on table public.timetable_entries from anon, authenticated;
grant select, insert, update, delete on table public.timetable_entries to authenticated;
grant all on public.timetable_entries to service_role;

create policy timetable_select_school_or_family on public.timetable_entries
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

create policy timetable_insert_staff on public.timetable_entries
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create policy timetable_update_staff on public.timetable_entries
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

create policy timetable_delete_staff on public.timetable_entries
  for delete
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );