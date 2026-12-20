create table public.receipt_sequences (
  school_id uuid not null references public.schools (id) on delete cascade,
  year int not null check (year between 2000 and 2100),
  last_no int not null default 0 check (last_no >= 0),
  primary key (school_id, year)
);

alter table public.receipt_sequences enable row level security;

revoke all on table public.receipt_sequences from anon, authenticated;
grant all on table public.receipt_sequences to service_role;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  invoice_id uuid not null,
  amount numeric(10,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'check', 'transfer')),
  reference text,
  paid_on date not null default current_date,
  receipt_no text not null check (btrim(receipt_no) <> ''),
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint payments_invoice_fk
    foreign key (invoice_id, school_id)
    references public.invoices (id, school_id)
    on delete cascade,
  unique (id, school_id),
  unique (school_id, receipt_no)
);

create index payments_school_id_idx on public.payments (school_id);
create index payments_invoice_id_idx on public.payments (invoice_id);
create index payments_paid_on_idx on public.payments (school_id, paid_on);

alter table public.payments enable row level security;

revoke all on table public.payments from anon, authenticated;
grant select, insert on table public.payments to authenticated;
grant all on table public.payments to service_role;

create policy payments_select_school_or_family on public.payments
  for select
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'comptable']::public.member_role[]
    )
    or exists (
      select 1
      from public.invoices i
      where i.id = invoice_id
        and public.is_parent_of(i.student_id)
    )
  );

create policy payments_insert_staff on public.payments
  for insert
  to authenticated
  with check (
    public.has_role(
      school_id,
      array['direction', 'comptable']::public.member_role[]
    )
  );

create function public.next_receipt_number(p_school uuid, p_year int)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_no int;
begin
  insert into public.receipt_sequences (school_id, year, last_no)
  values (p_school, p_year, 1)
  on conflict (school_id, year)
  do update set last_no = receipt_sequences.last_no + 1
  returning last_no into v_no;

  return 'RC-' || p_year || '-' || lpad(v_no::text, 5, '0');
end;
$$;

revoke all on function public.next_receipt_number(uuid, int) from public, anon, authenticated;
grant execute on function public.next_receipt_number(uuid, int) to service_role;

create function public.payments_refresh_invoice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric;
begin
  select coalesce(sum(amount), 0)
  into v_paid
  from public.payments
  where invoice_id = NEW.invoice_id;

  update public.invoices
  set status = case
    when v_paid >= amount then 'paid'
    when v_paid > 0 then 'partial'
    else 'unpaid'
  end
  where id = NEW.invoice_id;

  return NEW;
end;
$$;

revoke all on function public.payments_refresh_invoice() from public, anon;

create trigger payments_refresh_invoice_trigger
  after insert on public.payments
  for each row execute function public.payments_refresh_invoice();

create function public.invoices_refresh_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric;
begin
  select coalesce(sum(amount), 0)
  into v_paid
  from public.payments
  where invoice_id = NEW.id;

  NEW.status := case
    when v_paid >= NEW.amount then 'paid'
    when v_paid > 0 then 'partial'
    else 'unpaid'
  end;

  return NEW;
end;
$$;

revoke all on function public.invoices_refresh_status() from public, anon;

create trigger invoices_refresh_status_trigger
  before update of amount on public.invoices
  for each row execute function public.invoices_refresh_status();

grant delete on table public.invoices to authenticated;

create policy invoices_delete_unpaid on public.invoices
  for delete
  to authenticated
  using (
    public.has_role(
      school_id,
      array['direction', 'comptable']::public.member_role[]
    )
    and not exists (
      select 1
      from public.payments p
      where p.invoice_id = invoices.id
    )
  );