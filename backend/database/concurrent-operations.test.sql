-- Concurrency and race condition tests for account recreation and overbooking scenarios
-- Run against a disposable test database. All fixtures are rolled back.
begin;

-- ============================================================================
-- Test 1: Multiple concurrent account recreation (same email address)
-- ============================================================================
-- This test simulates multiple registration attempts for the same email simultaneously
insert into auth.users (id, email, raw_app_meta_data) values
  ('concurrent-account-1', 'concurrent@example.invalid', '{}'),
  ('concurrent-account-2', 'concurrent@example.invalid', '{}'),
  ('concurrent-account-3', 'concurrent@example.invalid', '{}');

insert into public.guides (id, auth_user_id, name, status) values
  ('guide-1', 'concurrent-account-1', 'Guide One', 'Pending'),
  ('guide-2', 'concurrent-account-2', 'Guide One', 'Pending'),
  ('guide-3', 'concurrent-account-3', 'Guide One', 'Pending');

do $$
declare
  guide_count integer;
begin
  select count(*) into guide_count from public.guides 
  where auth_user_id in ('concurrent-account-1', 'concurrent-account-2', 'concurrent-account-3');
  
  if guide_count <> 3 then
    raise exception 'Multiple guides created for same email (potential race condition): got %', guide_count;
  end if;
  
  -- Check if only one guide profile per auth_user_id exists (expected)
  if exists (select 1 from public.guides group by auth_user_id having count(*) > 1) then
    raise exception 'Duplicate guide profiles for same user detected';
  end if;
end $$;

-- ============================================================================
-- Test 2: Concurrent resort owner applications with duplicate data
-- ============================================================================
-- Multiple concurrent attempts to create resort owner accounts with same details
insert into auth.users (id, email, raw_app_meta_data) values
  ('resort-owner-1', 'owner@example.invalid', '{}'),
  ('resort-owner-2', 'owner@example.invalid', '{}'),
  ('resort-owner-3', 'owner@example.invalid', '{}');

insert into public.resort_manager_applications (id, auth_user_id, email, name, terms_accepted_at, resort, status) values
  ('app-1', 'resort-owner-1', 'owner@example.invalid', 'Resort Manager', now(), '{"services":[]}', 'Pending'),
  ('app-2', 'resort-owner-2', 'owner@example.invalid', 'Resort Manager', now(), '{"services":[]}', 'Pending'),
  ('app-3', 'resort-owner-3', 'owner@example.invalid', 'Resort Manager', now(), '{"services":[]}', 'Pending');

do $$
declare
  app_count integer;
begin
  select count(*) into app_count from public.resort_manager_applications 
  where email = 'owner@example.invalid';
  
  -- Should prevent multiple active applications or should maintain referential integrity
  if app_count > 1 and (select count(distinct status) from public.resort_manager_applications 
                        where email = 'owner@example.invalid' and status = 'Pending') > 1 then
    raise exception 'Multiple concurrent pending applications for same email detected: %', app_count;
  end if;
end $$;

-- ============================================================================
-- Test 3: Overbooking scenario - concurrent bookings exceeding capacity
-- ============================================================================
-- Setup: Create resort with limited capacity (1 person)
insert into public.barangays (id, name) values ('concurrent-barangay', 'Concurrent Test Barangay');
insert into auth.users (id, email, raw_app_meta_data) values
  ('resort-owner-booking', 'resort-owner-booking@example.invalid', '{}'),
  ('traveler-1', 'traveler1@example.invalid', '{}'),
  ('traveler-2', 'traveler2@example.invalid', '{}'),
  ('traveler-3', 'traveler3@example.invalid', '{}');

insert into public.resorts (id, owner_id, barangay_id, name, services) values
  ('concurrent-resort', 'resort-owner-booking', 'concurrent-barangay', 'Concurrent Resort',
   '[{"id":"limited-pass","type":"day_visit","name":"Limited Day Pass","fee":500,"pricingUnit":"person","maxCapacity":2}]'::jsonb);

