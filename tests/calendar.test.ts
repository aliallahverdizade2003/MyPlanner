import {expect,it} from 'vitest';
import {parseJalali,weekStart,monthStart} from '@/lib/dates';
import {planTasks} from '@/features/scheduling/model';
it('maps Nowruz and starts the local week on Saturday',()=>{
  expect(parseJalali('۱۴۰۳/۰۱/۰۱')).toBe('2024-03-20');
  expect(monthStart('2024-03-23')).toBe('2024-03-20');
  expect(weekStart('2024-03-24')).toBe('2024-03-23');
});
it('keeps fixed time and reports unmet demand',()=>{
 const hour=3600000;
 const plan=planTasks({window:{start:0,end:6*hour},commitments:[{start:hour,end:3*hour}],tasks:[{id:'work',title:'work',seconds:7*3600,priority:1}],breakMinutes:0});
 expect(plan.overloadSeconds).toBe(3*3600);
 expect(plan.proposals.every(p=>p.end<=hour||p.start>=3*hour)).toBe(true);
});
