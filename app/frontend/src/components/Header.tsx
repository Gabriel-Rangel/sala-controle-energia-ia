import { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';
import { Simulator } from './Simulator';
import { navigate, type Route } from '../lib/router';
import { USE_MOCKS } from '../api/client';

const TABS: { page: Route['page']; label: string; long?: string }[] = [
  { page: 'visao', label: 'Visão Geral' },
  { page: 'gemeo', label: 'Gêmeo 3D' },
  { page: 'grafo', label: 'Grafo', long: ' OT · ET · IT' },
  { page: 'agentes', label: 'Agentes' },
  { page: 'genie', label: 'Genie' },
];

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="clock">
      <div className="t num">{now.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</div>
      <div className="d">{now.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'short' })} · Brasília</div>
    </div>
  );
}

export function Header({ route }: { route: Route }) {
  return (
    <header className="header">
      <div className="brand">
        <BrandMark />
        <div className="brand-text">
          <div className="brand-name">Atlântica Energia</div>
          <div className="brand-sub">Sala de Controle{USE_MOCKS ? ' · demo' : ''}</div>
        </div>
      </div>
      <nav className="nav">
        {TABS.map((t, i) => (
          <button key={t.page} className={route.page === t.page ? 'active' : ''} onClick={() => navigate(t.page)}>
            <span className="idx">0{i + 1}</span>
            {t.label}
            {t.long && <span className="lbl-long">{t.long}</span>}
          </button>
        ))}
      </nav>
      <div className="header-right">
        <Simulator />
        <Clock />
      </div>
    </header>
  );
}
