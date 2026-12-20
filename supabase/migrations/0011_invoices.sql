create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  student_id uuid not null,
  label text not null check (btrim(label) <> ''),
  amount numeric(10,2) not null check (amount > 0),
  due_date date,
  status text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint invoices_student_fk
    foreign key (student_id, school_id)
    references public.students (id, school_id)
    on delete cascade,
  unique (id, school_id)
);

create index invoices_school_id_idx on public.invoices (school_id);
create index invoices_student_id_idx on public.invoices (student_id);
create index invoices_status_idx on public.invoices (school_id, status);

alter table public.invoices enable row level security;

revoke all on table public.invoices from anon, authenticated;
grant select, insert on table public.invoices to authenticated;
grant update (label, amount, due_date) on table public.invoices to authenticated;
grant all on table public.invoices to service_role;

create policy invoices_select_school_or_family on public.invoices
  for select
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'secretariat', 'comptable']::public.member_role[]
    )
    or public.is_parent_of(student_id)
  );

create policy invoices_insert_staff on public.invoices
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'comptable']::public.member_role[]
    )
  );

create policy invoices_update_staff on public.invoices
  for update
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'comptable']::public.member_role[]
    )
  )
  with check (
    public.has_role(
      school_id,
      array['direction', 'comptable']::public.member_role[]
    )
  );