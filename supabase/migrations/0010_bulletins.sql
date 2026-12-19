create table public.bulletins (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  academic_year_id uuid not null,
  term int not null default 1 check (term in (1, 2)),
  status text not null default 'draft' check (status in ('draft', 'validated')),
  validated_by uuid references auth.users (id) on delete set null,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  constraint bulletins_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id)
    on delete cascade,
  unique (id, school_id),
  unique (student_id, academic_year_id, term)
);

create index bulletins_school_id_idx on public.bulletins (school_id);
create index bulletins_student_id_idx on public.bulletins (student_id);

alter table public.bulletins enable row level security;

revoke all on table public.bulletins from anon, authenticated;
grant select, insert, update, delete on table public.bulletins to authenticated;
grant all on table public.bulletins to service_role;

create policy bulletins_select_school_or_family on public.bulletins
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

create policy bulletins_insert_staff on public.bulletins
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create policy bulletins_update_direction on public.bulletins
  for update
  to authenticated
  using (
    public.has_role(school_id, array['direction']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction']::public.member_role[])
  );

create policy bulletins_delete_direction on public.bulletins
  for delete
  to authenticated
  using (
    public.has_role(school_id, array['direction']::public.member_role[])
  );

create function public.bulletin_subjects(
  p_student uuid,
  p_year uuid,
  p_term int
)
returns table (
  subject text,
  average numeric,
  coefficient_sum numeric,
  grades_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    g.subject as subject,
    round(sum(g.value * g.coefficient) / sum(g.coefficient), 2) as average,
    sum(g.coefficient) as coefficient_sum,
    count(*) as grades_count
  from public.grades g
  where g.student_id = p_student
    and g.academic_year_id = p_year
    and g.term = p_term
    and (
      auth.jwt() ->> 'role' = 'service_role'
      or public.has_role(
        g.school_id,
        array['direction', 'secretariat', 'enseignant']::public.member_role[]
      )
      or public.is_parent_of(g.student_id)
      or public.is_student_self(g.student_id)
    )
  group by g.subject
  order by g.subject;
$$;

create function public.bulletin_absences(p_student uuid, p_year uuid)
returns table (total bigint, justified bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*) as total,
    count(*) filter (where a.status = 'justified') as justified
  from public.attendance a
  where a.student_id = p_student
    and a.academic_year_id = p_year
    and (
      auth.jwt() ->> 'role' = 'service_role'
      or public.has_role(
        a.school_id,
        array['direction', 'secretariat', 'enseignant']::public.member_role[]
      )
      or public.is_parent_of(a.student_id)
      or public.is_student_self(a.student_id)
    );
$$;

revoke all on function public.bulletin_subjects(uuid, uuid, int) from public, anon;
revoke all on function public.bulletin_absences(uuid, uuid) from public, anon;
grant execute on function public.bulletin_subjects(uuid, uuid, int) to authenticated, service_role;
grant execute on function public.bulletin_absences(uuid, uuid) to authenticated, service_role;