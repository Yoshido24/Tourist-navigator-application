-- Run only after tourist-booking-exports.sql against a disposable test project.
-- Every fixture is removed by the final rollback.
begin;

insert into auth.users (id, email) values
  ('f3a127d0-1dca-41c9-8c82-9f4c7a8c2001', 'tourist-export-1@example.invalid'),
  ('f3a127d0-1dca-41c9-8c82-9f4c7a8c2002', 'tourist-export-2@example.invalid');
insert into public.barangays (id, name) values
  ('tourist-export-area', 'Tourist Export Area');
insert into public.attractions (id, name, barangay_id) values
  ('tourist-export-place', 'Tourist Export Place', 'tourist-export-area');

insert into public.bookings
  (id, target_type, target_id, "attractionId", barangay_id, user_id, "travelerName", date, status, created_at)
values
  ('tourist-export-month-first', 'attraction', 'tourist-export-place', 'tourist-export-place', 'tourist-export-area', 
   'f3a127d0-1dca-41c9-8c82-9f4c7a8c2001', 'Tourist 1', '2026-10-01', 'Completed', '2026-09-30 16:00:00+00'),
  ('tourist-export-month-last', 'attraction', 'tourist-export-place', 'tourist-export-place', 'tourist-export-area', 
   'f3a127d0-1dca-41c9-8c82-9f4c7a8c2001', 'Tourist 1', '2026-10-31', 'Cancelled', '2026-10-30 16:00:00+00'),
  ('tourist-export-other-user', 'attraction', 'tourist-export-place', 'tourist-export-place', 'tourist-export-area', 
   'f3a127d0-1dca-41c9-8c82-9f4c7a8c2002', 'Tourist 2', '2026-10-15', 'Completed', '2026-10-14 16:00:00+00'),
  ('tourist-export-prior', 'attraction', 'tourist-export-place', 'tourist-export-place', 'tourist-export-area', 
   'f3a127d0-1dca-41c9-8c82-9f4c7a8c2001', 'Tourist 1', '2026-09-30', 'Completed', '2026-09-30 16:00:00+00');

set local role authenticated;

select set_config('request.jwt.claims', '{"sub":"f3a127d0-1dca-41c9-8c82-9f4c7a8c2001","role":"authenticated"}', true);
do $$
declare
  exported_ids text[];
begin
  select array_agg(booking_id order by booking_id)
    into exported_ids
  from public.export_tourist_bookings_for_month(date '2026-10-01');
  if exported_ids is distinct from array[
    'tourist-export-month-first',
    'tourist-export-month-last'
  ]::text[] then
    raise exception 'Tourist 1 export did not include exactly their October bookings: %', exported_ids;
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"f3a127d0-1dca-41c9-8c82-9f4c7a8c2002","role":"authenticated"}', true);
do $$
declare
  exported_ids text[];
begin
  select array_agg(booking_id order by booking_id)
    into exported_ids
  from public.export_tourist_bookings_for_month(date '2026-10-01');
  if exported_ids is distinct from array['tourist-export-other-user']::text[] then
    raise exception 'Tourist 2 export did not filter correctly: %', exported_ids;
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"f3a127d0-1dca-41c9-8c82-9f4c7a8c2001","role":"authenticated"}', true);
do $$
declare
  exported_ids text[];
begin
  select array_agg(booking_id order by booking_id)
    into exported_ids
  from public.export_tourist_bookings_for_month(date '2026-09-01');
  if exported_ids is distinct from array['tourist-export-prior']::text[] then
    raise exception 'Tourist 1 export for prior month did not work correctly: %', exported_ids;
  end if;
end $$;

reset role;
rollback;
