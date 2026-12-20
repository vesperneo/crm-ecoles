-- Lot 10a — catalogue de niveaux par école (modèle de données).
-- `level` était déjà du texte libre ; `LEVELS_BY_CYCLE` (codé en dur) ne
-- bornait que les dropdowns UI et l'import. La spec exige « chaque école
-- règle ses niveaux » → catalogue par école. La table est créée vide ; le
-- catalogue par défaut (les deux systèmes + maternelle) est fourni en code
-- au lot 10b (pas de seed en migration : éviter les écoles de test).

-- Ajout du cycle maternelle (AGENTS.md : TPS/PS/MS/GS). La valeur n'est PAS
-- utilisée dans cette migration (seulement le type), donc compatible avec
-- l'exécution en une seule transaction (PostgreSQL 12+).
alter type public.education_cycle add value if not exists 'maternelle';

create table public.school_levels (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  cycle public.education_cycle not null,
  label text not null check (btrim(label) <> ''),
  position int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id, cycle, label)
);

create index school_levels_school_id_idx on public.school_levels (school_id);
create index school_levels_school_cycle_idx
  on public.school_levels (school_id, cycle, position);

alter table public.school_levels enable row level security;

revoke all on table public.school_levels from anon, authenticated;
grant select, insert, update, delete on table public.school_levels to authenticated;
grant all on public.school_levels to service_role;

-- Lecture : tout membre de l'école (cohérent avec `classes_select_members`).
create policy school_levels_select_members on public.school_levels
  for select
  to authenticated
  using (public.is_member(school_id));

-- Écriture : direction + secrétariat (cohérent avec la gestion des classes).
create policy school_levels_insert_staff on public.school_levels
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );

create policy school_levels_update_staff on public.school_levels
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

create policy school_levels_delete_staff on public.school_levels
  for delete
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
  );