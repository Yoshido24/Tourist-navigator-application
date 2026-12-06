-- Apply after role-workflows.sql. Only the booking service writes verified emails.
alter table public.bookings add column if not exists tourist_email text;

create table if not exists public.guide_assignment_notifications (
  id uuid primary key default gen_random_uuid(),
  booking_id text not null references public.bookings(id) on delete cascade,
  guide_id text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'cancelled')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  claim_token uuid,
  created_at timestamptz not null default clock_timestamp(),
  sent_at timestamptz
);
alter table public.guide_assignment_notifications enable row level security;
revoke all on public.guide_assignment_notifications from public, anon, authenticated;

create or replace function public.guard_guide_assignment_delivery() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.guide_id is distinct from old.guide_id and exists (
    select 1 from public.guide_assignment_notifications n
    where n.booking_id = old.id and n.status = 'processing' and n.lease_until > now()
  ) then
    raise exception 'The guide notification is being sent. Try changing the guide again shortly.'
      using errcode = '55P03';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_guide_assignment_delivery() from public, anon, authenticated;
drop trigger if exists guard_guide_assignment_delivery on public.bookings;
create trigger guard_guide_assignment_delivery before update of guide_id on public.bookings
  for each row execute function public.guard_guide_assignment_delivery();

create or replace function public.queue_guide_assignment_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    update public.guide_assignment_notifications
      set status = 'cancelled', claim_token = null, lease_until = null
      where booking_id = new.id and status in ('pending', 'processing')
        and (guide_id is distinct from new.guide_id or new.status not in ('Assigned', 'Confirmed', 'Ongoing'));
  end if;
  if new.target_type = 'attraction' and new.status = 'Assigned'
     and new.guide_id is not null and nullif(new.tourist_email, '') is not null
     and (tg_op = 'INSERT' or new.guide_id is distinct from old.guide_id
          or old.status is distinct from 'Assigned' and old.status not in ('Confirmed', 'Ongoing')) then
    insert into public.guide_assignment_notifications (booking_id, guide_id)
    values (new.id, new.guide_id);
  end if;
  return new;
end;
$$;
revoke all on function public.queue_guide_assignment_notification() from public, anon, authenticated;
drop trigger if exists queue_guide_assignment_notification on public.bookings;
create trigger queue_guide_assignment_notification
  after insert or update of guide_id, status on public.bookings
  for each row execute function public.queue_guide_assignment_notification();

create or replace function public.claim_guide_assignment_notifications()
returns table (notification_id uuid, claim_token uuid, tourist_email text, guide_name text, guide_contact text, assigned_at timestamptz)
language sql security definer set search_path = public as $$
  with candidates as (
    select n.id
    from public.guide_assignment_notifications n
    join public.bookings b on b.id = n.booking_id and b.guide_id = n.guide_id
    join public.guides g on g.id = n.guide_id
    where ((n.status = 'pending' and n.next_attempt_at <= now())
       or (n.status = 'processing' and n.lease_until < now()))
      and b.status in ('Assigned', 'Confirmed', 'Ongoing')
      and b.tourist_email is not null
    order by n.created_at
    for update of b, n skip locked
    limit 5
  ), claimed as (
    update public.guide_assignment_notifications n
      set status = 'processing', attempts = n.attempts + 1,
          lease_until = now() + interval '5 minutes', claim_token = gen_random_uuid()
      from candidates c where n.id = c.id
      returning n.id, n.claim_token, n.booking_id, n.guide_id, n.created_at
  )
  select c.id, c.claim_token, b.tourist_email, g.name, g.contact, c.created_at
  from claimed c
  join public.bookings b on b.id = c.booking_id
  join public.guides g on g.id = c.guide_id;
$$;
revoke all on function public.claim_guide_assignment_notifications() from public, anon, authenticated;
grant execute on function public.claim_guide_assignment_notifications() to service_role;

create or replace function public.finish_guide_assignment_notification(p_id uuid, p_claim_token uuid, p_delivered boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.guide_assignment_notifications
    set status = case when p_delivered then 'sent' else 'pending' end,
        sent_at = case when p_delivered then now() else null end,
        next_attempt_at = case when p_delivered then next_attempt_at
          else now() + least(60, power(2, least(attempts, 6))::integer) * interval '1 minute' end,
        claim_token = null, lease_until = null
    where id = p_id and claim_token = p_claim_token and status = 'processing';
  return found;
end;
$$;
revoke all on function public.finish_guide_assignment_notification(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.finish_guide_assignment_notification(uuid, uuid, boolean) to service_role;
