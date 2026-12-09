-- Run against a disposable database after all migrations.
begin;

insert into public.barangays (id, name) values ('booking-notice-area', 'Booking notice area');
insert into public.attractions (id, name, barangay_id)
values ('booking-notice-attraction', 'Booking notice attraction', 'booking-notice-area');
insert into public.bookings (
  id, target_type, target_id, "attractionId", barangay_id, status, tourist_email
)
values (
  'booking-notice-test', 'attraction', 'booking-notice-attraction',
  'booking-notice-attraction', 'booking-notice-area', 'Pending', 'verified@example.invalid'
);

update public.bookings
set status = 'Approved'
where id = 'booking-notice-test';

do $$
begin
  if (select count(*) from public.booking_notifications
      where booking_id = 'booking-notice-test' and notification_type = 'approved') <> 1 then
    raise exception 'Approving a booking must queue exactly one confirmation';
  end if;
  if not exists (
    select 1 from public.booking_notifications
    where booking_id = 'booking-notice-test'
      and tourist_email = 'verified@example.invalid'
  ) then
    raise exception 'Approval notification must use the verified tourist email';
  end if;
end $$;

update public.bookings
set status = 'Approved'
where id = 'booking-notice-test';

do $$
begin
  if (select count(*) from public.booking_notifications
      where booking_id = 'booking-notice-test' and notification_type = 'approved') <> 1 then
    raise exception 'An unchanged approval status must not queue a duplicate confirmation';
  end if;
end $$;

rollback;
