create or replace function public.queue_booking_approval_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.target_type = 'attraction'
     and new.status = 'Approved'
     and old.status is distinct from new.status
     and nullif(btrim(new.tourist_email), '') is not null then
    insert into public.booking_notifications (booking_id, tourist_email, notification_type)
    values (new.id, new.tourist_email, 'approved');
  end if;

  return new;
end;
$$;

revoke all on function public.queue_booking_approval_notification() from public, anon, authenticated;

drop trigger if exists queue_booking_approval_notification on public.bookings;
create trigger queue_booking_approval_notification
  after update of status on public.bookings
  for each row execute function public.queue_booking_approval_notification();
