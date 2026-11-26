import {readFile, writeFile} from 'node:fs/promises';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const root = new URL('../', import.meta.url);
const read = (file, encoding) => readFile(new URL(file, root), encoding);
const chapters = [
  ['user', 'USER_GUIDE_FA.md', 'آموزش استفاده'],
  ['features', 'FEATURES.md', 'امکانات و محدودیت‌ها'],
  ['deploy', 'DEPLOYMENT.md', 'راه‌اندازی و انتشار'],
];
const contents = [];
const navigation = [];
for (const [id, file, label] of chapters) {
  const source = await read('docs/' + file, 'utf8');
  navigation.push(h('a',{key:id,href:'#'+id,className:'chapter'},label));
  let section = 0;
  function heading({children}) {
    const anchor = id + '-' + (++section);
    navigation.push(h('a',{key:anchor,href:'#'+anchor},children));
    return h('h3',{id:anchor},children);
  }
  function link({href,children}) {
    const chapter = chapters.find(([,name]) => href?.split('#')[0] === name);
    if (chapter) href = '#' + chapter[0];
    else if (href && !/^(https?:|#)/.test(href)) href = new URL(href,'https://github.com/aliallahverdizade2003/MyPlanner/blob/main/docs/').href;
    return h('a',{href},children);
  }
  contents.push(renderToStaticMarkup(h('section',{id},h(Markdown,{
    remarkPlugins:[remarkGfm], components:{h1:()=>h('h2',null,label),h2:heading,h3:({children})=>h('h4',null,children),a:link,table:({children})=>h('div',{className:'table'},h('table',null,children))}
  },source))));
}
const font = (await read('node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2')).toString('base64');
const license = await read('node_modules/@fontsource-variable/vazirmatn/LICENSE','utf8');
const nav = renderToStaticMarkup(h('nav',{'aria-label':'فهرست راهنما'},navigation));
const style = `
@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900;font-display:swap}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:18px}body{margin:0;background:#f6f7f1;color:#223b30;font:16px/1.95 Vazirmatn,Tahoma,sans-serif}header{background:#193e32;color:#f3faeb;padding:34px max(5vw,20px)}header b{display:inline-block;color:#d2e9a2;font:700 19px system-ui}h1{font-size:clamp(26px,4vw,44px);margin:10px 0 0}header p{margin:2px 0 0;color:#d5e0cf}.layout{max-width:1240px;margin:24px auto;padding:0 20px;display:grid;grid-template-columns:230px minmax(0,1fr);gap:24px;align-items:start}aside{position:sticky;top:12px}nav{max-height:82vh;overflow:auto;padding:10px;background:#edf2e7;border-radius:12px}nav a{display:block;font-size:13px;padding:3px 12px;text-decoration:none}a{color:#25573e}a:hover{text-decoration:underline}.chapter{font-size:15px;font-weight:750;margin-top:7px}article{min-width:0}section{background:white;border:1px solid #d9e2d5;border-radius:16px;margin-bottom:20px;padding:clamp(16px,3vw,36px)}h2{font-size:1.6rem;margin:0 0 20px}h3{font-size:1.24rem;margin:2em 0 .4em;padding-top:8px;border-top:1px solid #e3eadf}h4{font-size:1.1rem;margin:1.3em 0 0}p{margin:.6em 0}li+li{margin-top:5px}.table,pre{overflow:auto}table{width:100%;border-collapse:collapse;font-size:.9rem}td,th{text-align:start;border-bottom:1px solid #dce3d7;padding:8px}th{background:#f0f5eb}pre{direction:ltr;text-align:left;background:#edf1e9;padding:14px;border-radius:8px}code{direction:ltr;unicode-bidi:isolate;overflow-wrap:anywhere}p,li{overflow-wrap:anywhere}footer{padding:20px;text-align:center}footer pre{white-space:pre-wrap;max-width:850px;margin:auto}summary{cursor:pointer} @media(max-width:760px){.layout{display:block;padding:0 12px}aside{position:static;margin-bottom:16px}nav{max-height:180px}} @media print{body,section{background:white}.layout{display:block;margin:0;padding:0}aside,footer{display:none}header{color:black;background:white;padding:0}header p,header b{color:#224c32}section{border:0;padding:0}h2,h3,h4{break-after:avoid}pre{white-space:pre-wrap}.table{overflow:visible}}
`;
const safeLicense = renderToStaticMarkup(h('details',null,h('summary',null,'مجوز فونت وزیرمتن'),h('pre',{lang:'en',dir:'ltr'},license)));
const html = '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>راهنمای MyPlanner</title><style>'+ style +'</style><header><b dir="ltr">MyPlanner</b><h1>راهنمای مدیریت شخصی من</h1><p>نصب، کار با بخش‌های برنامه و نگهداری اطلاعات حساب</p></header><div class="layout"><aside>'+nav+'</aside><article>'+contents.join('\n')+'</article></div><footer>'+safeLicense+'</footer></html>\n';
await writeFile(new URL('public/guide-fa.html',root),html);
