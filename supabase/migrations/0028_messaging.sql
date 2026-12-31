-- Lot 22 — Messagerie parents-enseignants : fils par élève + messages.
-- Un fil (message_threads) porte sur un élève d'une école ; les participants
-- sont dérivés (pas de table de participants) : parent de l'élève
-- (is_parent_of), enseignant d'une de ses classes (is_teacher_of_student) et
-- direction/secrétariat (has_role). Les messages sont immuables : aucune
-- politique/grant update ou delete pour authenticated ; seul le trigger
-- `messages_touch_thread` met à jour `last_message_at`.

create function public.is_teacher_of_student(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.class_teachers ct
      on ct.class_id = e.class_id
      and ct.school_id = e.school_id
      and ct.academic_year_id = e.academic_year_id
    join public.schools sc on sc.id = e.school_id
    where e.student_id = p_student
      and ct.teacher_user_id = auth.uid()
      and sc.status = 'active'
  );
$$;

revoke all on function public.is_teacher_of_student(uuid) from public, anon;
grant execute on function public.is_teacher_of_student(uuid) to authenticated;

create table public.message_threads (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  subject text not null
    check (btrim(subject) <> '' and char_length(subject) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  constraint message_threads_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id) on delete cascade,
  unique (id, school_id)
);

create index message_threads_school_idx
  on public.message_threads (school_id, last_message_at desc);
create index message_threads_student_idx
  on public.message_threads (school_id, student_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  thread_id uuid not null,
  sender_id uuid references auth.users (id) on delete set null,
  body text not null
    check (btrim(body) <> '' and char_length(body) <= 2000),
  created_at timestamptz not null default now(),
  constraint messages_thread_fk
    foreign key (thread_id, school_id)
    references public.message_threads (id, school_id) on delete cascade
);

create index messages_thread_idx
  on public.messages (thread_id, created_at);

alter table public.message_threads enable row level security;
alter table public.messages enable row level security;

revoke all on table public.message_threads from anon, authenticated;
revoke all on table public.messages from anon, authenticated;
grant select, insert on table public.message_threads to authenticated;
grant select, insert on table public.messages to authenticated;
grant all on public.message_threads to service_role;
grant all on public.messages to service_role;

create function public.is_thread_participant(p_thread uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.message_threads t
    where t.id = p_thread
      and (
        public.has_role(
          t.school_id,
          array['direction', 'secretariat']::public.member_role[]
        )
        or public.is_parent_of(t.student_id)
        or public.is_teacher_of_student(t.student_id)
      )
  );
$$;

revoke all on function public.is_thread_participant(uuid) from public, anon;
grant execute on function public.is_thread_participant(uuid) to authenticated;

-- Fils : lecture/écriture réservées aux participants de l'élève.
create policy message_threads_select_participant on public.message_threads
  for select to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat']::public.member_role[]
    )
    or public.is_parent_of(student_id)
    or public.is_teacher_of_student(student_id)
  );

create policy message_threads_insert_participant on public.message_threads
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      public.has_role(
        school_id,
        array['direction', 'secretariat']::public.member_role[]
      )
      or public.is_parent_of(student_id)
      or public.is_teacher_of_student(student_id)
    )
  );

-- Messages : lecture/écriture réservées aux participants du fil.
create policy messages_select_participant on public.messages
  for select to authenticated
  using (public.is_thread_participant(thread_id));

create policy messages_insert_participant on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_thread_participant(thread_id)
  );

-- Met à jour last_message_at du fil à chaque nouveau message.
create function public.touch_message_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.message_threads
     set last_message_at = new.created_at
   where id = new.thread_id
     and school_id = new.school_id;
  return new;
end;
$$;

revoke all on function public.touch_message_thread() from public, anon;
grant execute on function public.touch_message_thread() to authenticated;

create trigger messages_touch_thread
  after insert on public.messages
  for each row execute function public.touch_message_thread();
