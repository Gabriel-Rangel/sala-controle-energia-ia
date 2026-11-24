import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { usePoll } from '../api/hooks';
import { usePadroes } from '../api/padroes';
import type { Componente, ComponenteContexto, Equipamento, Live, Tag, Trend } from '../api/types';
import { TwinScene, MODELS } from '../scenes/TwinScene';
import type { TwinCtxValue, TwinState, V3 } from '../models/kit';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { SevChip, SevDot, RiskBar } from '../components/Sev';
import { TrendChart } from '../components/TrendChart';
import { IconArrowLeft, IconExplode, IconPin, IconRotate, IconTarget, IconXray, classIcon } from '../components/Icons';
import { auto, dataBR, num } from '../lib/format';
import { HERO_IDS, isHero, sevCor, sevNome } from '../theme';
import { navigate } from '../lib/router';

// ---------------------------------------------------------------------------
// dados combinados (cadastro + telemetria ao vivo)
// ---------------------------------------------------------------------------
function merge(e: Equipamento, live: Live | null): Equipamento {
  if (!live) return e;
  return {
    ...e,
    componentes: e.componentes.map((c) => ({
      ...c,
      severidade: (live.componentes[c.id] ?? c.severidade) as Componente['severidade'],
      tags: c.tags.map((t) => (live.tags[t.tag_id] ? { ...t, ...live.tags[t.tag_id] } : t)),
    })),
    severidade: Math.max(0, ...e.componentes.map((c) => live.componentes[c.id] ?? c.severidade)) as Equipamento['severidade'],
  };
}

function primaryTag(c: Componente): Tag | null {
  if (!c.tags.length) return null;
  return [...c.tags].sort((a, b) => b.severidade - a.severidade)[0];
}

interface LiveValue {
  byPart: Record<string, Componente>;
  showPins: boolean;
  selected: string | null;
  select: (p: string) => void;
}
const LiveCtx = createContext<LiveValue>({ byPart: {}, showPins: true, selected: null, select: () => undefined });

function SensorPin({ name, position }: { name: string; position: V3 }) {
  const { byPart, showPins, selected, select } = useContext(LiveCtx);
  const c = byPart[name];
  const t = c ? primaryTag(c) : null;
  if (!showPins || !c || !t) return null;
  const sev = Math.max(t.severidade, c.severidade);
  return (
    <Html position={position} zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
      <div className={`pin sev${sev} ${selected === name ? 'selected' : ''}`} onClick={() => select(name)} style={{ color: sevCor(sev) }}>
        <div className="pin-card">
          <div className="g">{t.grandeza}</div>
          <div className="v" style={{ color: sev >= 2 ? '#FF8D78' : sev === 1 ? '#FFC247' : '#E8F1F2' }}>
            {auto(t.valor)}
            <small>{t.unidade}</small>
          </div>
        </div>
        <div className="pin-stem" />
        <div className="pin-dot" />
      </div>
    </Html>
  );
}

// ---------------------------------------------------------------------------
// painel lateral
// ---------------------------------------------------------------------------
function TagTrend({ tag }: { tag: Tag }) {
  const { data, error } = usePoll<Trend>(`/api/tags/${encodeURIComponent(tag.tag_id)}/trend?min=60`, 30000);
  const [extra, setExtra] = useState<{ ts: string; valor: number }[]>([]);
  useEffect(() => setExtra([]), [data]);
  useEffect(() => {
    setExtra((x) => [...x.slice(-60), { ts: new Date().toISOString(), valor: tag.valor }]);
  }, [tag.valor]);
  const pts = useMemo(() => {
    const base = data?.pontos ?? [];
    const last = base.length ? new Date(base[base.length - 1].ts).getTime() : 0;
    return [...base, ...extra.filter((p) => new Date(p.ts).getTime() > last)];
  }, [data, extra]);
  const cor = tag.severidade >= 2 ? '#FE5F45' : tag.severidade === 1 ? '#FFAB00' : '#00B4D8';
  return (
    <div className="tag-block">
      <div className="top">
        <div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{tag.grandeza}</div>
          <div className="tid">{tag.tag_id}</div>
        </div>
        <div className="val" style={{ color: tag.severidade >= 2 ? '#FF8D78' : undefined }}>
          {auto(tag.valor)}
          <small>{tag.unidade}</small>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, margin: '6px 0 8px', alignItems: 'center' }}>
        <SevChip s={tag.severidade} />
        <span className="dim" style={{ fontSize: 11.5 }}>
          alarme {tag.limite_alarme != null ? auto(tag.limite_alarme) : '—'} · trip {tag.limite_trip != null ? auto(tag.limite_trip) : '—'}
        </span>
      </div>
      {data ? (
        <TrendChart pontos={pts} alarme={data.limite_alarme ?? tag.limite_alarme} trip={data.limite_trip ?? tag.limite_trip} unidade={data.unidade || tag.unidade} cor={cor} />
      ) : error ? (
        <div className="dim" style={{ fontSize: 12 }}>Tendência indisponível: {error}</div>
      ) : (
        <div className="skeleton" style={{ height: 120 }} />
      )}
    </div>
  );
}