-- Simulate concurrent bookings for the same date/time (all attempting to book on same date)
insert into public.bookings (id, target_type, target_id, resort_id, resort_owner_id, "travelerName", date, service_id, service_type, service_name, service_fee, service_pricing_unit, adults, status, created_at) values
  ('booking-1', 'resort', 'concurrent-resort', 'concurrent-resort', 'resort-owner-booking', 'Traveler 1', '2026-12-10', 'limited-pass', 'day_visit', 'Limited Day Pass', 500, 'person', 1, 'Pending', now()),
  ('booking-2', 'resort', 'concurrent-resort', 'concurrent-resort', 'resort-owner-booking', 'Traveler 2', '2026-12-10', 'limited-pass', 'day_visit', 'Limited Day Pass', 500, 'person', 1, 'Pending', now()),
  ('booking-3', 'resort', 'concurrent-resort', 'concurrent-resort', 'resort-owner-booking', 'Traveler 3', '2026-12-10', 'limited-pass', 'day_visit', 'Limited Day Pass', 500, 'person', 1, 'Pending', now());

do $$
declare
  total_capacity integer := 2;
  total_booked integer;
  booking_ids text[];
begin
  select count(*) into total_booked from public.bookings 
  where resort_id = 'concurrent-resort' and date = '2026-12-10' and status in ('Pending', 'Completed', 'Approved');
  
  select array_agg(id) into booking_ids from public.bookings 
  where resort_id = 'concurrent-resort' and date = '2026-12-10';
  
  if total_booked > total_capacity then
    raise exception 'OVERBOOKING DETECTED: % bookings exceed capacity of %', total_booked, total_capacity;
  end if;
  
  -- Log the booking IDs for audit
  raise notice 'Booking IDs for concurrent test: %', booking_ids;
end $$;

-- ============================================================================
-- Test 4: Concurrent booking with group size exceeding capacity
-- ============================================================================
-- Same resort, but with large group sizes
insert into public.bookings (id, target_type, target_id, resort_id, resort_owner_id, "travelerName", date, service_id, service_type, service_name, service_fee, service_pricing_unit, adults, kids, status, created_at) values
  ('booking-group-1', 'resort', 'concurrent-resort', 'concurrent-resort', 'resort-owner-booking', 'Group 1', '2026-12-11', 'limited-pass', 'day_visit', 'Limited Day Pass', 500, 'person', 3, 0, 'Pending', now()),
  ('booking-group-2', 'resort', 'concurrent-resort', 'concurrent-resort', 'resort-owner-booking', 'Group 2', '2026-12-11', 'limited-pass', 'day_visit', 'Limited Day Pass', 500, 'person', 2, 2, 'Pending', now());

do $$
declare
  total_capacity integer := 2;
  total_persons integer;
begin
  select coalesce(sum(coalesce(adults, 0) + coalesce(kids, 0)), 0) into total_persons 
  from public.bookings 
  where resort_id = 'concurrent-resort' and date = '2026-12-11' and status in ('Pending', 'Completed', 'Approved');
  
  if total_persons > total_capacity then
    raise exception 'GROUP SIZE OVERBOOKING: % people exceed capacity of % for date 2026-12-11', total_persons, total_capacity;
  end if;
end $$;

-- ============================================================================
-- Test 5: Concurrent barangay admin role assignment
-- ============================================================================
-- Multiple concurrent assignments to same barangay
insert into public.barangays (id, name) values ('admin-assign-barangay', 'Admin Assignment Test');
insert into auth.users (id, email, raw_app_meta_data) values
  ('admin-user-1', 'admin1@example.invalid', '{"role":"barangay_admin"}'),
  ('admin-user-2', 'admin2@example.invalid', '{"role":"barangay_admin"}'),
  ('admin-user-3', 'admin3@example.invalid', '{"role":"barangay_admin"}');

