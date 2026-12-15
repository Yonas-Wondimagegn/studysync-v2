-- Admin controls, custom semester codes, and private daily study streaks.

create table if not exists public.study_days (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  study_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, study_date)
);

alter table public.study_days enable row level security;
drop policy if exists "users manage own study days" on public.study_days;
create policy "users manage own study days" on public.study_days
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.study_days to authenticated;

-- Keep the group join code readable and editable only by its admins.
create or replace function public.set_study_group_invite_code(p_group_id uuid, p_code text)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_code text := upper(trim(coalesce(p_code,'')));
begin
  if not public.is_group_admin(p_group_id) then raise exception 'Only semester admins can change the invite code'; end if;
  if v_code !~ '^[A-Z0-9]{6,24}$' then raise exception 'Use 6 to 24 letters or numbers for the invite code'; end if;
  if exists (select 1 from public.group_invites i where upper(i.code)=v_code and i.group_id<>p_group_id) then
    raise exception 'That invite code is already in use';
  end if;
  update public.group_invites set code=v_code, revoked_at=null
    where group_id=p_group_id and revoked_at is null;
  if not found then
    insert into public.group_invites(group_id,code,created_by)
      values (p_group_id,v_code,(select auth.uid()));
  end if;
  return v_code;
end $$;

revoke all on function public.set_study_group_invite_code(uuid,text) from public, anon;
grant execute on function public.set_study_group_invite_code(uuid,text) to authenticated;

-- Permanent deletion is allowed only when no student has progress or notes.
create or replace function public.delete_empty_catalog_course(p_course_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_group_id uuid;
begin
  select group_id into v_group_id from public.catalog_courses where id=p_course_id;
  if v_group_id is null then raise exception 'Course not found'; end if;
  if not public.is_group_admin(v_group_id) then raise exception 'Only semester admins can delete a course'; end if;
  if exists (select 1 from public.catalog_chapters ch join public.chapter_progress p on p.chapter_id=ch.id where ch.course_id=p_course_id)
    or exists (select 1 from public.catalog_chapters ch join public.chapter_notes n on n.chapter_id=ch.id where ch.course_id=p_course_id) then
    raise exception 'This course has student activity. Archive it instead to preserve progress and notes';
  end if;
  delete from public.catalog_courses where id=p_course_id;
end $$;

revoke all on function public.delete_empty_catalog_course(uuid) from public, anon;
grant execute on function public.delete_empty_catalog_course(uuid) to authenticated;
