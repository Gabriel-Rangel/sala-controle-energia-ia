import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { usePoll } from '../api/hooks';
import type { SimStatus } from '../api/types';
import { IconFlame, IconPause, IconPlay, IconReset } from './Icons';
import { num } from '../lib/format';

const FASES: Record<string, [string, string]> = {
  normal: ['Normal', '#00B378'],
  degradacao: ['Degradação', '#FFAB00'],
  alarme: ['Alarme', '#FE5F45'],
  critico: ['Crítico', '#FF3620'],
  pico: ['Pico · alarme', '#FE5F45'],
};

/** Controle compacto do cenário "onda de calor" + contador Zerobus. */
export function Simulator() {
  const { data, error, reload } = usePoll<SimStatus>('/api/simulador/status', 1000);
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState(0);
  const base = useRef({ v: 0, at: 0, rate: 0 });

  // contador de mensagens interpolado entre polls para "correr" suavemente
  useEffect(() => {
    if (!data) return;
    base.current = { v: data.mensagens_enviadas, at: performance.now(), rate: data.ativo ? data.taxa_msgs_s : 0 };
  }, [data]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const b = base.current;
      setMsgs(Math.round(b.v + ((performance.now() - b.at) / 1000) * b.rate));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const [armReset, setArmReset] = useState(false);
  useEffect(() => {
    if (!armReset) return;
    const t = window.setTimeout(() => setArmReset(false), 3000);
    return () => window.clearTimeout(t);
  }, [armReset]);

  const act = async (a: 'iniciar' | 'parar' | 'retomar' | 'reset') => {
    // reset exige um segundo clique em até 3 s (sem diálogo nativo durante a apresentação)
    if (a === 'reset' && !armReset) {
      setArmReset(true);
      return;
    }
    setArmReset(false);
    setBusy(true);
    try {
      await api.post(`/api/simulador/${a}`);
    } catch (e) {
      console.warn('Simulador:', e);
    } finally {
      setBusy(false);
      reload();
    }
  };

  const [fase, cor] = data ? FASES[data.fase] ?? [data.fase, '#9EB7BE'] : ['—', '#6E8E96'];
  const ativo = !!data?.ativo;
  // O botão principal controla o CENÁRIO (onda de calor); a telemetria liga sozinha quando o app é usado.
  const emCenario = !!(data as { cenario?: boolean } | null)?.cenario || (data?.fase ?? 'normal') !== 'normal';
  const tt = data ? `${Math.floor(data.t_seg / 60)}:${String(data.t_seg % 60).padStart(2, '0')}` : '';

  return (
    <div className="sim" title={error ? `Simulador indisponível: ${error}` : 'Cenário de onda de calor'}>
      <div>
        <div className="sim-label">Onda de calor {tt && <span className="mono">· {tt}</span>}</div>
        <div className="sim-phase" style={{ color: error ? '#6E8E96' : cor }}>{error && !data ? 'indisponível' : fase}</div>
      </div>
      <div className={`sim-rate ${ativo ? '' : 'off'}`}>
        <span className="dot" />
        <span>
          Zerobus · {ativo ? `${data?.taxa_msgs_s ?? 0} msg/s` : 'pausado'}
          <br />
          <span style={{ color: 'var(--text-3)', fontSize: 10.5 }}>{num(msgs)} mensagens</span>
        </span>
      </div>
      <div className="sim-btns">
        <button
          className={`icon-btn ${emCenario ? '' : 'primary'}`}
          disabled={busy || !data || emCenario}
          onClick={() => act('iniciar')}
          title={emCenario ? 'Onda de calor em andamento (use ↻ para voltar ao normal)' : 'Iniciar onda de calor'}
        >
          <IconFlame size={13} />
        </button>
        {ativo ? (
          <button className="icon-btn" disabled={busy || !data} onClick={() => act('parar')} title="Pausar Zerobus (telemetria)">
            <IconPause size={13} />
          </button>
        ) : (
          <button className="icon-btn" disabled={busy || !data} onClick={() => act('retomar')} title="Retomar Zerobus (telemetria)">
            <IconPlay size={13} />
          </button>
        )}
        <button
          className={`icon-btn ${armReset ? 'primary' : ''}`}
          disabled={busy || !data}
          onClick={() => act('reset')}
          title={armReset ? 'Clique novamente para confirmar o reinício' : 'Reiniciar cenário'}
        >
          <IconReset size={13} />
        </button>
      </div>
    </div>
  );
}
