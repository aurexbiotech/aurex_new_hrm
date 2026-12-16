import { LoadingState } from '@/components/director/states';

export default function DirectorLoading() {
  return (
    <section className="dir-panel">
      <LoadingState label="Loading Director KPI board…" />
    </section>
  );
}
