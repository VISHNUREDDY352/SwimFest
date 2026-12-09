-- ============================================================
-- SwimFest — activity logs for Super Admin → Logs
-- Adds the events that weren't logged yet, so every event card
-- and every person card tells the whole story:
--   USER_SIGNED_UP       a new account (profiles insert)
--   MEET_CREATED         a meet is created (any role)
--   MEET_STATUS_CHANGED  a meet moves status (submitted, approved,
--                        locked, completed, reopened, …)
--   PAYMENT_RECEIVED     an entry is marked PAID (Razorpay or staff)
-- All rows go to system_audit_logs (immutable, stamped with time
-- and IP by rbac_governance.sql). Logging never blocks the action
-- it records. Run once in Supabase → SQL Editor; safe to re-run.
-- Needs: schema.sql, role_policies.sql, rbac_governance.sql.
-- ============================================================

-- ── 1. New accounts ─────────────────────────────────────────
create or replace function public.log_user_signed_up()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.system_audit_logs (admin_id, action_type, target_entity, target_entity_id, notes)
  values (new.id, 'USER_SIGNED_UP', 'PROFILE', new.id::text,
          coalesce(nullif(trim(new.full_name), ''), 'New account') || ' · ' || coalesce(new.role::text, 'swimmer'));
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists profiles_log_signup on public.profiles;
create trigger profiles_log_signup after insert on public.profiles
  for each row execute function public.log_user_signed_up();

-- ── 2. New meets ────────────────────────────────────────────
create or replace function public.log_meet_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.system_audit_logs (admin_id, action_type, target_entity, target_entity_id, notes)
  values (coalesce(auth.uid(), new.created_by), 'MEET_CREATED', 'TOURNAMENT', new.tournament_id::text,
          new.title || coalesce(' · ' || new.city, '') || ' · ' || new.status::text);
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists tournaments_log_created on public.tournaments;
create trigger tournaments_log_created after insert on public.tournaments
  for each row execute function public.log_meet_created();

-- ── 3. Meet status changes ──────────────────────────────────
create or replace function public.log_meet_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.system_audit_logs (admin_id, action_type, target_entity, target_entity_id, notes)
    values (auth.uid(), 'MEET_STATUS_CHANGED', 'TOURNAMENT', new.tournament_id::text,
            new.title || ': ' || coalesce(old.status::text, '—') || ' → ' || new.status::text);
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists tournaments_log_status on public.tournaments;
create trigger tournaments_log_status after update of status on public.tournaments
  for each row execute function public.log_meet_status();

-- ── 4. Payments ─────────────────────────────────────────────
create or replace function public.log_payment_received()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.payment_status = 'PAID' and old.payment_status is distinct from 'PAID' then
    insert into public.system_audit_logs (admin_id, action_type, target_entity, target_entity_id, notes)
    select coalesce(auth.uid(), new.booked_by), 'PAYMENT_RECEIVED', 'TOURNAMENT', new.tournament_id::text,
           coalesce(t.title, 'Meet') || ': ' || coalesce(s.full_name, 'Swimmer')
           || ' · ₹' || to_char(coalesce(new.total_amount, 0), 'FM99,99,990')
           || coalesce(' · ' || new.booking_ref, '')
      from (select 1) one
      left join public.swimmers s on s.swimmer_id = new.swimmer_id
      left join public.tournaments t on t.tournament_id = new.tournament_id;
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists bookings_log_paid on public.bookings;
create trigger bookings_log_paid after update of payment_status on public.bookings
  for each row execute function public.log_payment_received();

-- ── 5. Faster log reads for the cards ───────────────────────
create index if not exists audit_time_idx   on public.system_audit_logs (created_at desc);
create index if not exists audit_target_idx on public.system_audit_logs (target_entity, target_entity_id);
create index if not exists audit_admin_idx  on public.system_audit_logs (admin_id);

notify pgrst, 'reload schema';

-- ── Check: this result proves the script ran ────────────────
select count(*) filter (where tgname in ('profiles_log_signup', 'tournaments_log_created', 'tournaments_log_status', 'bookings_log_paid')) as log_triggers_installed
  from pg_trigger;
