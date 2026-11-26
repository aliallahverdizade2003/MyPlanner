create table public.planner_time_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null,
  task_id uuid,
  source text not null check (source in ('timer', 'manual', 'pomodoro')),
  status text not null check (status in ('running', 'paused', 'completed')),
  title text not null default '' check (char_length(title) <= 200),
  note text not null default '' check (char_length(note) <= 5000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  local_date date,
  manual_duration_seconds integer check (manual_duration_seconds between 1 and 86400),
  started_at timestamptz,
  finished_at timestamptz,
  pomodoro jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (project_id, user_id) references public.planner_records(id, user_id),
  foreign key (task_id, user_id) references public.planner_records(id, user_id),
  check ((source = 'pomodoro') = (pomodoro is not null)),
  check (
    (source = 'manual' and status = 'completed' and local_date is not null
      and ((manual_duration_seconds is not null and started_at is null and finished_at is null)
        or (manual_duration_seconds is null and started_at is not null and finished_at is not null)))
    or (source <> 'manual' and local_date is null and manual_duration_seconds is null and started_at is not null
      and ((status = 'completed') = (finished_at is not null)))
  ),
  check (finished_at is null or (started_at is not null and finished_at >= started_at)),
  check (deleted_at is null or status = 'completed')
);

create unique index planner_one_active_timer on public.planner_time_sessions (user_id)
  where status in ('running', 'paused');
create index planner_sessions_by_user on public.planner_time_sessions (user_id, created_at desc, id);
create index planner_sessions_by_project on public.planner_time_sessions (project_id, user_id);

create table public.planner_time_segments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  foreign key (session_id, user_id) references public.planner_time_sessions(id, user_id) on delete cascade,
  check (ended_at is null or ended_at >= started_at)
);

create index planner_segments_by_session on public.planner_time_segments (session_id, started_at);
create unique index planner_one_open_segment on public.planner_time_segments (session_id) where ended_at is null;

create table public.planner_timer_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  command jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);

alter table public.planner_time_sessions enable row level security;
alter table public.planner_time_segments enable row level security;
alter table public.planner_timer_operations enable row level security;

revoke all on public.planner_time_sessions, public.planner_time_segments, public.planner_timer_operations
  from public, anon, authenticated;
grant select on public.planner_time_sessions, public.planner_time_segments to authenticated;

