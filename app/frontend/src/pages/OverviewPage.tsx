import { useEffect, useMemo, useState } from 'react';
import { usePoll } from '../api/hooks';
import { api } from '../api/client';
import type { Equipamento, Instalacao, Kpis, Overview } from '../api/types';
import { OverviewScene } from '../scenes/OverviewScene';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SevChip, SevDot, RiskBar } from '../components/Sev';
import { IconArrowLeft, IconClose, classIcon } from '../components/Icons';
import { num } from '../lib/format';
import { isHero, sevCor } from '../theme';
import { navigate } from '../lib/router';

function KpiStrip({ k }: { k: Kpis }) {
  const prodPct = k.plano_boe_d ? k.producao_boe_d / k.plano_boe_d : 0;
  const mwPct = k.mw_despachado ? k.mw_gerado / k.mw_despachado : 0;
  const deficit = k.mw_despachado - k.mw_gerado;
  const cargaCor = k.carga_max_pct >= 95 ? '#FE5F45' : k.carga_max_pct >= 85 ? '#FFAB00' : '#00B378';
  const items = [
    {
      lbl: 'Produção vs plano',
      val: num(k.producao_boe_d),
      un: 'boe/d',
      sub: `${num(prodPct * 100, 1)}% do plano · ${num(k.plano_boe_d)}`,
      bar: prodPct,
      accent: prodPct < 0.98 ? '#FFAB00' : '#00B378',
    },
    { lbl: 'Gás entregue', val: num(k.gas_entregue_mm3_d, 2), un: 'MM m³/d', sub: 'Malha de gasodutos', accent: '#00B4D8' },
    {
      lbl: 'Geração vs despacho',
      val: num(k.mw_gerado, 1),
      un: `/ ${num(k.mw_despachado, 0)} MW`,
      sub: deficit > 0.5 ? `Déficit de ${num(deficit, 1)} MW vs ONS` : 'Atendendo o despacho ONS',
      bar: mwPct,
      accent: deficit > 3 ? '#FE5F45' : deficit > 0.5 ? '#FFAB00' : '#00B378',
      alert: deficit > 3,
    },
    { lbl: 'PLD', val: num(k.pld_rs_mwh, 1), un: 'R$/MWh', sub: 'Submercado SE/CO', accent: '#FFAB00' },
    {
      lbl: 'Carga máxima',
      val: num(k.carga_max_pct, 1),
      un: '%',
      sub: 'Transformador mais carregado',
      bar: k.carga_max_pct / 100,
      accent: cargaCor,
      alert: k.carga_max_pct >= 95,
    },
    {
      lbl: 'Ativos em alarme',
      val: String(k.ativos_em_alarme),
      un: k.ativos_em_alarme === 1 ? 'ativo' : 'ativos',
      sub: k.ativos_em_alarme ? 'Requer atenção da operação' : 'Sem alarmes ativos',
      accent: k.ativos_em_alarme ? '#FE5F45' : '#00B378',
      alert: k.ativos_em_alarme > 0,
    },
  ];
  return (
    <div className="kpi-strip">
      {items.map((it) => (
        <div key={it.lbl} className="kpi glass" style={{ ['--accent' as string]: it.accent }}>
          <div className="lbl">{it.lbl}</div>
          <div className="val" style={{ color: it.alert ? it.accent : undefined }}>
            {it.val}
            <small>{it.un}</small>
          </div>
          {it.bar !== undefined ? (
            <div className="bar">
              <i style={{ width: `${Math.min(100, it.bar * 100)}%`, background: it.accent }} />
            </div>
          ) : null}
          <div className="sub">{it.sub}</div>
        </div>
      ))}
    </div>
  );
}

