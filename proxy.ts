import {NextRequest,NextResponse} from 'next/server';
export function proxy(req:NextRequest){
 const host=req.headers.get('host')||'';
 const origin=req.headers.get('origin');
 if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)||(origin&&origin!=='http://'+host)||req.headers.get('sec-fetch-site')==='cross-site'&&req.nextUrl.pathname.startsWith('/api/'))return new NextResponse(null,{status:403});
 return NextResponse.next();
}
