-- In a disposable migrated database, replace the marker with account-report.sql.
begin;

insert into auth.users (id, email, raw_app_meta_data) values
  ('cf000000-0000-4000-8000-000000000101', 'report-admin@example.invalid', '{"role":"municipal_super_admin"}'),
  ('cf000000-0000-4000-8000-000000000102', 'report-guide@example.invalid', '{}'),
  ('cf000000-0000-4000-8000-000000000103', 'report-owner@example.invalid', '{}'),
  ('cf000000-0000-4000-8000-000000000104', 'report-unlinked@example.invalid', '{}'),
  ('cf000000-0000-4000-8000-000000000105', null, '{}'),
  ('cf000000-0000-4000-8000-000000000106', 'report-unassigned@example.invalid', '{"role":"barangay_admin"}');
insert into public.barangays (id, name) values ('report-area-1', 'Report Area 1'), ('report-area-2', 'Report Area 2');
insert into public.barangay_admin_assignments (barangay_id, auth_user_id) values
  ('report-area-1', 'cf000000-0000-4000-8000-000000000101'),
  ('report-area-2', 'cf000000-0000-4000-8000-000000000101');
insert into public.guides (id, auth_user_id, name, status) values
  ('report-guide', 'cf000000-0000-4000-8000-000000000102', 'Report guide', 'Pending');
insert into public.resort_managers (auth_user_id, name) values
  ('cf000000-0000-4000-8000-000000000102', 'Report owner');
insert into public.resort_manager_applications (id, auth_user_id, email, name, terms_accepted_at, resort, status) values
  ('report-owner', 'cf000000-0000-4000-8000-000000000103', 'report-owner@example.invalid', 'Report owner', now(),
   '{"services":[]}', 'Rejected');

create temporary view account_report_test as
-- ACCOUNT_REPORT_QUERY

do $$
declare admin_row record; guide_row record; owner_row record; unlinked_row record; unassigned_row record;
begin
  select * into admin_row from account_report_test where email = 'report-admin@example.invalid';
  select * into guide_row from account_report_test where email = 'report-guide@example.invalid';
  select * into owner_row from account_report_test where email = 'report-owner@example.invalid';
  select * into unlinked_row from account_report_test where email = 'report-unlinked@example.invalid';
  select * into unassigned_row from account_report_test where email = 'report-unassigned@example.invalid';
  if admin_row.account_types is distinct from array['Municipal Super Admin', 'Barangay Admin'] then
    raise exception 'Multiple roles or duplicate barangay assignments reported incorrectly';
  end if;
  if guide_row.account_types is distinct from array['Guide', 'Resort owner']
     or guide_row.guide_status is distinct from 'Pending' then
    raise exception 'Guide application or status missing';
  end if;
  if owner_row.account_types is distinct from array['Resort owner application']
     or owner_row.resort_application_status is distinct from 'Rejected' then
    raise exception 'Resort owner application or status missing';
  end if;
  if unlinked_row.account_types is distinct from array['No linked role'] then
    raise exception 'Unlinked email incorrectly identified';
  end if;
  if unassigned_row.account_types is distinct from array['Barangay Admin (unassigned)'] then
    raise exception 'Unassigned barangay admin incorrectly identified';
  end if;
  if (select count(*) from account_report_test where email = 'report-admin@example.invalid') <> 1 then
    raise exception 'Duplicate account row';
  end if;
  if (select account_count from account_report_test where report_kind = 'Total accounts') is distinct from
     (select count(*) from auth.users where email is not null and btrim(email) <> '') then
    raise exception 'Email account total is incorrect';
  end if;
  if (select account_count from account_report_test where report_kind = 'Barangay Admin') is distinct from
     (select count(distinct a.auth_user_id) from public.barangay_admin_assignments a
       join auth.users u on u.id = a.auth_user_id where u.email is not null and btrim(u.email) <> '') then
    raise exception 'Barangay admin tally is incorrect';
  end if;
end $$;
rollback;