function FacilityPanel({ inst, onClose }: { inst: Instalacao; onClose: () => void }) {
  const [eqs, setEqs] = useState<Record<string, Equipamento | 'erro'>>({});
  useEffect(() => {
    let alive = true;
    setEqs({});
    inst.equipamentos.forEach((id) =>
      api
        .get<Equipamento>(`/api/equipamentos/${encodeURIComponent(id)}`)
        .then((e) => alive && setEqs((m) => ({ ...m, [id]: e })))
        .catch(() => alive && setEqs((m) => ({ ...m, [id]: 'erro' }))),
    );
    return () => {
      alive = false;
    };
  }, [inst.id, inst.equipamentos]);

  const sorted = [...inst.equipamentos].sort((a, b) => Number(isHero(b)) - Number(isHero(a)));
  return (
    <div className="side glass" style={{ top: 140, bottom: 'auto', maxHeight: 'calc(100% - 154px)' }}>
      <button className="close-x" onClick={onClose} aria-label="Fechar">
        <IconClose />
      </button>
      <div className="side-head">
        <div className="eyebrow">{inst.segmento} · {inst.id}</div>
        <div className="h-title" style={{ margin: '4px 0 10px' }}>{inst.nome}</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <SevChip s={inst.severidade} />
          <span className="muted" style={{ fontSize: 12.5 }}>
            {inst.kpi.label}: <b className="num" style={{ color: 'var(--text)' }}>{num(inst.kpi.valor, inst.kpi.valor < 10 ? 2 : 1)} {inst.kpi.unidade}</b>
          </span>
        </div>
        <div style={{ marginTop: 12 }}>
          <div className="eyebrow" style={{ marginBottom: 5 }}>Risco operacional</div>
          <RiskBar v={inst.risco} />
        </div>
      </div>
      <div className="side-body">
        <div className="section">
          <div className="eyebrow">
            Equipamentos <span className="count">{inst.equipamentos.length}</span>
          </div>
          {sorted.length === 0 && <div className="dim">Nenhum equipamento cadastrado nesta instalação.</div>}
          {sorted.map((id) => {
            const e = eqs[id];
            const hero = isHero(id);
            const sev = e && e !== 'erro' ? e.severidade : 0;
            return (
              <div
                key={id}
                className={`list-item ${hero ? 'click' : ''}`}
                onClick={hero ? () => navigate('gemeo', id) : undefined}
                style={hero ? { borderColor: sev >= 2 ? 'rgba(254,95,69,0.5)' : undefined } : undefined}
              >
                <div style={{ color: sevCor(sev), display: 'grid', placeItems: 'center' }}>
                  {classIcon(e && e !== 'erro' ? e.classe : '', 20)}
                </div>
                <div className="grow">
                  <div className="t1">
                    <span className="mono">{id}</span>
                    {e && e !== 'erro' && <span className="muted" style={{ fontWeight: 400 }}> · {e.nome}</span>}
                  </div>
                  <div className="t2">
                    {!e ? (
                      <span className="skeleton" style={{ display: 'inline-block', width: 120, height: 10 }} />
                    ) : e === 'erro' ? (
                      'Sem dados no momento'
                    ) : hero ? (
                      <span style={{ color: 'var(--cyan)' }}>Abrir gêmeo 3D →</span>
                    ) : (
                      `Monitorado · risco ${Math.round(e.risco * 100)}%`
                    )}
                  </div>
                </div>
                {e && e !== 'erro' && <SevDot s={e.severidade} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AlarmList({ data, onPick }: { data: Overview; onPick: (id: string) => void }) {
  const alarms = data.instalacoes.filter((i) => i.severidade >= 1).sort((a, b) => b.severidade - a.severidade || b.risco - a.risco);
  if (!alarms.length) return null;
  return (
    <div className="glass" style={{ position: 'absolute', right: 14, bottom: 14, width: 330, zIndex: 5, padding: '12px 12px 6px' }}>
      <div className="eyebrow" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
        <span>Instalações sob atenção</span>
        <span className="mono" style={{ color: 'var(--coral)' }}>{alarms.filter((a) => a.severidade >= 2).length} em alarme</span>
      </div>
      {alarms.slice(0, 5).map((i) => {
        const hero = i.equipamentos.find(isHero);
        return (
          <div key={i.id} className="list-item click" style={{ padding: '7px 10px' }} onClick={() => onPick(i.id)}>
            <SevDot s={i.severidade} />
            <div className="grow">
              <div className="t1" style={{ fontSize: 12.5 }}>{i.nome}</div>
              <div className="t2">
                {hero ? <span className="mono">{hero}</span> : i.segmento} · risco {Math.round(i.risco * 100)}%
              </div>
            </div>
            {hero && (
              <button
                className="btn sm ghost"
                onClick={(ev) => {
                  ev.stopPropagation();
                  navigate('gemeo', hero);
                }}
              >
                Gêmeo
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function OverviewPage() {
  const { data, error, loading, reload } = usePoll<Overview>('/api/overview', 3000);
  const [selected, setSelected] = useState<string | null>(null);
  const inst = useMemo(() => data?.instalacoes.find((i) => i.id === selected) ?? null, [data, selected]);

  if (!data) {
    return (
      <div className="page">
        <div className="center-msg">
          {loading ? (
            <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
              <div className="spinner" />
              <div className="eyebrow">Conectando à cadeia gas-to-wire…</div>
            </div>
          ) : (
            <div style={{ maxWidth: 420 }}>
              <div className="error-box" style={{ marginBottom: 12 }}>
                {error ?? 'Sem dados de visão geral.'}
                <div className="dim" style={{ marginTop: 6, fontSize: 12 }}>A cena é retomada automaticamente quando o backend responder.</div>
              </div>
              <button className="btn" onClick={reload}>Tentar novamente</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <ErrorBoundary titulo="Cena 3D indisponível">
        <OverviewScene data={data} selected={selected} onSelect={setSelected} />
      </ErrorBoundary>
      <KpiStrip k={data.kpis} />
      {inst ? <FacilityPanel inst={inst} onClose={() => setSelected(null)} /> : <AlarmList data={data} onPick={setSelected} />}
      <div className="legend glass">
        {selected && (
          <button className="btn sm" onClick={() => setSelected(null)}>
            <IconArrowLeft size={14} /> Visão completa
          </button>
        )}
        <span className="it">
          <span className="sw" style={{ background: '#00B4D8', boxShadow: '0 0 8px #00B4D8' }} /> Gás natural
        </span>
        <span className="it">
          <span className="sw" style={{ background: '#FFAB00', boxShadow: '0 0 8px #FFAB00' }} /> Energia elétrica
        </span>
        <span className="it"><SevDot s={0} size={8} /> Normal</span>
        <span className="it"><SevDot s={1} size={8} /> Atenção</span>
        <span className="it"><SevDot s={2} size={8} /> Alarme</span>
        {error && <span style={{ color: 'var(--amber)' }}>· reconectando…</span>}
      </div>
    </div>
  );
}
