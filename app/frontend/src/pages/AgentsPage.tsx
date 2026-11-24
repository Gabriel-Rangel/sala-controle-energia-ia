import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api/client';
import { usePoll } from '../api/hooks';
import { usePadroes } from '../api/padroes';
import type { Acao, Agente, AgenteEvento, AprovacaoResp, Diagnostico } from '../api/types';
import { IconAgent, IconBolt, IconCheck, IconHeart, IconSpark, IconTransformer } from '../components/Icons';
import { SevDot } from '../components/Sev';
import { brl } from '../lib/format';
import { HERO_IDS } from '../theme';

const AGENT_META: Record<string, { cor: string; icon: ReactNode; papel: string }> = {
  saude: { cor: '#00B4D8', icon: <IconHeart size={22} />, papel: 'Condição de equipamentos · OT + ET + SAP PM' },
  despacho: { cor: '#00B378', icon: <IconBolt size={22} />, papel: 'Produção, gás e despacho ONS · NEG' },
  rede: { cor: '#FFAB00', icon: <IconTransformer size={22} />, papel: 'Distribuição, carga e clientes críticos' },
};
const FALLBACK_META = { cor: '#7B61FF', icon: <IconAgent size={22} />, papel: 'Agente especialista' };

function agentKey(id: string, known: string[]): string {
  const k = id.toLowerCase();
  if (known.includes(k)) return k;
  if (k.includes('saud') || k.includes('ativo')) return 'saude';
  if (k.includes('desp') || k.includes('prod')) return 'despacho';
  if (k.includes('rede') || k.includes('dist')) return 'rede';
  return known[0] ?? k;
}

const STATUS: Record<string, [string, string]> = {
  analisando: ['Analisando', '#00B4D8'],
  alerta: ['Alerta', '#FE5F45'],
  monitorando: ['Monitorando', '#00B378'],
  ocioso: ['Ocioso', '#9EB7BE'],
  pensando: ['Raciocinando', '#00B4D8'],
};

function Typewriter({ text, speed = 11, onDone, instant }: { text: string; speed?: number; onDone?: () => void; instant?: boolean }) {
  const [n, setN] = useState(instant ? text.length : 0);
  const done = useRef(false);
  const cb = useRef(onDone);
  cb.current = onDone;
  useEffect(() => {
    if (instant) {
      setN(text.length);
      return;
    }
    const t = window.setInterval(() => setN((v) => Math.min(text.length, v + 2)), speed);
    return () => window.clearInterval(t);
  }, [text, speed, instant]);
  useEffect(() => {
    if (n >= text.length && !done.current) {
      done.current = true;
      // usa a callback mais recente (re-renders do polling não cancelam o avanço)
      window.setTimeout(() => cb.current?.(), instant ? 0 : 450);
    }
  }, [n, text.length, instant]);
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <span className="caret" />}
    </>
  );
}

function evText(u: string | AgenteEvento): AgenteEvento {
  return typeof u === 'string' ? { texto: u } : u;
}

function riscoCor(r: string) {
  const k = r.toLowerCase();
  if (k.startsWith('alt') || k.startsWith('crít')) return '#FE5F45';
  if (k.startsWith('méd') || k.startsWith('med')) return '#FFAB00';
  return '#00B378';
}

function ActionCard({ a, rank }: { a: Acao; rank: number }) {
  const [state, setState] = useState<'idle' | 'confirm' | 'busy' | 'ok' | 'erro'>('idle');
  const [ordem, setOrdem] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const approve = async () => {
    setState('busy');
    setMsg(null);
    try {
      const r = await api.post<AprovacaoResp>(`/api/acoes/${encodeURIComponent(a.id)}/aprovar`);
      if (!r.ok) throw new Error('Aprovação recusada pelo backend');
      setOrdem(r.ordem_sap);
      setState('ok');
    } catch (e) {
      setState('erro');
      setMsg(e instanceof Error ? e.message : 'Falha ao aprovar');
    }
  };
  const meta = a.agente ? AGENT_META[a.agente] : undefined;
  return (
    <div className={`action-card glass ${state === 'ok' ? 'approved' : ''}`} style={{ animationDelay: `${rank * 120}ms` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="rank">#{rank + 1} · {a.id}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <span className="chip" style={{ color: riscoCor(a.risco) }}>risco {a.risco}</span>
          {a.requer_aprovacao ? (
            <span className="chip" style={{ color: '#FE5F45' }}>requer aprovação</span>
          ) : (
            <span className="chip" style={{ color: '#9EB7BE' }}>autônoma</span>
          )}
        </div>
      </div>
      <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.35 }}>{a.titulo}</div>
      {a.descricao && <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>{a.descricao}</div>}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 'auto', gap: 10 }}>
        <div>
          <div className="eyebrow">Impacto evitado</div>
          <div className="impact">{brl(a.impacto_rs)}</div>
          {meta && (
            <div style={{ fontSize: 11.5, color: meta.cor, marginTop: 2 }}>proposta por {a.agente === 'saude' ? 'Saúde de Ativos' : a.agente === 'rede' ? 'Rede' : 'Produção & Despacho'}</div>
          )}
        </div>
        {state === 'ok' ? (
          <div style={{ textAlign: 'right' }}>
            <div style={{ color: '#00B378', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
              <IconCheck size={16} /> {a.requer_aprovacao ? 'Aprovada' : 'Executada'}
            </div>
            <div className="mono" style={{ fontSize: 12.5, marginTop: 2 }}>Ordem SAP {ordem}</div>
          </div>
        ) : state === 'confirm' ? (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: 12 }}>Criar ordem no SAP?</span>
            <button className="btn sm ghost" onClick={() => setState('idle')}>Cancelar</button>
            <button className="btn sm coral" onClick={approve}>
              <IconCheck size={14} /> Confirmar
            </button>
          </div>
        ) : (
          <button
            className={`btn ${a.requer_aprovacao ? 'coral' : ''}`}
            onClick={() => (a.requer_aprovacao ? setState('confirm') : approve())}
            disabled={state === 'busy'}
          >
            {state === 'busy' ? <span className="spinner" style={{ width: 14, height: 14 }} /> : <IconCheck size={15} />}
            {a.requer_aprovacao ? 'Aprovar' : 'Executar'}
          </button>
        )}
      </div>
      {msg && <div className="error-box" style={{ marginTop: 6 }}>{msg}</div>}
    </div>
  );
}

