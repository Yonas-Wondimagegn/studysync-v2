-- Private exam dates for each student's courses.
create table if not exists public.course_exam_dates (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.catalog_courses(id) on delete cascade,
  exam_date date not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

alter table public.course_exam_dates enable row level security;
drop policy if exists "users manage own course exam dates" on public.course_exam_dates;
create policy "users manage own course exam dates" on public.course_exam_dates
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.catalog_courses c
      where c.id = course_id and public.is_group_member(c.group_id)
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.catalog_courses c
      where c.id = course_id and public.is_group_member(c.group_id)
    )
  );

grant select, insert, update, delete on public.course_exam_dates to authenticated;
