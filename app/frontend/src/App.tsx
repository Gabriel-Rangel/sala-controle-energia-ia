import { lazy, Suspense } from 'react';
import { Header } from './components/Header';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useRoute } from './lib/router';
import { OverviewPage } from './pages/OverviewPage';

const TwinPage = lazy(() => import('./pages/TwinPage'));
const GraphPage = lazy(() => import('./pages/GraphPage'));
const AgentsPage = lazy(() => import('./pages/AgentsPage'));
const GeniePage = lazy(() => import('./pages/GeniePage'));

function Loading({ label }: { label: string }) {
  return (
    <div className="center-msg">
      <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
        <div className="spinner" />
        <div className="eyebrow">{label}</div>
      </div>
    </div>
  );
}

export function App() {
  const route = useRoute();
  return (
    <div className="app">
      <Header route={route} />
      <main className="main">
        <ErrorBoundary key={route.page}>
          <Suspense fallback={<Loading label="Carregando visão" />}>
            {route.page === 'visao' && <OverviewPage />}
            {route.page === 'gemeo' && <TwinPage equipamentoId={route.param} />}
            {route.page === 'grafo' && <GraphPage foco={route.param} />}
            {route.page === 'agentes' && <AgentsPage />}
            {route.page === 'genie' && <GeniePage />}
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
