-- Voters may only read the category that is currently open, its nominations and its
-- nominees. Admins read everything. Rounds stay public (they carry only ids and status).

drop policy categories_read on public.categories;
drop policy nominations_read on public.nominations;
drop policy people_read on public.people;

create policy categories_read on public.categories for select using (
  public.is_admin()
  or exists (select 1 from public.rounds r where r.category_id = categories.id and r.status = 'open')
);

create policy nominations_read on public.nominations for select using (
  public.is_admin()
  or exists (select 1 from public.rounds r where r.category_id = nominations.category_id and r.status = 'open')
);

create policy people_read on public.people for select using (
  public.is_admin()
  or exists (
    select 1 from public.nominations n
    join public.rounds r on r.category_id = n.category_id and r.status = 'open'
    where n.person_id = people.id
  )
);
