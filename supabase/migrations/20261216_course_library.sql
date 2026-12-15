-- Shared course outlines. Personal courses, chapters, and progress stay in
-- the existing per-user tables; importing a template creates a private copy.
begin;

create table public.course_templates (
  id               uuid primary key default gen_random_uuid(),
  author_id        uuid not null default auth.uid()
                   references auth.users(id) on delete cascade,
  source_course_id uuid unique
                   references public.courses(id) on delete cascade,
  name             text not null,
  credit_hours     int not null check (credit_hours between 1 and 10),
  description      text not null default '',
  published        boolean not null default false,
  created_at       timestamptz not null default now()
);

create table public.template_chapters (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid not null
              references public.course_templates(id) on delete cascade,
  title       text not null,
  position    int not null default 0
);

alter table public.courses
  add column source_template_id uuid
  references public.course_templates(id) on delete set null;

create unique index courses_one_import_per_template
  on public.courses (user_id, source_template_id)
  where source_template_id is not null;

create index template_chapters_template_position
  on public.template_chapters (template_id, position);

alter table public.course_templates enable row level security;
alter table public.template_chapters enable row level security;

create policy "read published templates or own templates"
  on public.course_templates for select to authenticated
  using (published or author_id = auth.uid());

create policy "authors create templates"
  on public.course_templates for insert to authenticated
  with check (author_id = auth.uid());

create policy "authors update templates"
  on public.course_templates for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

create policy "authors delete templates"
  on public.course_templates for delete to authenticated
  using (author_id = auth.uid());

create policy "read chapters from available templates"
  on public.template_chapters for select to authenticated
  using (
    exists (
      select 1 from public.course_templates as template
      where template.id = template_id
        and (template.published or template.author_id = auth.uid())
    )
  );

create policy "authors add template chapters"
  on public.template_chapters for insert to authenticated
  with check (
    exists (
      select 1 from public.course_templates as template
      where template.id = template_id and template.author_id = auth.uid()
    )
  );

create policy "authors update template chapters"
  on public.template_chapters for update to authenticated
  using (
    exists (
      select 1 from public.course_templates as template
      where template.id = template_id and template.author_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.course_templates as template
      where template.id = template_id and template.author_id = auth.uid()
    )
  );

create policy "authors delete template chapters"
  on public.template_chapters for delete to authenticated
  using (
    exists (
      select 1 from public.course_templates as template
      where template.id = template_id and template.author_id = auth.uid()
    )
  );

revoke all on public.course_templates, public.template_chapters from anon, public;
grant select, insert, update, delete
  on public.course_templates, public.template_chapters to authenticated;
grant update (source_template_id) on public.courses to authenticated;

create or replace function public.publish_course_to_library(p_course_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  source_course public.courses%rowtype;
  v_template_id uuid;
begin
  select * into source_course
  from public.courses
  where id = p_course_id;

  if not found then
    raise exception 'Course not found or not owned by this account.';
  end if;

  select id into v_template_id
  from public.course_templates
  where source_course_id = source_course.id;

  if found then
    update public.course_templates
      set name = source_course.name,
          credit_hours = source_course.credit_hours,
          published = true
      where id = v_template_id;
    delete from public.template_chapters as old_chapter
      where old_chapter.template_id = v_template_id;
  else
    insert into public.course_templates
      (author_id, source_course_id, name, credit_hours, published)
    values
      (auth.uid(), source_course.id, source_course.name, source_course.credit_hours, true)
    returning id into v_template_id;
  end if;

  insert into public.template_chapters (template_id, title, position)
  select v_template_id, chapter.title, chapter.position
  from public.chapters as chapter
  where chapter.course_id = source_course.id
  order by chapter.position;

  return v_template_id;
end;
$$;

create or replace function public.import_course_template(p_template_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  source_template public.course_templates%rowtype;
  new_course_id uuid;
begin
  select * into source_template
  from public.course_templates
  where id = p_template_id and published;

  if not found then
    raise exception 'This course outline is not available to import.';
  end if;

  select id into new_course_id
  from public.courses
  where user_id = auth.uid() and source_template_id = p_template_id;

  if found then
    return new_course_id;
  end if;

  insert into public.courses (name, credit_hours, source_template_id)
  values (source_template.name, source_template.credit_hours, source_template.id)
  returning id into new_course_id;

  insert into public.chapters (course_id, title, position)
  select new_course_id, chapter.title, chapter.position
  from public.template_chapters as chapter
  where chapter.template_id = source_template.id
  order by chapter.position;

  return new_course_id;
end;
$$;

revoke all on function public.publish_course_to_library(uuid) from public, anon;
revoke all on function public.import_course_template(uuid) from public, anon;
grant execute on function public.publish_course_to_library(uuid) to authenticated;
grant execute on function public.import_course_template(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
