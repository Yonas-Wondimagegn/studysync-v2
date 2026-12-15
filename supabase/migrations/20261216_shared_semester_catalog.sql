-- Shared semester catalog. Run after supabase/schema.sql.
-- Existing courses are seeded into one private group per current owner.

create table public.study_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id,user_id)
);

create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  code text not null unique,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.catalog_courses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  name text not null,
  credit_hours int not null check (credit_hours between 1 and 10),
  position int not null default 0,
  resource_url text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id,group_id)
);

create table public.catalog_chapters (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.catalog_courses(id) on delete cascade,
  title text not null,
  position int not null default 0,
  resource_url text,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.chapter_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.catalog_chapters(id) on delete cascade,
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id,chapter_id)
);

create table public.chapter_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.catalog_chapters(id) on delete cascade,
  body text not null default '',
  link_url text,
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(body) <= 20000),
  check (link_url is null or link_url ~* '^https?://')
);

create index catalog_courses_group_position on public.catalog_courses(group_id,position) where archived_at is null;
create index catalog_chapters_course_position on public.catalog_chapters(course_id,position) where archived_at is null;
create index chapter_notes_user_chapter on public.chapter_notes(user_id,chapter_id);

create or replace function public.is_group_member(p_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = (select auth.uid())) $$;

create or replace function public.is_group_admin(p_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = (select auth.uid()) and m.role = 'admin') $$;

revoke all on function public.is_group_member(uuid) from public, anon;
revoke all on function public.is_group_admin(uuid) from public, anon;
grant execute on function public.is_group_member(uuid), public.is_group_admin(uuid) to authenticated;

alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.catalog_courses enable row level security;
alter table public.catalog_chapters enable row level security;
alter table public.chapter_progress enable row level security;
alter table public.chapter_notes enable row level security;

create policy "members read their groups" on public.study_groups for select to authenticated using (public.is_group_member(id));
create policy "users read memberships" on public.group_members for select to authenticated using (user_id = (select auth.uid()) or public.is_group_admin(group_id));
create policy "members read invites" on public.group_invites for select to authenticated using (public.is_group_admin(group_id));
create policy "admins manage invites" on public.group_invites for all to authenticated using (public.is_group_admin(group_id)) with check (public.is_group_admin(group_id));
create policy "members read course catalog" on public.catalog_courses for select to authenticated using (public.is_group_member(group_id));
create policy "admins manage course catalog" on public.catalog_courses for all to authenticated using (public.is_group_admin(group_id)) with check (public.is_group_admin(group_id));
create policy "members read chapter catalog" on public.catalog_chapters for select to authenticated using (exists (select 1 from public.catalog_courses c where c.id = course_id and public.is_group_member(c.group_id)));
create policy "admins manage chapter catalog" on public.catalog_chapters for all to authenticated using (exists (select 1 from public.catalog_courses c where c.id = course_id and public.is_group_admin(c.group_id))) with check (exists (select 1 from public.catalog_courses c where c.id = course_id and public.is_group_admin(c.group_id)));
create policy "users manage own progress" on public.chapter_progress for all to authenticated using (user_id = (select auth.uid()) and exists (select 1 from public.catalog_chapters ch join public.catalog_courses c on c.id = ch.course_id where ch.id = chapter_id and public.is_group_member(c.group_id))) with check (user_id = (select auth.uid()) and exists (select 1 from public.catalog_chapters ch join public.catalog_courses c on c.id = ch.course_id where ch.id = chapter_id and public.is_group_member(c.group_id)));
create policy "users manage own notes" on public.chapter_notes for all to authenticated using (user_id = (select auth.uid()) and exists (select 1 from public.catalog_chapters ch join public.catalog_courses c on c.id = ch.course_id where ch.id = chapter_id and public.is_group_member(c.group_id))) with check (user_id = (select auth.uid()) and exists (select 1 from public.catalog_chapters ch join public.catalog_courses c on c.id = ch.course_id where ch.id = chapter_id and public.is_group_member(c.group_id)));

grant select on public.study_groups, public.group_members, public.group_invites to authenticated;
grant select, insert, update, delete on public.catalog_courses, public.catalog_chapters, public.chapter_progress, public.chapter_notes to authenticated;

create or replace function public.create_study_group(p_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_group uuid := gen_random_uuid();
begin
  if v_user is null then raise exception 'Sign in to create a semester'; end if;
  if length(trim(coalesce(p_name,''))) not between 1 and 100 then raise exception 'Semester name must be 1 to 100 characters'; end if;
  insert into public.study_groups(id,name,owner_id) values (v_group,trim(p_name),v_user);
  insert into public.group_members(group_id,user_id,role) values (v_group,v_user,'admin');
  insert into public.group_invites(group_id,code,created_by) values (v_group,upper(substr(encode(gen_random_bytes(8),'hex'),1,12)),v_user);
  return v_group;
end $$;

create or replace function public.join_study_group_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_group uuid;
begin
  if v_user is null then raise exception 'Sign in to join a semester'; end if;
  select i.group_id into v_group from public.group_invites i where upper(i.code) = upper(trim(coalesce(p_code,''))) and i.revoked_at is null;
  if v_group is null then raise exception 'Invite code is invalid or revoked'; end if;
  insert into public.group_members(group_id,user_id,role) values(v_group,v_user,'member') on conflict do nothing;
  return v_group;
end $$;

revoke all on function public.create_study_group(text) from public, anon;
revoke all on function public.join_study_group_by_code(text) from public, anon;
grant execute on function public.create_study_group(text), public.join_study_group_by_code(text) to authenticated;

-- Preserve legacy course/chapter IDs so each current user's progress carries over.
insert into public.study_groups(name,owner_id)
select 'My Semester', c.user_id from public.courses c group by c.user_id;
insert into public.group_members(group_id,user_id,role)
select g.id,g.owner_id,'admin' from public.study_groups g where g.name = 'My Semester';
insert into public.group_invites(group_id,code,created_by)
select g.id, upper(substr(encode(gen_random_bytes(8),'hex'),1,12)),g.owner_id from public.study_groups g where g.name = 'My Semester';
insert into public.catalog_courses(id,group_id,name,credit_hours,position)
select c.id,g.id,c.name,c.credit_hours,row_number() over (partition by c.user_id order by c.created_at,c.id)-1
from public.courses c join public.study_groups g on g.owner_id=c.user_id and g.name='My Semester';
insert into public.catalog_chapters(id,course_id,title,position)
select ch.id,ch.course_id,ch.title,ch.position from public.chapters ch;
insert into public.chapter_progress(user_id,chapter_id,done)
select ch.user_id,ch.id,ch.done from public.chapters ch where ch.done;

-- Storage bucket is intentionally created in the Dashboard as private before this policy section.
create policy "users read own note images" on storage.objects for select to authenticated
using (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.chapter_notes n where n.user_id=(select auth.uid()) and n.id::text=(storage.foldername(name))[2] and n.image_path=name));
create policy "users upload own note images" on storage.objects for insert to authenticated
with check (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.chapter_notes n where n.user_id=(select auth.uid()) and n.id::text=(storage.foldername(name))[2] and n.image_path=name));
create policy "users delete own note images" on storage.objects for delete to authenticated
using (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.chapter_notes n where n.user_id=(select auth.uid()) and n.id::text=(storage.foldername(name))[2] and n.image_path=name));
