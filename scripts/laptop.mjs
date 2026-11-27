import {monitorAlerts} from './desktop-alerts.mjs';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

const root=fileURLToPath(new URL('../',import.meta.url));
const url='http://127.0.0.1:43821/dashboard';
const server=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p','43821'],{cwd:root,stdio:'inherit',env:{...process.env,MYPLANNER_NATIVE:'1',NEXT_TELEMETRY_DISABLED:'1'}});
let closed=false;
server.on('exit',code=>{closed=true;process.exitCode=code??0});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.kill());
function openWindow(){
 const edge=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).map(base=>path.join(base,'Microsoft/Edge/Application/msedge.exe')).find(existsSync);
 const [bin,args]=process.platform==='win32'?(edge?[edge,['--app='+url]]:['rundll32',['url.dll,FileProtocolHandler',url]]):process.platform==='darwin'?['open',[url]]:['xdg-open',[url]];
 const window=spawn(bin,args,{detached:true,stdio:'ignore'});window.on('error',()=>console.log(url));window.unref();
}
for(let i=0;i<100&&!closed;i++){
 await sleep(250);
 try{const r=await fetch(url,{signal:AbortSignal.timeout(1000)});if(!closed&&r.ok){console.log(url);monitorAlerts(url);openWindow();break}}catch{/* Wait for the local server. */}
}
