import { DashboardCanvas } from './DashboardCanvas';

function DashboardPage({ freeMode = false }: { freeMode?: boolean }) {
  return (
    <main>
      {freeMode ? (
        <div className="demo-page">
          <header className="demo-heading">
            <div>
              <p className="eyebrow">INTERACTIVE DEMO</p>
              <h1>Your dashboard, your way.</h1>
              <p className="description">
                Explore the dashboard by adding widgets from available services.
                No account needed.
              </p>
            </div>
          </header>
        </div>
      ) : (
        <h1 className="sr-only">Dashboard</h1>
      )}
      <DashboardCanvas freeMode={freeMode} />
    </main>
  );
}

export { DashboardPage };
