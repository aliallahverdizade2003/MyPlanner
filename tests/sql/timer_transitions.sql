-- Run against a disposable migrated Supabase database. The fixture rolls back.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('88000000-0000-4000-8000-000000000001','timer-check@example.invalid');
insert into public.planner_records(id,user_id,kind,data)
select id::uuid,'88000000-0000-4000-8000-000000000001','project','{"title":"test project"}'
from (values ('88000000-0000-4000-8000-000000000002'),('88000000-0000-4000-8000-000000000003')) as fixture(id);
set local role authenticated;
select set_config('request.jwt.claim.sub','88000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"88000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
declare
  first_session uuid := gen_random_uuid();
  second_session uuid := gen_random_uuid();
  first_command jsonb := jsonb_build_object('action','start','projectId','88000000-0000-4000-8000-000000000002','operationId',first_session);
begin
  perform public.planner_timer_command(first_command);
  perform public.planner_timer_command(first_command);
  perform public.planner_timer_command(jsonb_build_object('action','pause','sessionId',first_session,'operationId',gen_random_uuid()));
  if exists(select 1 from public.planner_time_segments where ended_at is null) then raise exception 'Pause left an open segment'; end if;
  perform public.planner_timer_command(jsonb_build_object('action','resume','sessionId',first_session,'operationId',gen_random_uuid()));
  perform public.planner_timer_command(jsonb_build_object('action','start','projectId','88000000-0000-4000-8000-000000000003','operationId',second_session));
  if (select count(*) from public.planner_time_sessions where status='running')<>1
     or (select count(*) from public.planner_time_segments where session_id=first_session and ended_at is not null)<>2
     or not exists(select 1 from public.planner_time_sessions where id=first_session and status='completed') then
     raise exception 'Switch, resume or idempotency failed';
  end if;
end $$;
rollback;
