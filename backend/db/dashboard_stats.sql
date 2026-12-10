-- ============================================================
-- Dashboard numbers for organizers (run once in Supabase SQL editor)
--
-- Organizers can't read the bookings table (it holds every parent's
-- registrations). The dashboard only needs amounts, statuses and dates,
-- so this function returns just those, and only for meets the caller
-- created. Super Admins get every meet. No names, phones or emails.
-- Safe to run more than once.
-- ============================================================

create or replace function public.dashboard_bookings()
returns table (
  tournament_id   uuid,
  total_amount    numeric,
  paid_amount     numeric,
  payment_status  text,
  approval_status text,
  created_at      timestamptz,
  decided_at      timestamptz
)
language sql stable security definer set search_path = public as $$
  select b.tournament_id, b.total_amount, b.paid_amount, b.payment_status::text,
         b.approval_status::text, b.created_at, b.decided_at
    from public.bookings b
    join public.tournaments t on t.tournament_id = b.tournament_id
   where t.created_by = auth.uid()
      or (select role::text from public.profiles where id = auth.uid()) = 'super_admin';
$$;

revoke all on function public.dashboard_bookings() from public, anon;
grant execute on function public.dashboard_bookings() to authenticated;
