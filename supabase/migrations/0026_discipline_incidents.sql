-- Lot 20 — Discipline (vie scolaire) : incidents de comportement.
-- Un incident = un événement de comportement pour un élève (catégorie libre,
-- gravité, description), enregistré par la direction / les enseignants, lisible
-- par la famille et l'élève. Les sanctions et le système de points sont des
-- suivis documentés (pas dans cette première tranche).

create table public.discipline_incidents (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  academic_date date not null,
  category text not null check (btrim(category) <> ''),
  severity text not null default 'faible'
    check (severity in ('faible', 'moyenne', 'grave')),
  description text,
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint discipline_incidents_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id) on delete cascade,
  unique (id, school_id)
);

create index discipline_incidents_student_idx
  on public.discipline_incidents (school_id, student_id, academic_date desc);

alter table public.discipline_incidents enable row level security;

revoke all on table public.discipline_incidents from anon, authenticated;
grant select, insert, update, delete on table public.discipline_incidents to authenticated;
grant all on public.discipline_incidents to service_role;

-- Lecture : staff de l'école + parent de l'élève + l'élève lui-même.
create policy discipline_incidents_select on public.discipline_incidents
  for select to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'enseignant']::public.member_role[]
    )
    or public.is_parent_of(student_id)
    or public.is_student_self(student_id)
  );

-- Écriture (enregistrement d'incident) : direction + enseignants (comme absences).
create policy discipline_incidents_insert on public.discipline_incidents
  for insert to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create policy discipline_incidents_update on public.discipline_incidents
  for update to authenticated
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

-- Suppression : direction seule.
create policy discipline_incidents_delete on public.discipline_incidents
  for delete to authenticated
  using (public.has_role(school_id, array['direction']::public.member_role[]));