drop policy if exists "owners read user restrictions" on public.user_restrictions;
create policy "users read own account restriction or owners" on public.user_restrictions
for select to authenticated
using (user_id = (select auth.uid()) or private.is_owner());
