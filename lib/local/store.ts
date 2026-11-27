import {PGlite, type Transaction} from '@electric-sql/pglite';
import {mkdir,readFile,rename,readdir,open,rm} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import lockfile from 'proper-lockfile';
import {OWNER} from './owner';

const tables=['planner_records','planner_mutation_receipts','planner_time_sessions','planner_time_segments','planner_timer_operations'] as const;
const directory=process.env.MYPLANNER_DATA_DIR || path.join(homedir(),'MyPlanner');
const file=path.join(directory,'planner.json');
async function initialize(){
  await mkdir(directory,{recursive:true,mode:0o700});
  const unlock=await lockfile.lock(file,{realpath:false,stale:15000,retries:0});
  try {
    const db=await PGlite.create();
    await db.exec(`create role authenticated; create role anon; create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('${OWNER}'); create function auth.uid() returns uuid language sql stable as $$ select '${OWNER}'::uuid $$;`);
    const migrations=path.join(process.cwd(),'lib/local/migrations');
    for(const sql of (await readdir(migrations)).filter(x=>x.endsWith('.sql')).sort())await db.exec(await readFile(path.join(migrations,sql),'utf8'));
    let raw:string|undefined;
    try{raw=await readFile(file,'utf8')}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
    if(raw!==undefined){
      const saved=JSON.parse(raw);
      if(saved.version!==1||tables.some(t=>!Array.isArray(saved.tables?.[t])))throw Error('قالب فایل داده معتبر نیست.');
      await db.transaction(async tx=>{for(const table of tables)await tx.query(`insert into public.${table} select * from jsonb_populate_recordset(null::public.${table},$1::jsonb)`,[JSON.stringify(saved.tables[table])])});
    }
    return db;
  }catch(e){await unlock();throw e}
}
const shared=globalThis as typeof globalThis & {localPlannerDatabase?:ReturnType<typeof initialize>};
export function database(){return shared.localPlannerDatabase??=initialize().catch(e=>{delete shared.localPlannerDatabase;throw e})}
export async function write<T>(change:(tx:Transaction)=>Promise<T>){
  const db=await database();
  return db.transaction(async tx=>{
    const result=await change(tx);
    await tx.exec('set constraints all immediate');
    const snapshot:Record<string,unknown>={};
    for(const table of tables)snapshot[table]=(await tx.query<{items:unknown}>(`select coalesce(jsonb_agg(to_jsonb(t)), '[]') as items from public.${table} t`)).rows[0].items;
    const temp=file+'.tmp';
    const fd=await open(temp,'w',0o600);
    try{await fd.writeFile(JSON.stringify({version:1,tables:snapshot}));await fd.sync()}finally{await fd.close()}
    try{await rename(temp,file)}finally{await rm(temp,{force:true})}
    return result;
  });
}
