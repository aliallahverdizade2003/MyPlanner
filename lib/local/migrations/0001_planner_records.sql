-- User data starts empty. The kinds share versioning, queue receipts and ownership rules.
create table public.planner_records (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in (
    'project', 'task', 'event', 'class', 'goal', 'habit', 'habit_log', 'review', 'template',
    'subject', 'resource', 'chapter', 'topic', 'test', 'study_review', 'exam', 'settings', 'study_settings'
  )),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 32768),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  check (kind <> 'settings' or id = user_id),
  check (
    kind not in ('project', 'task', 'event', 'class', 'goal', 'habit', 'template', 'subject', 'resource', 'chapter', 'topic', 'exam')
    or (data ? 'title' and jsonb_typeof(data->'title') = 'string' and char_length(btrim(data->>'title')) between 1 and 240)
  ),
  check (kind <> 'habit_log' or data ?& array['habit_id', 'date', 'status', 'count']),
  check (kind <> 'review' or data ?& array['period_type', 'start_date']),
  check (kind <> 'study_settings' or (data ? 'enabled' and jsonb_typeof(data->'enabled') = 'boolean'))
);

create index planner_records_account on public.planner_records (user_id, id);
create index planner_records_account_kind on public.planner_records (user_id, kind) where deleted_at is null;
create unique index planner_habit_log_day on public.planner_records (user_id, (data->>'habit_id'), (data->>'date'))
  where kind = 'habit_log' and deleted_at is null;
create unique index planner_review_period_start on public.planner_records (user_id, (data->>'period_type'), (data->>'start_date'))
  where kind = 'review' and deleted_at is null;
create unique index planner_study_settings_account on public.planner_records (user_id)
  where kind = 'study_settings' and deleted_at is null;

create table public.planner_mutation_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  request_hash bytea not null,
  outcome text not null check (outcome in ('applied', 'conflict')),
  created_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);

alter table public.planner_records enable row level security;
alter table public.planner_mutation_receipts enable row level security;

create policy planner_records_owner_read on public.planner_records for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.planner_records, public.planner_mutation_receipts from public, anon, authenticated;
grant select on public.planner_records to authenticated;

