-- Lot 22b — libellés des expéditeurs d'un fil de messagerie (mobile).
-- Un participant d'un fil peut obtenir, pour chaque expéditeur ayant écrit
-- dans ce fil, son rôle dans l'école et son nom complet s'il est rattaché à
-- un dossier `guardians`. La fonction vérifie `is_thread_participant` :
-- un non-participant reçoit zéro ligne (aucune fuite cross-tenant/famille).

create function public.message_thread_participants(p_thread uuid)
returns table (
  user_id uuid,
  member_role public.member_role,
  full_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  with thread as (
    select t.id, t.school_id
    from public.message_threads t
    where t.id = p_thread
      and public.is_thread_participant(t.id)
  ),
  senders as (
    select distinct m.sender_id
    from public.messages m
    join thread on thread.id = m.thread_id
    where m.sender_id is not null
  )
  select
    s.sender_id as user_id,
    (
      select mem.role
      from public.memberships mem
      join thread on mem.school_id = thread.school_id
      where mem.user_id = s.sender_id
      order by case mem.role
        when 'direction' then 1
        when 'secretariat' then 2
        when 'enseignant' then 3
        when 'comptable' then 4
        when 'parent' then 5
        else 6
      end
      limit 1
    ) as member_role,
    (
      select btrim(g.first_name || ' ' || g.last_name)
      from public.guardians g
      join thread on g.school_id = thread.school_id
      where g.user_id = s.sender_id
      limit 1
    ) as full_name
  from senders s;
$$;

revoke all on function public.message_thread_participants(uuid) from public, anon;
grant execute on function public.message_thread_participants(uuid) to authenticated;
