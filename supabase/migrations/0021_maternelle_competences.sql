-- Lot 11a — évaluation par compétences (maternelle) : socle schéma.
-- Modèle distinct des notes /20 : la maternelle s'évalue par niveaux
-- d'acquisition de compétences. Le catalogue de compétences est par école
-- (miroir de `school_levels`) ; les échelles sont fixées (3 niveaux).

create type public.acquisition_level as enum ('na', 'eca', 'a');

create table public.maternelle_competencies (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  domain text not null check (btrim(domain) <> ''),
  label text not null check (btrim(label) <> ''),
  position int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  unique (school_id, domain, label)
);

create index maternelle_competencies_school_idx
  on public.maternelle_competencies (school_id, domain, position);

create table public.maternelle_assessments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  academic_year_id uuid not null,
  term int not null default 1 check (term in (1, 2)),
  competency_id uuid not null,
  level public.acquisition_level not null,
  noted_by uuid references auth.users (id) on delete set null,
  noted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (student_id, academic_year_id, term, competency_id),
  constraint maternelle_assessments_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id) on delete cascade,
  constraint maternelle_assessments_competency_fk
    foreign key (competency_id, school_id)
    references public.maternelle_competencies (id, school_id) on delete cascade,
  constraint maternelle_assessments_year_fk
    foreign key (academic_year_id, school_id)
    references public.academic_years (id, school_id) on delete cascade
);

create index maternelle_assessments_student_idx
  on public.maternelle_assessments (school_id, student_id, academic_year_id, term);
create index maternelle_assessments_competency_idx
  on public.maternelle_assessments (competency_id);

alter table public.maternelle_competencies enable row level security;
alter table public.maternelle_assessments enable row level security;

revoke all on table public.maternelle_competencies from anon, authenticated;
grant select, insert, update, delete on table public.maternelle_competencies to authenticated;
grant all on public.maternelle_competencies to service_role;

revoke all on table public.maternelle_assessments from anon, authenticated;
grant select, insert, update, delete on table public.maternelle_assessments to authenticated;
grant all on public.maternelle_assessments to service_role;

-- Catalogue de compétences : lecture membres ; écriture direction+secrétariat
-- (paramétrage, comme `school_levels`).
create policy maternelle_competencies_select_members on public.maternelle_competencies
  for select to authenticated
  using (public.is_member(school_id));

create policy maternelle_competencies_insert_staff on public.maternelle_competencies
  for insert to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy maternelle_competencies_update_staff on public.maternelle_competencies
  for update to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

create policy maternelle_competencies_delete_staff on public.maternelle_competencies
  for delete to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
  );

-- Évaluations : lecture staff + parent de l'élève (la maternelle n'a pas de
-- compte élève) ; écriture direction+enseignant (D4 : pas le secrétariat).
create policy maternelle_assessments_select_school_or_family on public.maternelle_assessments
  for select to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'enseignant']::public.member_role[]
    )
    or public.is_parent_of(student_id)
  );

create policy maternelle_assessments_insert_staff on public.maternelle_assessments
  for insert to authenticated
  with check (
    public.has_role(school_id, array['direction', 'enseignant']::public.member_role[])
  );

create policy maternelle_assessments_update_staff on public.maternelle_assessments
  for update to authenticated
  using (
    public.has_role(school_id, array['direction', 'enseignant']::public.member_role[])
  )
  with check (
    public.has_role(school_id, array['direction', 'enseignant']::public.member_role[])
  );

create policy maternelle_assessments_delete_staff on public.maternelle_assessments
  for delete to authenticated
  using (
    public.has_role(school_id, array['direction', 'enseignant']::public.member_role[])
  );

-- Intégrité : seuls les élèves du cycle maternelle ont des évaluations par
-- compétences (primaire/collège → notes).
create function public.validate_maternelle_assessment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.students s
    where s.id = NEW.student_id
      and s.school_id = NEW.school_id
      and s.cycle = 'maternelle'
  ) then
    raise exception 'not_maternelle' using errcode = '23514';
  end if;

  return NEW;
end;
$$;

revoke all on function public.validate_maternelle_assessment() from public, anon;
grant execute on function public.validate_maternelle_assessment() to authenticated;

create trigger maternelle_assessments_validate
  before insert or update of student_id, school_id
  on public.maternelle_assessments
  for each row execute function public.validate_maternelle_assessment();