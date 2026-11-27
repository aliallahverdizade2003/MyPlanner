import {DataProvider} from '@/lib/data/provider';
import {TrackingProvider} from '@/lib/tracking/provider';
import {OWNER} from '@/lib/local/owner';
import Shell from '@/components/shell';
export const dynamic='force-dynamic';
export default function Layout({children}:{children:React.ReactNode}){
  return <DataProvider userId={OWNER}><TrackingProvider userId={OWNER}><Shell email="لپ‌تاپ من">{children}</Shell></TrackingProvider></DataProvider>;
}
