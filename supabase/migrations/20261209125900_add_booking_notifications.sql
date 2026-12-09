-- Booking notification queue for tourist notifications when booking is approved/rejected or guide is assigned

create table if not exists public.booking_notifications (
  id uuid default gen_random_uuid() primary key,
  booking_id text not null references public.bookings(id) on delete cascade,
  tourist_email text not null,
  notification_type text not null check (notification_type in ('approved', 'assigned', 'rejected')),
  rejection_reason text,
  guide_name text,
  guide_contact text,
  created_at timestamptz default now(),
  claim_token uuid,
  claimed_at timestamptz,
  delivered boolean default false,
  delivered_at timestamptz
);

create index if not exists idx_booking_notifications_booking_id on public.booking_notifications(booking_id);
create index if not exists idx_booking_notifications_unclaimed on public.booking_notifications(id) where claim_token is null and not delivered;

-- Function to claim and process notifications (similar to guide notifications)
create or replace function public.claim_booking_notifications()
returns table (
  notification_id uuid,
  booking_id text,
  tourist_email text,
  notification_type text,
  rejection_reason text,
  guide_name text,
  guide_contact text,
  claim_token uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_token uuid;
  v_row record;
begin
  v_claim_token := gen_random_uuid();
  
  for v_row in
    select n.id, n.booking_id, n.tourist_email, n.notification_type,
           n.rejection_reason, n.guide_name, n.guide_contact
    from booking_notifications n
    where n.claim_token is null and not n.delivered
    order by n.created_at asc
    limit 100
    for update
  loop
    update booking_notifications
    set claim_token = v_claim_token, claimed_at = now()
    where id = v_row.id;
    
    return query select
      v_row.id::uuid,
      v_row.booking_id,
      v_row.tourist_email,
      v_row.notification_type,
      v_row.rejection_reason,
      v_row.guide_name,
      v_row.guide_contact,
      v_claim_token;
  end loop;
end;
$$;

-- Function to mark notification as delivered
create or replace function public.finish_booking_notification(
  p_id uuid,
  p_claim_token uuid,
  p_delivered boolean
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update booking_notifications
  set
    delivered = p_delivered,
    delivered_at = case when p_delivered then now() else delivered_at end,
    claim_token = null
  where id = p_id and claim_token = p_claim_token;
  
  return found;
end;
$$;

-- Enable RLS on booking_notifications
alter table public.booking_notifications enable row level security;

-- Only service role can access notifications queue
create policy "Service role only" on public.booking_notifications
  for all using (auth.role() = 'service_role');

notify pgrst, 'reload schema';
