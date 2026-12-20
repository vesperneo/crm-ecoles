create table public.subscriptions (
  school_id uuid primary key references public.schools (id) on delete cascade,
  plan text not null check (btrim(plan) <> ''),
  starts_on date,
  ends_on date,
  amount numeric(10,2) check (amount is null or amount > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_dates_check
    check (starts_on is null or ends_on is null or ends_on >= starts_on)
);

alter table public.subscriptions enable row level security;

revoke all on table public.subscriptions from anon, authenticated;
grant select on table public.subscriptions to authenticated;
grant all on table public.subscriptions to service_role;

create policy subscriptions_select_platform on public.subscriptions
  for select
  to authenticated
  using (public.is_platform_admin());

create policy schools_select_platform on public.schools
  for select
  to authenticated
  using (public.is_platform_admin());

create trigger subscriptions_touch_updated
  before update on public.subscriptions
  for each row execute function public.touch_updated_at();

create function public.set_subscription(
  p_school uuid,
  p_plan text,
  p_starts_on date,
  p_ends_on date,
  p_amount numeric,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_plan is null or btrim(p_plan) = '' then
    raise exception 'invalid_subscription' using errcode = '22023';
  end if;

  if p_starts_on is not null
    and p_ends_on is not null
    and p_ends_on < p_starts_on then
    raise exception 'invalid_subscription' using errcode = '22023';
  end if;

  if p_amount is not null and p_amount <= 0 then
    raise exception 'invalid_subscription' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.schools where id = p_school
  ) then
    raise exception 'school_not_found' using errcode = 'P0002';
  end if;

  insert into public.subscriptions (
    school_id, plan, starts_on, ends_on, amount, notes
  )
  values (
    p_school,
    btrim(p_plan),
    p_starts_on,
    p_ends_on,
    p_amount,
    nullif(btrim(p_notes), '')
  )
  on conflict (school_id) do update set
    plan = excluded.plan,
    starts_on = excluded.starts_on,
    ends_on = excluded.ends_on,
    amount = excluded.amount,
    notes = excluded.notes;
end;
$$;

revoke all on function public.set_subscription(uuid, text, date, date, numeric, text) from public, anon;
grant execute on function public.set_subscription(uuid, text, date, date, numeric, text) to authenticated;