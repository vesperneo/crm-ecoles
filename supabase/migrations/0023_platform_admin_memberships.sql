-- Lot 15 — Nommer le personnel d'une école : l'admin plateforme (éditeur)
-- peut y insérer des memberships staff.
--
-- Blocage d'onboarding : la politique `memberships_insert_direction` exige un
-- direction existant dans l'école, or une école fraîchement créée n'en a
-- aucun — personne ne peut donc nommer son premier admin. L'éditeur peut
-- maintenant insérer des memberships ; le rôle est restreint au staff et
-- l'insertion se fait via la session de l'admin plateforme (et non
-- service_role), ainsi le trigger `memberships_audit` attribue l'acteur.

create policy memberships_insert_platform_admin on public.memberships
  for insert to authenticated
  with check (
    public.is_platform_admin()
    and role = any (
      array['direction', 'secretariat', 'comptable', 'enseignant']::public.member_role[]
    )
  );