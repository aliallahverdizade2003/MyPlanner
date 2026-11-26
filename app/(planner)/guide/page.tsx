import {readFile} from 'node:fs/promises';
import path from 'node:path';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
export const metadata={title:'راهنمای استفاده'};
export default async function Guide(){const content=await readFile(path.join(process.cwd(),'docs','USER_GUIDE_FA.md'),'utf8');
return <article className="guide panel"><a className="button btn-outline" href="/guide-fa.html" download="MyPlanner-Guide-FA.html">دانلود راهنمای آفلاین HTML</a><Markdown remarkPlugins={[remarkGfm]} components={{a:({href,children})=><a href={href?.startsWith('#')||href?.startsWith('https://')?href:'https://github.com/aliallahverdizade2003/MyPlanner/blob/main/docs/'+href}>{children}</a>}}>{content}</Markdown></article>}
