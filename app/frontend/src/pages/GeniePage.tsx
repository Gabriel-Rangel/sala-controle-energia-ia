import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { usePoll } from '../api/hooks';
import type { GenieConfig, GenieResposta } from '../api/types';
import { IconGenie, IconSpark } from '../components/Icons';
import { num } from '../lib/format';

/** Markdown mínimo do Genie: **negrito** e `código`. */
function renderMd(t?: string) {
  if (!t) return null;
  return t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
    p.startsWith('**') ? <strong key={i} style={{ color: '#FFFFFF' }}>{p.slice(2, -2)}</strong>
      : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : <span key={i}>{p}</span>);
}

const STARTERS = [
  'Quais ativos críticos têm alarme ativo e OS atrasada no SAP?',
  'Qual a produção diferida por campo nos últimos 7 dias?',
  'Quanto a UTE gerou abaixo do despacho hoje e qual o impacto ao PLD?',
  'Resumo da operação em 3 linhas',
];

const THINK = ['Entendendo a pergunta', 'Gerando SQL', 'Consultando dados'];

interface Msg {
  id: number;
  role: 'user' | 'genie';
  texto?: string;
  resp?: GenieResposta;
  erro?: string;
  pergunta?: string;
}

const isNum = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)));
const toNum = (v: unknown) => (typeof v === 'number' ? v : Number(v));

function fmtCell(v: string | number | null) {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return num(v, Number.isInteger(v) ? 0 : 1);
  return v;
}

function Thinking() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((v) => Math.min(THINK.length - 1, v + 1)), 1500);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="genie-bubble genie" style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
      {THINK.map((s, k) => (
        <span key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, color: k < i ? '#00B378' : k === i ? 'var(--text)' : 'var(--text-3)', fontSize: 13 }}>
          {k < i ? '✓' : k === i ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <span style={{ width: 13, display: 'inline-block', textAlign: 'center' }}>·</span>}
          {s}
          {k < THINK.length - 1 && <span className="dim" style={{ marginLeft: 10 }}>→</span>}
        </span>
      ))}
    </div>
  );
}

function AutoChart({ colunas, linhas }: { colunas: string[]; linhas: (string | number | null)[][] }) {
  if (colunas.length !== 2 || linhas.length < 2 || !linhas.every((l) => isNum(l[1]))) return null;
  const labels = linhas.map((l) => String(l[0] ?? ''));
  const vals = linhas.map((l) => toNum(l[1]));
  const max = Math.max(...vals, 0) || 1;
  const timeLike = labels.every((s) => /^\d{1,2}(:\d{2})?h?$|^\d{4}-\d{2}-\d{2}/.test(s));
  const W = 760;
  const H = 200;
  const pad = { l: 46, r: 26, t: 16, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  return (
    <div style={{ marginTop: 12, background: 'rgba(7,21,25,0.5)', border: '1px solid var(--line-soft)', borderRadius: 10, padding: '10px 12px' }}>
      <div className="eyebrow" style={{ marginBottom: 6 }}>{colunas[1].replace(/_/g, ' ')} por {colunas[0].replace(/_/g, ' ')}</div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', maxWidth: 760, maxHeight: 220 }}>
        <defs>
          <linearGradient id="genie-a" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#00B4D8" stopOpacity={0.35} />
            <stop offset="1" stopColor="#00B4D8" stopOpacity={0} />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="rgba(158,183,190,0.1)" />
            <text x={pad.l - 8} y={y(t) + 4} fontSize={11} fill="#6E8E96" textAnchor="end">{num(t, t < 10 ? 1 : 0)}</text>
          </g>
        ))}
        {timeLike ? (
          (() => {
            const x = (i: number) => pad.l + (i / (vals.length - 1)) * iw;
            const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
            return (
              <g>
                <path d={`${d}L${x(vals.length - 1)},${pad.t + ih}L${pad.l},${pad.t + ih}Z`} fill="url(#genie-a)" />
                <path d={d} fill="none" stroke="#00B4D8" strokeWidth={2.2} />
                {vals.map((v, i) => (
                  <g key={i}>
                    <circle cx={x(i)} cy={y(v)} r={3.5} fill="#00B4D8" />
                    <text x={x(i)} y={H - 8} fontSize={11} fill="#9EB7BE" textAnchor="middle">{labels[i]}</text>
                  </g>
                ))}
              </g>
            );
          })()
        ) : (
          vals.map((v, i) => {
            const bw = (iw / vals.length) * 0.56;
            const cx = pad.l + (iw / vals.length) * (i + 0.5);
            const top = i === 0;
            return (
              <g key={i}>
                <rect x={cx - bw / 2} y={y(v)} width={bw} height={pad.t + ih - y(v)} rx={4} fill={top ? '#FE5F45' : '#00B4D8'} opacity={top ? 0.95 : 0.75} />
                <text x={cx} y={y(v) - 6} fontSize={12} fill="#E8F1F2" textAnchor="middle" fontWeight={600}>{num(v, Number.isInteger(v) ? 0 : 1)}</text>
                <text x={cx} y={H - 8} fontSize={11.5} fill="#9EB7BE" textAnchor="middle">{labels[i]}</text>
              </g>
            );
          })
        )}
      </svg>
    </div>
  );
}

