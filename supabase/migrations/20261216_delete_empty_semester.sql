-- Allow a semester owner to remove an accidental, unused semester.
-- A semester with classmates, progress, or notes cannot be permanently deleted.
create or replace function public.delete_empty_study_group(p_group_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.study_groups g
    where g.id = p_group_id
      and g.owner_id = (select auth.uid())
      and public.is_group_admin(g.id)
  ) then
    raise exception 'Only the semester owner can delete it';
  end if;

  if exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id <> (select auth.uid())
  ) then
    raise exception 'Classmates have joined this semester. Keep it so their access is not removed';
  end if;

  if exists (
    select 1 from public.catalog_chapters ch
    join public.catalog_courses c on c.id = ch.course_id
    join public.chapter_progress p on p.chapter_id = ch.id
    where c.group_id = p_group_id
  ) or exists (
    select 1 from public.catalog_chapters ch
    join public.catalog_courses c on c.id = ch.course_id
    join public.chapter_notes n on n.chapter_id = ch.id
    where c.group_id = p_group_id
  ) then
    raise exception 'This semester has student progress or notes. Keep it to preserve that work';
  end if;

  delete from public.study_groups where id = p_group_id;
end $$;

revoke all on function public.delete_empty_study_group(uuid) from public, anon;
grant execute on function public.delete_empty_study_group(uuid) to authenticated;
