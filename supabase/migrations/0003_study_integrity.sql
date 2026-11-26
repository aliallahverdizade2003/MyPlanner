alter table public.planner_records add constraint planner_study_test_counts
check (
  case when kind = 'test' then
    data ?& array['total', 'correct', 'incorrect', 'unanswered']
    and jsonb_typeof(data->'total') = 'number'
    and jsonb_typeof(data->'correct') = 'number'
    and jsonb_typeof(data->'incorrect') = 'number'
    and jsonb_typeof(data->'unanswered') = 'number'
    and (data->>'total') ~ '^[0-9]+$'
    and (data->>'correct') ~ '^[0-9]+$'
    and (data->>'incorrect') ~ '^[0-9]+$'
    and (data->>'unanswered') ~ '^[0-9]+$'
    and (data->>'total')::numeric between 1 and 1000000
    and (data->>'correct')::numeric + (data->>'incorrect')::numeric + (data->>'unanswered')::numeric = (data->>'total')::numeric
  else true end
);

-- The deferred trigger sees the final state of a batched import or edit.
create function public.check_planner_study_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item public.planner_records%rowtype;
  link record;
begin
  select * into item
  from public.planner_records
  where id = new.id and user_id = new.user_id;

  if not found then return null; end if;

  if item.deleted_at is not null then
    if exists (
      select 1 from public.planner_records child
      where child.user_id = item.user_id and child.deleted_at is null and (
        (item.kind = 'subject' and child.kind in ('resource', 'topic', 'test', 'exam') and child.data->>'subject_id' = item.id::text)
        or (item.kind = 'resource' and child.kind = 'chapter' and child.data->>'resource_id' = item.id::text)
        or (item.kind = 'chapter' and child.kind = 'topic' and child.data->>'chapter_id' = item.id::text)
        or (item.kind = 'topic' and child.kind in ('test', 'study_review') and child.data->>'topic_id' = item.id::text)
      )
    ) then
      raise exception using errcode = '23503', message = 'Study record still has active dependencies';
    end if;
    return null;
  end if;

  for link in
    select target_kind, field, required
    from (values
      ('resource', 'subject', 'subject_id', true),
      ('chapter', 'resource', 'resource_id', true),
      ('topic', 'chapter', 'chapter_id', true),
      ('topic', 'subject', 'subject_id', true),
      ('test', 'subject', 'subject_id', true),
      ('test', 'topic', 'topic_id', false),
      ('study_review', 'topic', 'topic_id', true),
      ('exam', 'subject', 'subject_id', false)
    ) as links(source_kind, target_kind, field, required)
    where source_kind = item.kind
  loop
    if nullif(item.data->>link.field, '') is null and not link.required then continue; end if;
    if not exists (
      select 1 from public.planner_records parent
      where parent.id = nullif(item.data->>link.field, '')::uuid and parent.kind = link.target_kind
        and parent.user_id = item.user_id and parent.deleted_at is null
    ) then
      raise exception using errcode = '23503', message = 'Referenced study record is unavailable';
    end if;
  end loop;

  if item.kind in ('topic', 'chapter', 'resource') and exists (
    select 1
    from public.planner_records topic
    join public.planner_records chapter on chapter.id = (topic.data->>'chapter_id')::uuid
      and chapter.user_id = item.user_id and chapter.kind = 'chapter' and chapter.deleted_at is null
    join public.planner_records resource on resource.id = (chapter.data->>'resource_id')::uuid
      and resource.user_id = item.user_id and resource.kind = 'resource' and resource.deleted_at is null
    where topic.user_id = item.user_id and topic.kind = 'topic' and topic.deleted_at is null
      and item.id in (topic.id, chapter.id, resource.id)
      and (topic.data->>'subject_id') is distinct from (resource.data->>'subject_id')
  ) then
    raise exception using errcode = '23514', message = 'Topic subject must match the resource subject';
  end if;

  if item.kind in ('test', 'topic') and exists (
    select 1
    from public.planner_records test
    join public.planner_records topic on topic.id = nullif(test.data->>'topic_id', '')::uuid
      and topic.user_id = item.user_id and topic.kind = 'topic' and topic.deleted_at is null
    where test.user_id = item.user_id and test.kind = 'test' and test.deleted_at is null
      and item.id in (test.id, topic.id)
      and (test.data->>'subject_id') is distinct from (topic.data->>'subject_id')
  ) then
    raise exception using errcode = '23514', message = 'Test subject must match the topic subject';
  end if;

  return null;
end;
$$;

revoke all on function public.check_planner_study_links() from public, anon, authenticated;

create constraint trigger planner_study_links
after insert or update on public.planner_records
deferrable initially deferred
for each row
when (new.kind in ('subject', 'resource', 'chapter', 'topic', 'test', 'study_review', 'exam'))
execute function public.check_planner_study_links();
