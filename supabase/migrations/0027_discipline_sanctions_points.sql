-- Lot 21 — Discipline : sanctions et points de comportement.
-- discipline_sanctions : sanction (libellé libre, description, date) pour un
--   élève, optionnellement rattachée à un incident de la même école.
-- discipline_points : registre de points de comportement (delta entier non nul
--   borné ±20, motif). Le total par élève est la somme de ses deltas.
-- Mêmes gates que les incidents : écriture direction + enseignants, suppression
-- direction, lecture staff + parent + élève.

create table public.discipline_sanctions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  incident_id uuid,
  academic_date date not null,
  kind text not null check (btrim(kind) <> ''),
  description text,
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint discipline_sanctions_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id) on delete cascade,
  constraint discipline_sanctions_incident_fk
    foreign key (incident_id, school_id)
    references public.discipline_incidents (id, school_id)
    on delete set null (incident_id),
  unique (id, school_id)
);

create index discipline_sanctions_student_idx
  on public.discipline_sanctions (school_id, student_id, academic_date desc);
create index discipline_sanctions_incident_idx
  on public.discipline_sanctions (incident_id);

alter table public.discipline_sanctions enable row level security;

revoke all on table public.discipline_sanctions from anon, authenticated;
grant select, insert, update, delete on table public.discipline_sanctions to authenticated;
grant all on public.discipline_sanctions to service_role;

-- Lecture : staff de l'école + parent de l'élève + l'élève lui-même.
create policy discipline_sanctions_select on public.discipline_sanctions
  for select to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'enseignant']::public.member_role[]
    )
    or public.is_parent_of(student_id)
    or public.is_student_self(student_id)
  );

-- Écriture : direction + enseignants.
create policy discipline_sanctions_insert on public.discipline_sanctions
  for insert to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create policy discipline_sanctions_update on public.discipline_sanctions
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
create policy discipline_sanctions_delete on public.discipline_sanctions
  for delete to authenticated
  using (public.has_role(school_id, array['direction']::public.member_role[]));

create table public.discipline_points (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  academic_date date not null,
  delta integer not null check (delta <> 0 and delta >= -20 and delta <= 20),
  reason text not null check (btrim(reason) <> ''),
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint discipline_points_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id) on delete cascade,
  unique (id, school_id)
);

create index discipline_points_student_idx
  on public.discipline_points (school_id, student_id, academic_date desc);

alter table public.discipline_points enable row level security;

revoke all on table public.discipline_points from anon, authenticated;
grant select, insert, update, delete on table public.discipline_points to authenticated;
grant all on public.discipline_points to service_role;

-- Lecture : staff de l'école + parent de l'élève + l'élève lui-même.
create policy discipline_points_select on public.discipline_points
  for select to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'enseignant']::public.member_role[]
    )
    or public.is_parent_of(student_id)
    or public.is_student_self(student_id)
  );

create policy discipline_points_insert on public.discipline_points
  for insert to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'enseignant']::public.member_role[]
    )
  );

create policy discipline_points_update on public.discipline_points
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
create policy discipline_points_delete on public.discipline_points
  for delete to authenticated
  using (public.has_role(school_id, array['direction']::public.member_role[]));
