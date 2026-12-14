import { moduleRoadmap } from '@aurex/contracts';
export default function Roadmap() {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">BUILDING IN DEPENDENCY ORDER</div>
          <h1>A foundation for what comes next.</h1>
          <p>Development progress across the approved architecture.</p>
        </div>
      </div>
      <div className="notice">
        Core platform and shared records are available locally. Purchasing has its first receipt
        workflow. Cloud acceptance and the remaining module requirements are still ahead.
      </div>
      <div className="phase-grid">
        {moduleRoadmap.map((module) => (
          <section className="panel phase-card" key={module.phase}>
            <span className="phase-no">0{module.phase}</span>
            <div>
              <span className={'status ' + (module.phase < 3 ? 'active' : 'draft')}>
                {module.phase < 3
                  ? 'CORE AVAILABLE'
                  : module.phase === 3
                    ? 'IN PROGRESS'
                    : 'PLANNED'}
              </span>
              <h2>{module.name}</h2>
              <p>{module.description}</p>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