function Answer({ r, onAsk }: { r: GenieResposta; onAsk: (q: string) => void }) {
  const [sqlOpen, setSqlOpen] = useState(false);
  const cols = r.colunas ?? [];
  const rows = r.linhas ?? [];
  return (
    <div className="genie-bubble genie">
      <div style={{ whiteSpace: 'pre-line', fontSize: 14.5, lineHeight: 1.6 }}>{renderMd(r.texto)}</div>
      {r.sql && (
        <div style={{ marginTop: 12 }}>
          <button className="btn sm ghost" onClick={() => setSqlOpen((v) => !v)} aria-expanded={sqlOpen}>
            {sqlOpen ? '▾' : '▸'} SQL gerado
          </button>
          {sqlOpen && (
            <pre className="mono" style={{ marginTop: 8, padding: '12px 14px', background: '#071519', border: '1px solid var(--line-soft)', borderRadius: 8, fontSize: 12, lineHeight: 1.55, color: '#bfe9f2', overflowX: 'auto', whiteSpace: 'pre' }}>
              {r.sql}
            </pre>
          )}
        </div>
      )}
      {cols.length > 0 && rows.length > 0 && (
        <div style={{ marginTop: 12, overflow: 'auto', maxHeight: 240, border: '1px solid var(--line-soft)', borderRadius: 10 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                {cols.map((c, i) => (
                  <th key={c} style={{ textAlign: isNum(rows[0]?.[i]) ? 'right' : 'left', padding: '9px 12px', background: 'rgba(0,180,216,0.08)', color: 'var(--text-2)', fontWeight: 600, fontSize: 11.5, letterSpacing: '0.06em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                    {c.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((l, ri) => (
                <tr key={ri} style={{ borderTop: '1px solid var(--line-soft)' }}>
                  {l.map((v, ci) => (
                    <td key={ci} className={isNum(v) ? 'num' : ''} style={{ padding: '8px 12px', textAlign: isNum(v) ? 'right' : 'left', fontFamily: ci === 0 ? 'var(--mono)' : undefined }}>
                      {fmtCell(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AutoChart colunas={cols} linhas={rows} />
      {!!r.sugestoes?.length && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {r.sugestoes.map((s) => (
            <button key={s} className="btn sm" onClick={() => onAsk(s)} style={{ fontWeight: 500 }}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function GeniePage() {
  const cfg = usePoll<GenieConfig>('/api/genie/config', 0);
  const [mode, setMode] = useState<'chat' | 'embed'>('chat');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [conv, setConv] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(1);
  const embed = cfg.data?.embed_url;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs, busy]);

  const ask = async (q: string) => {
    const pergunta = q.trim();
    if (!pergunta || busy) return;
    setInput('');
    setMsgs((m) => [...m, { id: idRef.current++, role: 'user', texto: pergunta }]);
    setBusy(true);
    try {
      const r = await api.post<GenieResposta>('/api/genie/perguntar', { pergunta, conversation_id: conv });
      setConv(r.conversation_id || conv);
      setMsgs((m) => [...m, { id: idRef.current++, role: 'genie', resp: r }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: idRef.current++, role: 'genie', erro: e instanceof Error ? e.message : 'Falha ao consultar o Genie', pergunta }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="genie-page">
      <div className="glass" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'rgba(0,180,216,0.12)', color: 'var(--cyan)' }}>
          <IconGenie size={22} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>Genie · Dados da operação Atlântica</div>
          <div className="muted" style={{ fontSize: 12.5 }}>Pergunte em português — o Genie gera o SQL sobre as tabelas governadas no Unity Catalog e responde com os dados.</div>
        </div>
        {embed && (
          <div style={{ display: 'flex', gap: 4 }}>
            <button className={`btn sm ${mode === 'chat' ? 'on' : ''}`} onClick={() => setMode('chat')}>Chat</button>
            <button className={`btn sm ${mode === 'embed' ? 'on' : ''}`} onClick={() => setMode('embed')}>Espaço Genie</button>
          </div>
        )}
        {mode === 'chat' && msgs.length > 0 && (
          <button
            className="btn sm ghost"
            onClick={() => {
              setMsgs([]);
              setConv(null);
            }}
          >
            Nova conversa
          </button>
        )}
      </div>

      {mode === 'embed' && embed ? (
        <div className="genie-frame">
          <iframe src={embed} title="Genie" allow="clipboard-write" />
        </div>
      ) : (
        <>
          <div className="genie-chat">
            <div className="genie-col">
              {msgs.length === 0 && (
                <div style={{ textAlign: 'center', padding: '7vh 0 3vh' }}>
                  <div style={{ display: 'inline-grid', placeItems: 'center', width: 64, height: 64, borderRadius: 18, background: 'rgba(0,180,216,0.12)', color: 'var(--cyan)', marginBottom: 16 }}>
                    <IconGenie size={34} />
                  </div>
                  <div className="h-title" style={{ fontSize: 24 }}>O que você quer saber sobre a operação?</div>
                  <div className="muted" style={{ marginTop: 6 }}>Produção, gás, despacho, manutenção SAP e rede elétrica — tudo em uma conversa.</div>
                  <div className="genie-starters">
                    {STARTERS.map((s) => (
                      <button key={s} className="genie-starter glass" onClick={() => ask(s)}>
                        <IconSpark size={15} style={{ color: 'var(--coral)', flex: 'none' }} />
                        <span>{s}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map((m) =>
                m.role === 'user' ? (
                  <div key={m.id} className="genie-bubble user">{m.texto}</div>
                ) : m.resp ? (
                  <Answer key={m.id} r={m.resp} onAsk={ask} />
                ) : (
                  <div key={m.id} className="genie-bubble genie">
                    <div className="error-box">O Genie não conseguiu responder agora: {m.erro}</div>
                    {m.pergunta && (
                      <button className="btn sm" style={{ marginTop: 10 }} onClick={() => ask(m.pergunta!)}>
                        Tentar novamente
                      </button>
                    )}
                  </div>
                ),
              )}
              {busy && <Thinking />}
              <div ref={endRef} />
            </div>
          </div>
          <form
            className="genie-input glass"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Pergunte aos dados… ex.: qual compressor tem maior risco hoje?" disabled={busy} aria-label="Pergunta para o Genie" />
            <button className="btn coral" type="submit" disabled={busy || !input.trim()}>
              {busy ? <span className="spinner" style={{ width: 14, height: 14, borderTopColor: '#fff' }} /> : 'Perguntar'}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