function OrdensList({ ordens }: { ordens: Equipamento['ordens'] }) {
  if (!ordens.length) return <div className="dim" style={{ fontSize: 12.5 }}>Nenhuma ordem de serviço vinculada.</div>;
  return (
    <>
      {ordens.map((o) => (
        <div key={o.ordem_id} className="list-item" style={o.atrasada ? { borderColor: 'rgba(254,95,69,0.55)', background: 'rgba(254,95,69,0.07)' } : undefined}>
          <div className="grow">
            <div className="t1">
              <span className="mono" style={{ color: o.atrasada ? '#FF8D78' : 'var(--violet)' }}>OS {o.ordem_id}</span> · {o.descricao}
            </div>
            <div className="t2">
              {o.tipo} · {o.status} · planejada {dataBR(o.data_planejada)}
            </div>
          </div>
          {o.atrasada ? <span className="chip pulse" style={{ color: '#FE5F45' }}><span className="d" />Vencida</span> : null}
        </div>
      ))}
    </>
  );
}

function PartDetail({ comp, onBack }: { comp: Componente; onBack: () => void }) {
  const { data: ctx, error, loading } = usePoll<ComponenteContexto>(`/api/componentes/${encodeURIComponent(comp.id)}/contexto`, 0);
  return (
    <>
      <div className="detail-head">
        <button className="btn sm ghost" onClick={onBack} style={{ marginBottom: 10, paddingLeft: 6 }}>
          <IconArrowLeft size={14} /> Equipamento
        </button>
        <div className="eyebrow">Componente · {comp.posicao_3d}</div>
        <div className="h-title" style={{ margin: '4px 0 8px' }}>{comp.nome}</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <SevChip s={comp.severidade} />
          <span className="mono dim" style={{ fontSize: 11 }}>{comp.id}</span>
        </div>
      </div>
      <div className="detail-body">
        <div className="section">
          <div className="eyebrow">
            <span style={{ color: '#00B4D8' }}>OT</span> Tags ao vivo <span className="count">{comp.tags.length}</span>
          </div>
          {comp.tags.length === 0 && <div className="dim" style={{ fontSize: 12.5 }}>Componente sem instrumentação direta.</div>}
          {comp.tags.map((t) => (
            <TagTrend key={t.tag_id} tag={t} />
          ))}
        </div>
        {loading && !ctx && (
          <div className="section">
            <div className="skeleton" style={{ height: 60, marginBottom: 8 }} />
            <div className="skeleton" style={{ height: 60 }} />
          </div>
        )}
        {error && !ctx && <div className="error-box section">Contexto SAP/ET indisponível: {error}</div>}
        {ctx && (
          <>
            <div className="section">
              <div className="eyebrow">
                <span style={{ color: '#7B61FF' }}>IT</span> Ordens SAP <span className="count">{ctx.ordens.length}</span>
              </div>
              <OrdensList ordens={ctx.ordens} />
            </div>
            <div className="section">
              <div className="eyebrow">
                <span style={{ color: '#7B61FF' }}>IT</span> Sobressalentes por centro logístico
              </div>
              {ctx.materiais.length === 0 && <div className="dim" style={{ fontSize: 12.5 }}>Nenhum material crítico associado.</div>}
              {ctx.materiais.map((m) => {
                const total = m.estoque.reduce((s, e) => s + e.quantidade, 0);
                return (
                  <div key={m.material_id} className="tag-block">
                    <div className="top" style={{ marginBottom: 4 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{m.descricao}</div>
                      <span className="mono dim" style={{ fontSize: 11 }}>{m.material_id}</span>
                    </div>
                    {m.estoque.map((e) => (
                      <div key={e.centro} className="stock-row">
                        <span>
                          <span className="mono dim">{e.centro}</span> · {e.centro_nome}
                        </span>
                        <span
                          className="stock-qty"
                          style={{
                            color: e.quantidade > 0 ? '#00B378' : '#FE5F45',
                            background: e.quantidade > 0 ? 'rgba(0,179,120,0.12)' : 'rgba(254,95,69,0.12)',
                          }}
                        >
                          {e.quantidade} un
                        </span>
                      </div>
                    ))}
                    {total === 0 && <div style={{ color: '#FE5F45', fontSize: 12, marginTop: 6 }}>Sem saldo em nenhum centro — risco de indisponibilidade.</div>}
                  </div>
                );
              })}
            </div>
            <div className="section">
              <div className="eyebrow">
                <span style={{ color: '#FFAB00' }}>ET</span> Engenharia e documentação
              </div>
              {ctx.documentos.length === 0 && <div className="dim" style={{ fontSize: 12.5 }}>Sem trechos de documento relevantes.</div>}
              {ctx.documentos.map((d, i) => (
                <div key={i} className="quote">
                  <div className="src">{d.titulo}</div>
                  {d.trecho}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function EquipSummary({ e, onPick }: { e: Equipamento; onPick: (p: string) => void }) {
  const comps = [...e.componentes].sort((a, b) => b.severidade - a.severidade);
  return (
    <>
      <div className="detail-head">
        <div className="eyebrow">{e.instalacao_id} · Criticidade {e.criticidade}</div>
        <div className="h-title" style={{ margin: '4px 0 2px' }}>{e.nome}</div>
        <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
          {e.fabricante} · {e.modelo}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
          <SevChip s={e.severidade} />
          <span className="muted" style={{ fontSize: 12 }}>{comps.filter((c) => c.severidade >= 2).length} componente(s) em alarme</span>
        </div>
        <div className="eyebrow" style={{ marginBottom: 5 }}>Risco de falha</div>
        <RiskBar v={e.risco} />
      </div>
      <div className="detail-body">
        <div className="section">
          <div className="eyebrow">
            Componentes <span className="count">{comps.length}</span> <span className="dim" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>· clique para detalhar</span>
          </div>
          {comps.map((c) => {
            const t = primaryTag(c);
            return (
              <div key={c.id} className="comp-row" onClick={() => onPick(c.posicao_3d)}>
                <SevDot s={c.severidade} />
                <span>{c.nome}</span>
                <span className="v" style={{ color: c.severidade >= 2 ? '#FF8D78' : undefined }}>{t ? `${auto(t.valor)} ${t.unidade}` : '—'}</span>
              </div>
            );
          })}
        </div>
        <div className="section">
          <div className="eyebrow">
            <span style={{ color: '#7B61FF' }}>IT</span> Ordens SAP <span className="count">{e.ordens.length}</span>
          </div>
          <OrdensList ordens={e.ordens} />
        </div>
        <div className="section">
          <div className="eyebrow">
            <span style={{ color: '#FFAB00' }}>ET</span> Documentos <span className="count">{e.documentos.length}</span>
          </div>
          {e.documentos.map((d) => (
            <div key={d.documento_id} className="list-item">
              <span className="chip" style={{ color: '#FFAB00', fontSize: 10.5 }}>{d.tipo}</span>
              <div className="grow">
                <div className="t1" style={{ fontWeight: 500 }}>{d.titulo}</div>
                <div className="t2 mono">{d.documento_id}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
function HeroSelector({ current }: { current: string }) {
  return (
    <div className="twin-selector">
      {HERO_IDS.map((id) => (
        <HeroCard key={id} id={id} active={id === current} />
      ))}
    </div>
  );
}

function HeroCard({ id, active }: { id: string; active: boolean }) {
  const { data } = usePoll<Equipamento>(`/api/equipamentos/${id}`, 5000);
  const sev = data?.severidade ?? 0;
  return (
    <button className={`hero-card glass ${active ? 'active' : ''}`} onClick={() => navigate('gemeo', id)}>
      <div className="ic" style={{ color: sevCor(sev), background: `${sevCor(sev)}18` }}>{classIcon(data?.classe ?? '', 20)}</div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span className="id">{id}</span>
          <SevDot s={sev} size={7} />
        </div>
        <div className="nm">{data ? `${data.instalacao_id} · ${sevNome(sev)}` : 'carregando…'}</div>
      </div>
    </button>
  );
}

export default function TwinPage({ equipamentoId }: { equipamentoId?: string }) {
  const padroes = usePadroes();
  const id = equipamentoId && equipamentoId.length ? equipamentoId : padroes.data?.gemeo ?? HERO_IDS[0];
  const eq = usePoll<Equipamento>(`/api/equipamentos/${encodeURIComponent(id)}`, 0);
  const live = usePoll<Live>(`/api/live/${encodeURIComponent(id)}`, 2000);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [explode, setExplode] = useState(false);
  const [xray, setXray] = useState(false);
  const [pins, setPins] = useState(true);
  const [rotate, setRotate] = useState(true);
  const [idle, setIdle] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const idleTimer = useRef<number>();
  const tip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelected(null);
    setExplode(false);
    setXray(false);
    // começa no ângulo de apresentação; auto-rotação entra após alguns segundos parado
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 6000);
  }, [id]);

  const equip = useMemo(() => (eq.data ? merge(eq.data, live.data) : null), [eq.data, live.data]);
  const byPart = useMemo(() => {
    const m: Record<string, Componente> = {};
    equip?.componentes.forEach((c) => (m[c.posicao_3d] = c));
    return m;
  }, [equip]);

  const state = useRef<TwinState>({ sev: {}, hovered: null, selected: null, xray: false, explode: 0 });
  useEffect(() => {
    const sev: Record<string, number> = {};
    equip?.componentes.forEach((c) => (sev[c.posicao_3d] = c.severidade));
    state.current.sev = sev;
  }, [equip]);
  useEffect(() => {
    state.current.selected = selected;
    state.current.xray = xray;
    state.current.hovered = hovered;
  }, [selected, xray, hovered]);

  const onInteract = useCallback((active: boolean) => {
    window.clearTimeout(idleTimer.current);
    if (active) setIdle(false);
    else idleTimer.current = window.setTimeout(() => setIdle(true), 7000);
  }, []);
  useEffect(() => () => window.clearTimeout(idleTimer.current), []);

  const ctx: TwinCtxValue = useMemo(
    () => ({
      state,
      onHover: (name, e) => {
        state.current.hovered = name;
        setHovered(name);
        document.body.style.cursor = name ? 'pointer' : '';
        if (e && tip.current) {
          tip.current.style.left = `${e.nativeEvent.clientX}px`;
          tip.current.style.top = `${e.nativeEvent.clientY}px`;
        }
      },
      onSelect: (name) => setSelected((s) => (s === name ? null : name)),
      renderPin: (name, position) => <SensorPin key={`pin-${name}`} name={name} position={position} />,
    }),
    [],
  );
  useEffect(() => () => void (document.body.style.cursor = ''), []);

  const liveValue = useMemo(() => ({ byPart, showPins: pins, selected, select: (p: string) => setSelected(p) }), [byPart, pins, selected]);

  if (!isHero(id) && !eq.loading && eq.data && !MODELS[eq.data.classe]) {
    return (
      <div className="center-msg">
        <div>
          <div className="h-title">{eq.data.nome}</div>
          <div className="muted" style={{ margin: '8px 0 14px' }}>Gêmeo 3D detalhado disponível apenas para os ativos críticos.</div>
          <button className="btn" onClick={() => navigate('gemeo', padroes.data?.gemeo ?? HERO_IDS[0])}>Abrir o equipamento de maior risco</button>
        </div>
      </div>
    );
  }

  const comp = selected ? byPart[selected] : null;
  const hovComp = hovered ? byPart[hovered] : null;
  const hovTag = hovComp ? primaryTag(hovComp) : null;

  return (
    <div className="twin-grid">
      <div className="twin-stage">
        <HeroSelector current={id} />
        {eq.error && !eq.data ? (
          <div className="center-msg">
            <div style={{ maxWidth: 420 }}>
              <div className="error-box" style={{ marginBottom: 12 }}>{eq.error}</div>
              <button className="btn" onClick={eq.reload}>Tentar novamente</button>
            </div>
          </div>
        ) : !equip ? (
          <div className="center-msg">
            <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
              <div className="spinner" />
              <div className="eyebrow">Montando o gêmeo de {id}…</div>
            </div>
          </div>
        ) : (
          <ErrorBoundary titulo="Não foi possível renderizar o modelo 3D">
            <LiveCtx.Provider value={liveValue}>
              <TwinScene
                classe={equip.classe}
                ctx={ctx}
                explode={explode}
                autoRotate={rotate && idle && !selected}
                onInteract={onInteract}
                resetKey={resetKey}
              />
            </LiveCtx.Provider>
          </ErrorBoundary>
        )}
        {equip && (
          <div className="toolbar glass">
            <button className={`btn ${explode ? 'on' : ''}`} onClick={() => setExplode((v) => !v)}>
              <IconExplode /> Vista explodida
            </button>
            <button className={`btn ${xray ? 'on' : ''}`} onClick={() => setXray((v) => !v)}>
              <IconXray /> Raio-X
            </button>
            <button className={`btn ${pins ? 'on' : ''}`} onClick={() => setPins((v) => !v)}>
              <IconPin /> Sensores
            </button>
            <button className={`btn ${rotate ? 'on' : ''}`} onClick={() => setRotate((v) => !v)}>
              <IconRotate /> Auto-rotação
            </button>
            <button className="btn" onClick={() => setResetKey((k) => k + 1)} title="Recentralizar câmera">
              <IconTarget /> Recentralizar
            </button>
          </div>
        )}
        {equip && (
          <div className="glass" style={{ position: 'absolute', left: 14, bottom: 16, padding: '9px 12px', zIndex: 5, fontSize: 12, maxWidth: 260 }}>
            <div className="eyebrow" style={{ marginBottom: 3 }}>{MODELS[equip.classe]?.label ?? equip.classe}</div>
            <div className="muted">
              {live.data ? (
                <>
                  <span className="live-dot" style={{ display: 'inline-block', marginRight: 6 }} />
                  Telemetria ao vivo · {num(Object.keys(live.data.tags).length)} tags
                </>
              ) : live.error ? (
                <span style={{ color: 'var(--amber)' }}>Telemetria indisponível — reconectando…</span>
              ) : (
                'Conectando à telemetria…'
              )}
            </div>
          </div>
        )}
        <div ref={tip} className="tooltip" style={{ display: hovered ? 'block' : 'none' }}>
          {hovered && (
            <>
              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                <SevDot s={hovComp?.severidade ?? 0} size={7} /> {hovComp?.nome ?? hovered}
              </div>
              {hovTag ? (
                <div className="muted" style={{ marginTop: 3 }}>
                  {hovTag.grandeza}: <b className="num" style={{ color: 'var(--text)' }}>{auto(hovTag.valor)} {hovTag.unidade}</b>
                </div>
              ) : (
                <div className="dim" style={{ marginTop: 3 }}>{hovComp ? 'Sem instrumentação direta' : 'Peça sem cadastro'}</div>
              )}
              <div className="dim" style={{ marginTop: 3, fontSize: 11 }}>Clique para detalhar</div>
            </>
          )}
        </div>
      </div>
      <aside className="detail">
        {!equip ? (
          <div className="detail-body">
            <div className="skeleton" style={{ height: 28, width: '60%', marginBottom: 12 }} />
            <div className="skeleton" style={{ height: 14, width: '40%', marginBottom: 24 }} />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton" style={{ height: 36, marginBottom: 8 }} />
            ))}
          </div>
        ) : comp ? (
          <PartDetail key={comp.id} comp={comp} onBack={() => setSelected(null)} />
        ) : selected ? (
          <div className="detail-body">
            <button className="btn sm ghost" onClick={() => setSelected(null)}>
              <IconArrowLeft size={14} /> Equipamento
            </button>
            <div className="muted" style={{ marginTop: 14 }}>A peça “{selected}” não possui componente cadastrado.</div>
          </div>
        ) : (
          <EquipSummary e={equip} onPick={setSelected} />
        )}
      </aside>
    </div>
  );
}

