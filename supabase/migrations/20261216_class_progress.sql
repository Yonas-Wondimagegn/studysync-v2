-- Opt-in aggregate class progress. Individual identities and rows are never returned.
alter table public.group_members
  add column if not exists share_progress boolean not null default false;

create or replace function public.set_class_progress_sharing(p_group_id uuid, p_share boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'You are not a member of this semester';
  end if;

  update public.group_members
  set share_progress = p_share
  where group_id = p_group_id and user_id = (select auth.uid());
end;
$$;

create or replace function public.get_anonymous_class_progress(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_participants integer;
  v_required constant integer := 3;
  v_chapters jsonb;
begin
  if not exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'You are not a member of this semester';
  end if;

  select count(*)::integer into v_participants
  from public.group_members m
  where m.group_id = p_group_id and m.share_progress;

  if v_participants < v_required then
    return jsonb_build_object('available', false, 'participants', 0, 'required', v_required, 'chapters', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'chapter_id', ch.id,
    'done_count', coalesce(done_counts.done_count, 0),
    'participants', v_participants
  ) order by c.position, ch.position), '[]'::jsonb)
  into v_chapters
  from public.catalog_courses c
  join public.catalog_chapters ch on ch.course_id = c.id
  left join lateral (
    select count(*)::integer as done_count
    from public.chapter_progress p
    join public.group_members m on m.user_id = p.user_id and m.group_id = c.group_id and m.share_progress
    where p.chapter_id = ch.id and p.done
  ) done_counts on true
  where c.group_id = p_group_id and c.archived_at is null and ch.archived_at is null;

  return jsonb_build_object('available', true, 'participants', v_participants, 'required', v_required, 'chapters', v_chapters);
end;
$$;

revoke all on function public.set_class_progress_sharing(uuid, boolean) from public, anon;
revoke all on function public.get_anonymous_class_progress(uuid) from public, anon;
grant execute on function public.set_class_progress_sharing(uuid, boolean) to authenticated;
grant execute on function public.get_anonymous_class_progress(uuid) to authenticated;
