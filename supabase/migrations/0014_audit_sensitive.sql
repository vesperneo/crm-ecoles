create function public.log_sensitive_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text;
  v_actor uuid;
  v_target uuid;
  v_school uuid;
begin
  if tg_op = 'DELETE' then
    v_target := OLD.id;
    v_school := OLD.school_id;
    v_actor := auth.uid();

    if TG_TABLE_NAME = 'invoices' then
      v_action := 'invoice.deleted';
    elsif TG_TABLE_NAME = 'students' then
      v_action := 'student.deleted';
    else
      return OLD;
    end if;
  else
    v_target := NEW.id;
    v_school := NEW.school_id;

    if TG_TABLE_NAME = 'grades' then
      v_action := 'grade.recorded';
      v_actor := NEW.recorded_by;
    elsif TG_TABLE_NAME = 'payments' then
      v_action := 'payment.recorded';
      v_actor := NEW.recorded_by;
    else
      return NEW;
    end if;
  end if;

  insert into public.audit_log (school_id, actor_id, action, target_id)
  values (v_school, v_actor, v_action, v_target);

  if tg_op = 'DELETE' then
    return OLD;
  end if;
  return NEW;
end;
$$;

revoke all on function public.log_sensitive_action() from public, anon;

create trigger grades_audit_sensitive
  after insert on public.grades
  for each row execute function public.log_sensitive_action();

create trigger payments_audit_sensitive
  after insert on public.payments
  for each row execute function public.log_sensitive_action();

create trigger invoices_audit_sensitive
  after delete on public.invoices
  for each row execute function public.log_sensitive_action();

create trigger students_audit_sensitive
  after delete on public.students
  for each row execute function public.log_sensitive_action();