-- All client writes are serialized per account and checked by one atomic optimistic-lock RPC.
create function public.apply_planner_operation(p_account uuid, p_operation_id uuid, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_change jsonb;
  v_id uuid;
  v_action text;
  v_kind text;
  v_data jsonb;
  v_expected integer;
  v_parent uuid;
  v_row public.planner_records%rowtype;
  v_previous public.planner_mutation_receipts%rowtype;
  v_link record;
  v_hash bytea;
  v_outcome text := 'applied';
  v_records jsonb;
begin
  if v_user is null or p_account is distinct from v_user then
    raise exception using errcode = '42501', message = 'Account does not match the authenticated user';
  end if;

  if p_operation_id is null or p_changes is null or jsonb_typeof(p_changes) <> 'array'
     or jsonb_array_length(p_changes) not between 1 and 500
     or octet_length(p_changes::text) > 2000000 then
    raise exception using errcode = '22023', message = 'Invalid operation';
  end if;

  if (select count(distinct item->>'id') from jsonb_array_elements(p_changes) item) <> jsonb_array_length(p_changes) then
    raise exception using errcode = '22023', message = 'The operation must contain distinct record identifiers';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 116321));
  v_hash := sha256(convert_to(p_changes::text, 'UTF8'));

  select * into v_previous from public.planner_mutation_receipts
  where user_id = v_user and operation_id = p_operation_id;

  if found then
    if v_previous.request_hash <> v_hash then
      raise exception using errcode = '22023', message = 'Operation identifier already used with different data';
    end if;

    v_outcome := v_previous.outcome;
  else
    for v_change in select value from jsonb_array_elements(p_changes) loop
      v_id := (v_change->>'id')::uuid;
      v_action := v_change->>'action';
      v_expected := (v_change->>'expectedVersion')::integer;

      if v_id is null or v_action is null or v_action not in ('save', 'delete')
         or v_expected is null or v_expected not between 0 and 2147483646 then
        raise exception using errcode = '22023', message = 'Invalid record mutation';
      end if;

      select * into v_row from public.planner_records where id = v_id and user_id = v_user;
      if coalesce(v_row.version, 0) <> v_expected
         or (v_action = 'save' and v_change->'createOnly' = 'true'::jsonb and v_row.id is not null and v_row.deleted_at is null)
         or (v_action = 'delete' and (v_row.id is null or v_row.deleted_at is not null))
         or (v_change ? 'dependsOn' and not exists (
           select 1 from public.planner_mutation_receipts
           where user_id = v_user and operation_id = (v_change->>'dependsOn')::uuid and outcome = 'applied'
         )) then
        v_outcome := 'conflict';
        exit;
      end if;

      if v_action = 'save' and (v_change->>'kind' is null
         or (v_row.kind is not null and v_row.kind <> v_change->>'kind')
         or jsonb_typeof(v_change->'data') is distinct from 'object') then
        raise exception using errcode = '22023', message = 'Invalid record kind or data';
      end if;
    end loop;

    if v_outcome = 'applied' then
      -- Write all rows before checking links so a graph can be imported as one transaction.
      for v_change in select value from jsonb_array_elements(p_changes) loop
        v_id := (v_change->>'id')::uuid;

        if v_change->>'action' = 'delete' then
          update public.planner_records
            set version = version + 1, updated_at = clock_timestamp(), deleted_at = clock_timestamp()
            where id = v_id and user_id = v_user;
        elsif (v_change->>'expectedVersion')::integer = 0 then
          insert into public.planner_records (id, user_id, kind, data)
          values (v_id, v_user, v_change->>'kind', v_change->'data');
        else
          update public.planner_records
            set data = v_change->'data', version = version + 1, updated_at = clock_timestamp(), deleted_at = null
            where id = v_id and user_id = v_user;
        end if;
      end loop;

      for v_change in select value from jsonb_array_elements(p_changes) where value->>'action' = 'save' loop
        v_id := (v_change->>'id')::uuid;
        v_kind := v_change->>'kind';
        v_data := v_change->'data';

        -- Historical links to tombstones are retained. A live record may only reference records
        -- owned by the same user and of the expected kind.
        for v_link in
          select name, target from (values
            ('project_id', 'project'), ('parent_task_id', 'task'), ('task_id', 'task'),
            ('habit_id', 'habit'), ('subject_id', 'subject'), ('resource_id', 'resource'),
            ('chapter_id', 'chapter'), ('topic_id', 'topic')
          ) as mapping(name, target)
          where nullif(v_data->>name, '') is not null
        loop
          if not exists (
            select 1 from public.planner_records
            where id = (v_data->>v_link.name)::uuid and user_id = v_user and kind = v_link.target
          ) then
            raise exception using errcode = '23503', message = 'Referenced record is unavailable';
          end if;
        end loop;

        if v_kind = 'task' and nullif(v_data->>'parent_task_id', '') is not null then
          v_parent := (v_data->>'parent_task_id')::uuid;
          if exists (
            with recursive ancestors(id, parent_id) as (
              select id, nullif(data->>'parent_task_id', '')::uuid from public.planner_records
                where id = v_parent and user_id = v_user
              union
              select parent.id, nullif(parent.data->>'parent_task_id', '')::uuid from ancestors
                join public.planner_records parent on parent.id = ancestors.parent_id and parent.user_id = v_user
            )
            select 1 from ancestors where id = v_id
          ) then
            raise exception using errcode = '23514', message = 'Task hierarchy cannot contain cycles';
          end if;
        end if;
      end loop;
    end if;

    insert into public.planner_mutation_receipts (user_id, operation_id, request_hash, outcome)
    values (v_user, p_operation_id, v_hash, v_outcome);
  end if;

  select coalesce(jsonb_agg(to_jsonb(r) - 'user_id' order by r.id), '[]'::jsonb)
    into v_records from public.planner_records r
    where r.user_id = v_user and r.id in (select (item->>'id')::uuid from jsonb_array_elements(p_changes) item);

  return jsonb_build_object('outcome', v_outcome, 'records', v_records);
end;
$$;

revoke all on function public.apply_planner_operation(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_planner_operation(uuid, uuid, jsonb) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'planner_records'
     ) then
    alter publication supabase_realtime add table public.planner_records;
  end if;
end;
$$;
