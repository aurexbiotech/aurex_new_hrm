import { serverApi } from '@/lib/session';
import { Jobs } from '@/components/jobs';
export default async function JobsPage() {
  return <Jobs jobs={await serverApi<any>('jobs')} />;
}