export default function AgentsPage() {
  const agentes = usePoll<Agente[]>('/api/agentes', 4000);
  const padroes = usePadroes();
  const equipamentos = usePoll<{ id: string; risco: number }[]>('/api/equipamentos', 0);
  const [equip, setEquip] = useState('');
  useEffect(() => {
    if (!equip && padroes.data?.sintoma) setEquip(padroes.data.sintoma);
  }, [equip, padroes.data]);
  const opcoes = equipamentos.data?.length ? equipamentos.data.map((e) => e.id).sort() : [...HERO_IDS];
  const [diag, setDiag] = useState<Diagnostico | null>(null);
  const [running, setRunning] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [shown, setShown] = useState(0); // passos revelados (o último está "digitando")
  const [instant, setInstant] = useState(false);
  const [lastDone, setLastDone] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const list = agentes.data ?? [];
  const known = list.map((a) => a.id.toLowerCase());
  const cards = list.length
    ? list
    : (['saude', 'despacho', 'rede'].map((id) => ({ id, nome: id === 'saude' ? 'Saúde de Ativos' : id === 'rede' ? 'Rede' : 'Produção & Despacho', status: '—', ultimos: [] })) as Agente[]);

  const run = async () => {
    setRunning(true);
    setErro(null);
    setDiag(null);
    setShown(0);
    setInstant(false);
    setLastDone(false);
    try {
      const d = await api.post<Diagnostico>('/api/agentes/diagnostico', { equipamento_id: equip || null });
      setDiag(d);
      setShown(d.passos.length ? 1 : 0);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha no diagnóstico');
    } finally {
      setRunning(false);
    }
  };

  const total = diag?.passos.length ?? 0;
  const finished = !!diag && (total === 0 || (shown >= total && lastDone));
  const typingAgent = diag && shown > 0 && !finished ? agentKey(diag.passos[shown - 1].agente, known.length ? known : ['saude', 'despacho', 'rede']) : null;
  const acoes = useMemo(() => (diag ? [...diag.acoes].sort((a, b) => b.impacto_rs - a.impacto_rs) : []), [diag]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [shown, finished]);

  return (
    <div className="agents-page">
      <div className="agents-hero">
        <div>
          <div className="eyebrow" style={{ color: 'var(--cyan)' }}>Sistema multiagente · contexto OT · ET · IT · NEG</div>
          <div className="h-title" style={{ fontSize: 26, marginTop: 4 }}>Agentes de operação</div>
          <div className="muted" style={{ marginTop: 4, maxWidth: 680 }}>
            Três agentes especialistas consultam telemetria, engenharia e SAP, raciocinam em conjunto e propõem ações com impacto financeiro — a decisão crítica continua humana.
          </div>
        </div>
        <div className="glass" style={{ padding: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="eyebrow">Sintoma</span>
          <select
            value={equip}
            onChange={(e) => setEquip(e.target.value)}
            style={{ height: 36, background: 'var(--bg-deep)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '0 10px', fontFamily: 'var(--mono)' }}
            aria-label="Equipamento para diagnóstico"
          >
            {(opcoes.includes(equip) || !equip ? opcoes : [equip, ...opcoes]).map((id) => (
              <option key={id} value={id}>{id}</option>
            ))}
          </select>
          <button className="btn coral" style={{ height: 40, padding: '0 18px', fontSize: 14 }} onClick={run} disabled={running}>
            {running ? <span className="spinner" style={{ width: 16, height: 16, borderTopColor: '#fff' }} /> : <IconSpark size={16} />}
            Diagnóstico 360°
          </button>
        </div>
      </div>

      {agentes.error && !agentes.data && <div className="error-box" style={{ marginBottom: 12 }}>Status dos agentes indisponível: {agentes.error}</div>}

      <div className="agents-grid">
        {cards.map((a) => {
          const key = agentKey(a.id, known.length ? known : ['saude', 'despacho', 'rede']);
          const meta = AGENT_META[key] ?? FALLBACK_META;
          const busy = running || typingAgent === key || a.status === 'analisando';
          const [stLabel, stCor] = typingAgent === key ? STATUS.pensando : STATUS[a.status] ?? [a.status, '#9EB7BE'];
          const passos = diag ? diag.passos.map((p, i) => ({ ...p, i })).filter((p) => p.i < shown && agentKey(p.agente, known.length ? known : ['saude', 'despacho', 'rede']) === key) : [];
          return (
            <div key={a.id} className="agent-card glass">
              <div className="glow" style={{ background: meta.cor }} />
              <div className="agent-head">
                <div className={`agent-avatar ${busy ? 'busy' : ''}`} style={{ color: meta.cor, background: `${meta.cor}1f` }}>{meta.icon}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15.5 }}>{a.nome}</div>
                  <div className="dim" style={{ fontSize: 11.5 }}>{meta.papel}</div>
                </div>
                <span className={`chip ${stLabel === 'Alerta' ? 'pulse' : ''}`} style={{ color: stCor }}>
                  <span className="d" />
                  {stLabel}
                </span>
              </div>
              {!diag && (
                <div className="agent-feed">
                  {agentes.loading && !agentes.data && [0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 16 }} />)}
                  {a.ultimos.length === 0 && agentes.data && <div className="dim" style={{ fontSize: 12.5 }}>Sem eventos recentes.</div>}
                  {a.ultimos.slice(0, 4).map((u, i) => {
                    const ev = evText(u);
                    return (
                      <div key={i} className="feed-item">
                        {ev.ts && <span className="ts">{ev.ts}</span>}
                        {ev.severidade !== undefined && <span style={{ paddingTop: 5 }}><SevDot s={ev.severidade} size={7} /></span>}
                        <span>{ev.texto}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {diag && (
                <div className="agent-feed">
                  {passos.length === 0 && <div className="dim" style={{ fontSize: 12.5 }}>{finished ? 'Sem contribuições neste diagnóstico.' : 'Aguardando contexto dos demais agentes…'}</div>}
                  {passos.map((p) => (
                    <div key={p.i} className="thought" style={{ borderLeft: `2px solid ${meta.cor}` }}>
                      <span className="mono dim" style={{ fontSize: 10.5, marginRight: 6 }}>passo {p.i + 1}</span>
                      <Typewriter
                        text={p.texto}
                        instant={instant || p.i < shown - 1}
                        onDone={() => {
                          if (p.i === shown - 1) {
                            if (shown < total) setShown((s) => s + 1);
                            else setLastDone(true);
                          }
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {erro && <div className="error-box" style={{ marginTop: 14 }}>{erro}</div>}
      {!diag && !running && !erro && (
        <div className="glass" style={{ marginTop: 16, padding: '22px 24px', display: 'flex', alignItems: 'center', gap: 16 }}>
          <IconSpark size={22} style={{ color: 'var(--coral)' }} />
          <div>
            <div style={{ fontWeight: 600 }}>Peça um diagnóstico 360° a partir de um sintoma</div>
            <div className="muted" style={{ fontSize: 13 }}>
              Ex.: <b>TG-01</b> gerando abaixo do despacho — os agentes rastreiam a causa até a origem e priorizam ações por impacto em R$.
            </div>
          </div>
        </div>
      )}
      {diag && !finished && (
        <div style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'center' }} className="muted">
          <span className="spinner" style={{ width: 14, height: 14 }} /> Agentes colaborando · passo {Math.min(shown, total)} de {total}
          <button className="btn sm ghost" onClick={() => { setInstant(true); setShown(total); setLastDone(true); }}>
            Pular animação
          </button>
        </div>
      )}
      {diag && finished && (
        <>
          <div className="root-cause">
            <div className="eyebrow" style={{ color: 'var(--coral)' }}>Causa raiz identificada · {diag.run_id}</div>
            <div style={{ fontSize: 17, lineHeight: 1.5, marginTop: 8, fontWeight: 500 }}>{diag.causa_raiz}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 20 }}>
            <div className="h-title" style={{ fontSize: 18 }}>Ações recomendadas</div>
            <div className="muted" style={{ fontSize: 12.5 }}>
              Impacto total evitado: <b style={{ color: '#00B378' }}>{brl(acoes.reduce((s, a) => s + a.impacto_rs, 0))}</b> · ordenadas por impacto
            </div>
          </div>
          {acoes.length === 0 && <div className="dim" style={{ marginTop: 8 }}>Nenhuma ação proposta.</div>}
          <div className="actions-grid">
            {acoes.map((a, i) => (
              <ActionCard key={`${diag.run_id}-${a.id}`} a={a} rank={i} />
            ))}
          </div>
        </>
      )}
      <div ref={bottom} />
    </div>
  );
}
