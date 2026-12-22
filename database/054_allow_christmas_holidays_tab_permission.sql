-- Add Christmas Holidays to the existing tab permission key whitelist.
-- Existing Tony-only grant RLS and upper-management UI checks remain intact.
alter table public.portal_tab_permissions
  drop constraint portal_tab_permissions_tab_key_check,
  add constraint portal_tab_permissions_tab_key_check
  check (tab_key = any (array['register','sickness','bradford','sales','targets','requests','calendar','timesheets','employees','contacts','clocklog','bonus','mot','stock','analysis','salesvs','passwords','managers','sites','bankholidays','audit','settings','pins','weeklychecks','jobs','christmasholidays']::text[]));
