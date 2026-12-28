-- Lot 16 — Éditeur : révocation du personnel d'une école.
-- Complète le lot 15 (nomination) : l'admin plateforme (éditeur) peut lire et
-- révoquer les memberships du STAFF d'une école. Restreint aux rôles staff —
-- les memberships parent/eleve gardent leurs flux dédiés (inscriptions/tuteurs).
-- Le trigger `protect_last_direction` protège toujours le dernier direction
-- (y compris contre l'éditeur) : on ne peut pas laisser une école sans admin.
-- La suppression se fait via la session de l'éditeur → le trigger
-- `memberships_audit` attribue l'acteur.

create policy memberships_select_platform_admin on public.memberships
  for select to authenticated
  using (public.is_platform_admin());

create policy memberships_delete_platform_admin on public.memberships
  for delete to authenticated
  using (
    public.is_platform_admin()
    and role = any (
      array['direction', 'secretariat', 'comptable', 'enseignant']::public.member_role[]
    )
  );