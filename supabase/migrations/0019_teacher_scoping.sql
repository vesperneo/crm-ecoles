-- Lot 8b — cloisonnement « de ses classes » pour le rôle enseignant.
-- Approach : RESTRICTIVE policies (additive). The existing permissive policies
-- (direction/secretariat full access, parent/student family access) are left
-- untouched; a restrictive policy only further constrains what they grant.
-- A pure `enseignant` is limited to classes they are assigned to via
-- `class_teachers`; direction/secretariat and non-staff roles are unaffected.

create function public.is_teacher_of_class(p_class uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_teachers ct
    where ct.class_id = p_class
      and ct.teacher_user_id = auth.uid()
  );
$$;

revoke all on function public.is_teacher_of_class(uuid) from public, anon;
grant execute on function public.is_teacher_of_class(uuid) to authenticated;

-- ── attendance ──────────────────────────────────────────────────────────────

create policy attendance_restrict_teacher_select on public.attendance
  as restrictive for select to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy attendance_restrict_teacher_insert on public.attendance
  as restrictive for insert to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy attendance_restrict_teacher_update on public.attendance
  as restrictive for update to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy attendance_restrict_teacher_delete on public.attendance
  as restrictive for delete to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

-- ── grades ──────────────────────────────────────────────────────────────────

create policy grades_restrict_teacher_select on public.grades
  as restrictive for select to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy grades_restrict_teacher_insert on public.grades
  as restrictive for insert to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy grades_restrict_teacher_update on public.grades
  as restrictive for update to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy grades_restrict_teacher_delete on public.grades
  as restrictive for delete to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

-- ── homework ────────────────────────────────────────────────────────────────

create policy homework_restrict_teacher_select on public.homework
  as restrictive for select to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy homework_restrict_teacher_insert on public.homework
  as restrictive for insert to authenticated
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy homework_restrict_teacher_update on public.homework
  as restrictive for update to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  )
  with check (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

create policy homework_restrict_teacher_delete on public.homework
  as restrictive for delete to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

-- ── timetable_entries (teachers read only; writes are direction/secretariat) ─

create policy timetable_restrict_teacher_select on public.timetable_entries
  as restrictive for select to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(class_id)
  );

-- ── classes (teachers read only; writes are direction/secretariat) ──────────

create policy classes_restrict_teacher_select on public.classes
  as restrictive for select to authenticated
  using (
    public.has_role(school_id, array['direction', 'secretariat']::public.member_role[])
    or not public.has_role(school_id, array['enseignant']::public.member_role[])
    or public.is_teacher_of_class(id)
  );