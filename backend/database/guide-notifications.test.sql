-- Run against a disposable database after guide-notifications.sql.
begin;

insert into public.barangays (id, name) values ('notice-area', 'Notice area');
insert into public.attractions (id, name, barangay_id) values ('notice-attraction', 'Notice attraction', 'notice-area');
insert into public.guides (id, name, contact, status, barangay_id) values
  ('notice-guide-a', 'Guide A', '09170000001', 'Approved', 'notice-area'),
  ('notice-guide-b', 'Guide B', '09170000002', 'Approved', 'notice-area');
insert into public.bookings (id, target_type, target_id, "attractionId", barangay_id, status, tourist_email)
values ('notice-booking', 'attraction', 'notice-attraction', 'notice-attraction', 'notice-area', 'Approved', 'tourist@example.invalid');

do $$
begin
  if exists (select 1 from public.guide_assignment_notifications where booking_id = 'notice-booking') then
    raise exception 'An unassigned booking queued a notification';
  end if;
  if has_table_privilege('anon', 'public.guide_assignment_notifications', 'SELECT')
     or has_table_privilege('authenticated', 'public.guide_assignment_notifications', 'SELECT') then
    raise exception 'Notification queue must not be readable by clients';
  end if;
  if has_function_privilege('anon', 'public.claim_guide_assignment_notifications()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.claim_guide_assignment_notifications()', 'EXECUTE') then
    raise exception 'Clients must not be able to claim email recipients';
  end if;
end $$;

update public.bookings set guide_id = 'notice-guide-a', "assignedGuide" = 'Guide A', status = 'Assigned'
where id = 'notice-booking';
update public.bookings set status = 'Assigned' where id = 'notice-booking';

do $$
declare job record;
begin
  if (select count(*) from public.guide_assignment_notifications where booking_id = 'notice-booking') <> 1 then
    raise exception 'An assignment must queue exactly one email';
  end if;
  select * into job from public.claim_guide_assignment_notifications() where tourist_email = 'tourist@example.invalid';
  if job.notification_id is null or job.guide_name <> 'Guide A' or job.guide_contact <> '09170000001' or job.claim_token is null then
    raise exception 'Claim did not return the assigned guide and verified recipient';
  end if;
  if not public.finish_guide_assignment_notification(job.notification_id, job.claim_token, false) then
    raise exception 'Failed email was not scheduled for retry';
  end if;
  if exists (select 1 from public.claim_guide_assignment_notifications() where notification_id = job.notification_id) then
    raise exception 'Failed email was immediately retried';
  end if;
end $$;

update public.bookings set guide_id = 'notice-guide-b', "assignedGuide" = 'Guide B'
where id = 'notice-booking';

do $$
declare job record;
begin
  if not exists (select 1 from public.guide_assignment_notifications where booking_id = 'notice-booking'
      and guide_id = 'notice-guide-a' and status = 'cancelled') then
    raise exception 'An outdated guide notification was not cancelled';
  end if;
  select * into job from public.claim_guide_assignment_notifications() where tourist_email = 'tourist@example.invalid';
  if job.notification_id is null or job.guide_name <> 'Guide B' or job.guide_contact <> '09170000002' then
    raise exception 'Reassignment did not queue the new guide';
  end if;
  if public.finish_guide_assignment_notification(job.notification_id, gen_random_uuid(), true) then
    raise exception 'A stale worker completed another worker''s claim';
  end if;
  if not public.finish_guide_assignment_notification(job.notification_id, job.claim_token, true) then
    raise exception 'Successful email was not recorded';
  end if;
end $$;

update public.bookings set guide_id = null, "assignedGuide" = '', status = 'Approved'
where id = 'notice-booking';
update public.bookings set guide_id = 'notice-guide-a', "assignedGuide" = 'Guide A', status = 'Assigned'
where id = 'notice-booking';

do $$
declare job record;
begin
  select * into job from public.claim_guide_assignment_notifications() where tourist_email = 'tourist@example.invalid';
  if job.notification_id is null then raise exception 'Expected a queued assignment'; end if;
  begin
    update public.bookings set guide_id = 'notice-guide-b', "assignedGuide" = 'Guide B'
    where id = 'notice-booking';
    raise exception 'Reassignment was allowed while the previous email was being sent';
  exception when lock_not_available then null;
  end;
  if not public.finish_guide_assignment_notification(job.notification_id, job.claim_token, true) then
    raise exception 'The current email claim could not be completed';
  end if;
  update public.bookings set guide_id = 'notice-guide-b', "assignedGuide" = 'Guide B'
  where id = 'notice-booking';
end $$;

rollback;
