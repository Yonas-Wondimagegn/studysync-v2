-- StudySync: private course and chapter progress per account.
create table public.courses (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name         text not null,
  credit_hours int not null check (credit_hours between 1 and 10),
  created_at   timestamptz not null default now(),
  unique (id, user_id)
);

create table public.chapters (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid(),
  course_id uuid not null,
  title     text not null,
  position  int not null default 0,
  done      boolean not null default false,
  foreign key (course_id, user_id)
    references public.courses (id, user_id) on delete cascade
);

alter table public.courses enable row level security;
alter table public.chapters enable row level security;

create policy "own courses" on public.courses
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own chapters" on public.chapters
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete
  on public.courses, public.chapters to authenticated;