-- Keep tombstone updates visible to the owner's Realtime subscription.
create policy planner_sessions_read on public.planner_time_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy planner_segments_read on public.planner_time_segments for select to authenticated
  using (user_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.planner_time_sessions;
  end if;
end;
$$;

create or replace function public.planner_timer_command(command jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_action text := command->>'action';
  v_operation uuid := (command->>'operationId')::uuid;
  v_session_id uuid := (command->>'sessionId')::uuid;
  v_project uuid := (command->>'projectId')::uuid;
  v_task uuid := (command->>'taskId')::uuid;
  v_title text := coalesce(command->>'title', '');
  v_note text := coalesce(command->>'note', '');
  v_tags text[];
  v_previous jsonb;
  v_session public.planner_time_sessions%rowtype;
  v_now timestamptz;
  v_started timestamptz;
  v_ended timestamptz;
  v_date date;
  v_duration integer;
  v_open_start timestamptz;
  v_cutoff timestamptz;
  v_focus_used double precision;
  v_pomodoro jsonb := command->'pomodoro';
  v_cycle integer;
  v_focus integer;
  v_short integer;
  v_long integer;
  v_cycles integer;
begin
  if v_user is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if v_operation is null or v_action is null
      or v_action not in ('start', 'pause', 'resume', 'stop', 'details', 'manual', 'edit', 'delete',
        'pomodoro-break', 'pomodoro-next') then
    raise exception using errcode = '22023', message = 'INVALID_COMMAND';
  end if;

  -- Serialize timer actions for this user. The partial unique index is a second
  -- guard, including for privileged sessions that bypass this function.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 19972026));
  v_now := clock_timestamp();
  select op.command into v_previous from public.planner_timer_operations op
    where op.user_id = v_user and op.operation_id = v_operation;
  if found then
    if v_previous is distinct from command then
      raise exception using errcode = '22023', message = 'OPERATION_MISMATCH';
    end if;
    return;
  end if;

  select coalesce(array_agg(tag), '{}'::text[]) into v_tags
    from jsonb_array_elements_text(coalesce(command->'tags', '[]'::jsonb)) as tags(tag);
  if char_length(v_title) > 200 or char_length(v_note) > 5000 or cardinality(v_tags) > 20
      or exists (select 1 from unnest(v_tags) as tags(tag) where tag is null or char_length(tag) not between 1 and 64) then
    raise exception using errcode = '22023', message = 'INVALID_DETAILS';
  end if;

  if v_action in ('start', 'manual', 'edit') then
    if not exists (
      select 1 from public.planner_records
      where user_id = v_user and id = v_project and kind = 'project' and deleted_at is null
        and (v_action <> 'start' or data->>'status' is distinct from 'archived')
    ) then
      raise exception using errcode = '22023', message = 'PROJECT_MISSING';
    end if;
    if v_task is not null and not exists (
      select 1 from public.planner_records
      where user_id = v_user and id = v_task and kind = 'task' and deleted_at is null
        and data->>'project_id' = v_project::text
    ) then
      raise exception using errcode = '22023', message = 'TASK_MISSING';
    end if;
  end if;

  if v_action in ('manual', 'edit') then
    v_date := (command->>'localDate')::date;
    v_started := (command->>'startedAt')::timestamptz;
    v_ended := (command->>'endedAt')::timestamptz;
    v_duration := (command->>'durationSeconds')::integer;
    if v_date is null or not isfinite(v_date) or v_date > (v_now at time zone 'Asia/Tehran')::date
        or (v_duration is not null and (v_duration not between 1 and 86400 or v_started is not null or v_ended is not null))
        or (v_duration is null and (v_started is null or v_ended is null or not isfinite(v_started)
          or not isfinite(v_ended) or v_ended <= v_started or v_ended > v_now or v_ended - v_started > interval '26 hours')) then
      raise exception using errcode = '22023', message = 'INVALID_TIME';
    end if;
    if v_started is not null and not coalesce((command->>'allowOverlap')::boolean, false)
        and exists (
          select 1 from public.planner_time_segments seg
          join public.planner_time_sessions s on s.id = seg.session_id and s.user_id = seg.user_id
          where seg.user_id = v_user and s.deleted_at is null and s.id is distinct from v_session_id
            and seg.started_at < v_ended and coalesce(seg.ended_at, v_now) > v_started
        ) then
      raise exception using errcode = '23P01', message = 'TIME_OVERLAP';
    end if;
    if v_action = 'manual' then
      insert into public.planner_time_sessions
        (id, user_id, project_id, task_id, source, status, title, note, tags, local_date,
         manual_duration_seconds, started_at, finished_at, created_at, updated_at)
      values
        (v_operation, v_user, v_project, v_task, 'manual', 'completed', v_title, v_note, v_tags, v_date,
         v_duration, v_started, v_ended, v_now, v_now);
      v_session_id := v_operation;
    else
      update public.planner_time_sessions set
        project_id = v_project, task_id = v_task, title = v_title, note = v_note, tags = v_tags,
        local_date = v_date, manual_duration_seconds = v_duration, started_at = v_started,
        finished_at = v_ended, updated_at = v_now
      where id = v_session_id and user_id = v_user and source = 'manual' and deleted_at is null;
      if not found then
        raise exception using errcode = 'P0002', message = 'SESSION_MISSING';
      end if;
      delete from public.planner_time_segments where session_id = v_session_id and user_id = v_user;
    end if;
    if v_started is not null then
      insert into public.planner_time_segments (session_id, user_id, started_at, ended_at)
      values (v_session_id, v_user, v_started, v_ended);
    end if;
  elsif v_action in ('details', 'delete') then
    update public.planner_time_sessions set
      title = case when v_action = 'details' and command ? 'title' then v_title else title end,
      note = case when v_action = 'details' and command ? 'note' then v_note else note end,
      tags = case when v_action = 'details' and command ? 'tags' then v_tags else tags end,
      deleted_at = case when v_action = 'delete' then v_now else deleted_at end,
      updated_at = v_now
    where id = v_session_id and user_id = v_user and deleted_at is null
      and (v_action <> 'delete' or status = 'completed');
    if not found then
      raise exception using errcode = 'P0002', message = 'SESSION_MISSING';
    end if;
  else
    select * into v_session from public.planner_time_sessions
      where user_id = v_user and status in ('running', 'paused');
    if v_action <> 'start' and (v_session.id is null or v_session.id is distinct from v_session_id) then
      raise exception using errcode = 'P0002', message = 'TIMER_CHANGED';
    end if;

    if v_session.status = 'running' then
      select started_at into v_open_start from public.planner_time_segments
        where session_id = v_session.id and user_id = v_user and ended_at is null;
    end if;
    v_cutoff := v_now;
    if v_open_start is not null and v_session.pomodoro is not null then
      select coalesce(sum(extract(epoch from (ended_at - greatest(started_at,
        (v_session.pomodoro->>'cycleStartedAt')::timestamptz)))), 0)
      into v_focus_used from public.planner_time_segments
      where session_id = v_session.id and user_id = v_user and ended_at is not null
        and ended_at > (v_session.pomodoro->>'cycleStartedAt')::timestamptz;
      v_cutoff := least(v_now, v_open_start + make_interval(secs => greatest(0,
        (v_session.pomodoro->>'focusSeconds')::integer - v_focus_used)));
    end if;

    if v_action in ('start', 'stop') then
      if v_session.id is not null then
        if v_open_start is not null then
          update public.planner_time_segments set ended_at = v_cutoff
            where session_id = v_session.id and user_id = v_user and ended_at is null;
        end if;
        update public.planner_time_sessions set status = 'completed', finished_at = v_cutoff, updated_at = v_now
          where id = v_session.id and user_id = v_user;
      end if;
      if v_action = 'start' then
        if v_pomodoro is not null then
          v_focus := (v_pomodoro->>'focusSeconds')::integer;
          v_short := (v_pomodoro->>'shortBreakSeconds')::integer;
          v_long := (v_pomodoro->>'longBreakSeconds')::integer;
          v_cycles := (v_pomodoro->>'cycles')::integer;
          if v_focus is null or v_short is null or v_long is null or v_cycles is null
              or v_focus not between 60 and 10800 or v_short not between 60 and 3600
              or v_long not between 60 and 10800 or v_cycles not between 1 and 24 then
            raise exception using errcode = '22023', message = 'INVALID_POMODORO';
          end if;
          v_pomodoro := jsonb_build_object('focusSeconds', v_focus, 'shortBreakSeconds', v_short,
            'longBreakSeconds', v_long, 'cycles', v_cycles, 'cycle', 1, 'cycleStartedAt', v_now);
        end if;
        insert into public.planner_time_sessions
          (id, user_id, project_id, task_id, source, status, title, note, tags, started_at, pomodoro, created_at, updated_at)
        values
          (v_operation, v_user, v_project, v_task, case when v_pomodoro is null then 'timer' else 'pomodoro' end,
           'running', v_title, v_note, v_tags, v_now, v_pomodoro, v_now, v_now);
        insert into public.planner_time_segments (session_id, user_id, started_at)
        values (v_operation, v_user, v_now);
      end if;
    elsif v_action = 'pause' and v_session.status = 'running' then
      update public.planner_time_segments set ended_at = v_cutoff
        where session_id = v_session.id and user_id = v_user and ended_at is null;
      update public.planner_time_sessions set status = 'paused', updated_at = v_now
        where id = v_session.id and user_id = v_user;
    elsif v_action = 'resume' and v_session.status = 'paused' and v_session.pomodoro->>'breakStartedAt' is null then
      insert into public.planner_time_segments (session_id, user_id, started_at)
      values (v_session.id, v_user, v_now);
      update public.planner_time_sessions set status = 'running', updated_at = v_now
        where id = v_session.id and user_id = v_user;
    elsif v_action = 'pomodoro-break' and v_session.status = 'running' and v_session.pomodoro is not null then
      v_focus := (v_session.pomodoro->>'focusSeconds')::integer;
      if v_focus_used + extract(epoch from v_now - v_open_start) < v_focus - 0.5 then
        raise exception using errcode = '22023', message = 'POMODORO_NOT_READY';
      end if;
      v_cycle := (v_session.pomodoro->>'cycle')::integer;
      v_cycles := (v_session.pomodoro->>'cycles')::integer;
      update public.planner_time_segments set ended_at = v_cutoff
        where session_id = v_session.id and user_id = v_user and ended_at is null;
      update public.planner_time_sessions set
        status = case when v_cycle >= v_cycles then 'completed' else 'paused' end,
        finished_at = case when v_cycle >= v_cycles then v_cutoff else null end,
        pomodoro = v_session.pomodoro || jsonb_build_object('breakStartedAt', v_cutoff),
        updated_at = v_now
      where id = v_session.id and user_id = v_user;
    elsif v_action = 'pomodoro-next' and v_session.status = 'paused' and v_session.pomodoro->>'breakStartedAt' is not null then
      v_cycle := (v_session.pomodoro->>'cycle')::integer;
      insert into public.planner_time_segments (session_id, user_id, started_at)
      values (v_session.id, v_user, v_now);
      update public.planner_time_sessions set
        status = 'running', pomodoro = (v_session.pomodoro - 'breakStartedAt')
          || jsonb_build_object('cycle', v_cycle + 1, 'cycleStartedAt', v_now), updated_at = v_now
      where id = v_session.id and user_id = v_user;
    else
      raise exception using errcode = '22023', message = 'TIMER_CHANGED';
    end if;
  end if;

  insert into public.planner_timer_operations (user_id, operation_id, command)
    values (v_user, v_operation, command);
end;
$$;

revoke all on function public.planner_timer_command(jsonb) from public, anon;
grant execute on function public.planner_timer_command(jsonb) to authenticated;
