-- Read-only report: run in the Supabase SQL Editor as a trusted project admin.
-- It lists email-bearing Auth accounts, not booking activity or permissions.
with account_details as (
  select u.email, u.email_confirmed_at, u.created_at,
    g.status as guide_status, a.status as resort_application_status,
    array_remove(array[
      case when u.raw_app_meta_data ->> 'role' in ('admin', 'municipal_super_admin')
        then 'Municipal Super Admin' end,
      case when exists (select 1 from public.barangay_admin_assignments b where b.auth_user_id = u.id)
        then 'Barangay Admin'
        when u.raw_app_meta_data ->> 'role' = 'barangay_admin'
        then 'Barangay Admin (unassigned)' end,
      case when g.auth_user_id is not null then 'Guide' end,
      case when m.auth_user_id is not null then 'Resort owner'
        when a.auth_user_id is not null then 'Resort owner application' end
    ], null) as types
  from auth.users u
  left join public.guides g on g.auth_user_id = u.id
  left join public.resort_managers m on m.auth_user_id = u.id
  left join public.resort_manager_applications a on a.auth_user_id = u.id
  where u.email is not null and btrim(u.email) <> ''
), accounts as (
  select email, email_confirmed_at, created_at, guide_status, resort_application_status,
    case when cardinality(types) = 0 then array['No linked role'] else types end as account_types
  from account_details
), report as (
  select 'Account'::text as report_kind, email, account_types, guide_status, resort_application_status,
    email_confirmed_at, created_at, null::bigint as account_count
  from accounts
  union all
  select 'Total accounts', null, null::text[], null, null, null, null, count(*) from accounts
  union all
  select type, null, null::text[], null, null, null, null, count(*)
  from accounts cross join lateral unnest(account_types) as type
  group by type
)
select * from report
order by case when report_kind = 'Account' then 0 when report_kind = 'Total accounts' then 1 else 2 end,
  email, report_kind;