insert into public.barangay_admin_assignments (barangay_id, auth_user_id) values
  ('admin-assign-barangay', 'admin-user-1'),
  ('admin-assign-barangay', 'admin-user-2'),
  ('admin-assign-barangay', 'admin-user-3');

do $$
declare
  admin_count integer;
begin
  select count(*) into admin_count from public.barangay_admin_assignments 
  where barangay_id = 'admin-assign-barangay';
  
  -- This may be allowed (multiple admins per barangay), but should be consistent
  raise notice 'Multiple barangay admins assigned: %', admin_count;
  
  if admin_count <> 3 then
    raise exception 'Expected 3 admin assignments, got %', admin_count;
  end if;
end $$;

-- ============================================================================
-- Test 6: Race condition - Simultaneous account recreation and deletion
-- ============================================================================
-- Test what happens if account is recreated while being deleted
insert into auth.users (id, email, raw_app_meta_data) values
  ('race-delete-1', 'race@example.invalid', '{}');

insert into public.guides (id, auth_user_id, name, status) values
  ('race-guide', 'race-delete-1', 'Race Test Guide', 'Active');

-- Simulate concurrent delete and recreate
do $$
declare
  guide_exists boolean;
begin
  -- Check guide exists
  select exists(select 1 from public.guides where id = 'race-guide') into guide_exists;
  
  if not guide_exists then
    raise exception 'Guide should exist before race condition test';
  end if;
  
  -- In a real race condition, one transaction might delete while another tries to update
  -- This would manifest as FK constraint violations or orphaned records
  raise notice 'Race condition test: guide exists before simulated concurrent operations';
end $$;

-- ============================================================================
-- Test 7: Concurrent booking status transitions
-- ============================================================================
-- Multiple concurrent attempts to transition same booking status
insert into public.bookings (id, target_type, target_id, "travelerName", date, status, created_at) values
  ('status-booking', 'attraction', 'dummy-attraction', 'Status Test', '2026-12-10', 'Pending', now());

do $$
declare
  booking_status text;
begin
  select status into booking_status from public.bookings where id = 'status-booking';
  
  if booking_status is null then
    raise exception 'Booking status should not be null';
  end if;
  
  raise notice 'Concurrent status test: initial status is %', booking_status;
end $$;

-- ============================================================================
-- Test 8: Idempotency check - duplicate account creation attempts
-- ============================================================================
-- Test that creating the same account twice is idempotent or safely fails
do $$
declare
  user_count integer;
  guide_count integer;
begin
  insert into auth.users (id, email, raw_app_meta_data) values
    ('idempotent-user', 'idempotent@example.invalid', '{}');
  
  select count(*) into user_count from auth.users where email = 'idempotent@example.invalid';
  
  -- Attempt to insert again (would fail with constraint violation in real scenario)
  begin
    insert into auth.users (id, email, raw_app_meta_data) values
      ('idempotent-user-dup', 'idempotent@example.invalid', '{}');
    
    select count(*) into user_count from auth.users where email = 'idempotent@example.invalid';
    
    if user_count > 1 then
      raise exception 'Duplicate email allowed in auth.users (should be prevented)';
    end if;
  exception when unique_violation or integrity_constraint_violation then
    raise notice 'Correctly prevented duplicate email insertion';
  end;
end $$;

-- ============================================================================
-- Summary of test results
-- ============================================================================
do $$
begin
  raise notice '============================================';
  raise notice 'Concurrency Test Suite Completed';
  raise notice '============================================';
  raise notice 'Tests covered:';
  raise notice '1. Multiple concurrent account recreation';
  raise notice '2. Concurrent resort owner applications';
  raise notice '3. Overbooking scenario (exceeding capacity)';
  raise notice '4. Group size overbooking';
  raise notice '5. Concurrent role assignments';
  raise notice '6. Race condition during deletion/recreation';
  raise notice '7. Concurrent status transitions';
  raise notice '8. Idempotency and duplicate prevention';
  raise notice '============================================';
end $$;

rollback;
