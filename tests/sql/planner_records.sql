-- Disposable integration check. Run with a database owner against a migrated local database.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('11000000-0000-4000-8000-000000000001', 'planner-records-a@example.invalid'),
  ('11000000-0000-4000-8000-000000000002', 'planner-records-b@example.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

do $$
declare
  owner_id uuid := auth.uid();
  project uuid := '22000000-0000-4000-8000-000000000001';
  task uuid := '22000000-0000-4000-8000-000000000002';
  first_op uuid := '33000000-0000-4000-8000-000000000001';
  conflict_op uuid := '33000000-0000-4000-8000-000000000002';
  second_op uuid := '33000000-0000-4000-8000-000000000003';
  changes jsonb;
  outcome jsonb;
begin
  if owner_id is distinct from '11000000-0000-4000-8000-000000000001' then
    raise exception 'Fixture did not authenticate the first account';
  end if;

  changes := jsonb_build_array(
    jsonb_build_object('action', 'save', 'id', task, 'kind', 'task', 'expectedVersion', 0,
      'data', jsonb_build_object('title', 'Task', 'project_id', project)),
    jsonb_build_object('action', 'save', 'id', project, 'kind', 'project', 'expectedVersion', 0,
      'data', jsonb_build_object('title', 'Project'))
  );

  outcome := public.apply_planner_operation(owner_id, first_op, changes);
  if outcome->>'outcome' <> 'applied' or jsonb_array_length(outcome->'records') <> 2 then
    raise exception 'Atomic save with a dependent record failed: %', outcome;
  end if;

  outcome := public.apply_planner_operation(owner_id, first_op, changes);
  if outcome->>'outcome' <> 'applied' or (select version from public.planner_records where id = project) <> 1 then
    raise exception 'Idempotent replay updated the record';
  end if;

  begin
    perform public.apply_planner_operation(owner_id, first_op, jsonb_build_array(
      jsonb_build_object('action', 'delete', 'id', project, 'expectedVersion', 1)));
    raise exception 'Operation ID accepted a second payload';
  exception when invalid_parameter_value then null;
  end;

  changes := jsonb_build_array(
    jsonb_build_object('action', 'save', 'id', task, 'kind', 'task', 'expectedVersion', 1,
      'data', jsonb_build_object('title', 'This part must not write')),
    jsonb_build_object('action', 'delete', 'id', project, 'expectedVersion', 0)
  );
  outcome := public.apply_planner_operation(owner_id, conflict_op, changes);
  if outcome->>'outcome' <> 'conflict' or (select version from public.planner_records where id = task) <> 1 then
    raise exception 'A stale batch partially updated its records';
  end if;

  outcome := public.apply_planner_operation(owner_id, second_op, jsonb_build_array(
    jsonb_build_object('action', 'delete', 'id', project, 'expectedVersion', 1, 'dependsOn', conflict_op)));
  if outcome->>'outcome' <> 'conflict' then
    raise exception 'Operation depending on a failed edit was applied';
  end if;

  begin
    perform public.apply_planner_operation(owner_id, '33000000-0000-4000-8000-000000000006', jsonb_build_array(
      jsonb_build_object('action', 'save', 'id', task, 'kind', 'task', 'expectedVersion', 1,
        'data', jsonb_build_object('title', 'Task', 'parent_task_id', task))));
    raise exception 'Circular task hierarchy was accepted';
  exception when check_violation then null;
  end;

  begin
    update public.planner_records set data = '{}'::jsonb where id = project;
    raise exception 'Direct write bypassed the version checks';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"11000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

do $$
begin
  if exists (select 1 from public.planner_records) then
    raise exception 'A different account can see private records';
  end if;
  begin
    perform public.apply_planner_operation('11000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000004',
      '[{"action":"delete","id":"22000000-0000-4000-8000-000000000001","expectedVersion":1}]');
    raise exception 'A different account can mutate private records';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.apply_planner_operation(auth.uid(), '33000000-0000-4000-8000-000000000005',
      '[{"action":"save","id":"22000000-0000-4000-8000-000000000004","kind":"task","expectedVersion":0,
        "data":{"title":"Different account","project_id":"22000000-0000-4000-8000-000000000001"}}]');
    raise exception 'A task referenced another account''s private project';
  exception when foreign_key_violation then null;
  end;
end;
$$;

rollback;
