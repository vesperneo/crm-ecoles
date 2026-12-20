alter table public.payments
  add column voided_at timestamptz,
  add column voided_by uuid references auth.users (id) on delete set null,
  add column void_reason text;

-- Only the void columns are updatable by authenticated users.
grant update (voided_at, voided_by, void_reason) on public.payments to authenticated;

create policy payments_update_void on public.payments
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

-- Voided payments no longer count toward the invoice status.
create or replace function public.payments_refresh_invoice()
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
  where invoice_id = NEW.invoice_id
    and voided_at is null;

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

create trigger payments_void_refresh
  after update of voided_at on public.payments
  for each row execute function public.payments_refresh_invoice();

create or replace function public.invoices_refresh_status()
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
  where invoice_id = NEW.id
    and voided_at is null;

  NEW.status := case
    when v_paid >= NEW.amount then 'paid'
    when v_paid > 0 then 'partial'
    else 'unpaid'
  end;

  return NEW;
end;
$$;

create function public.log_payment_void()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if NEW.voided_at is not null and OLD.voided_at is null then
    insert into public.audit_log (school_id, actor_id, action, target_id)
    values (NEW.school_id, NEW.voided_by, 'payment.voided', NEW.id);
  end if;
  return NEW;
end;
$$;

revoke all on function public.log_payment_void() from public, anon;

create trigger payments_audit_void
  after update of voided_at on public.payments
  for each row execute function public.log_payment_void();

-- A void is final: corrections are recorded as new payments.
create function public.protect_payment_void()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if OLD.voided_at is not null and NEW.voided_at is null then
    raise exception 'void_is_final' using errcode = '23514';
  end if;
  return NEW;
end;
$$;

revoke all on function public.protect_payment_void() from public, anon;

create trigger payments_protect_void
  before update on public.payments
  for each row
  when (OLD.voided_at is not null)
  execute function public.protect_payment_void();