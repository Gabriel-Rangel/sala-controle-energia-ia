import { useEffect, useId, useRef, useState } from 'react';
import { auto } from '../lib/format';

interface Props {
  pontos: { ts: string; valor: number }[];
  alarme: number | null;
  trip: number | null;
  unidade: string;
  height?: number;
  cor?: string;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.max(120, e[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Gráfico de tendência leve (SVG) com linhas de alarme/trip. */
export function TrendChart({ pontos, alarme, trip, unidade, height = 120, cor = '#00B4D8' }: Props) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const gid = useId().replace(/:/g, '');
  if (!pontos.length) {
    return (
      <div ref={ref} className="dim" style={{ height, display: 'grid', placeItems: 'center', fontSize: 12 }}>
        Sem pontos de tendência
      </div>
    );
  }
  const pad = { l: 34, r: 8, t: 8, b: 18 };
  const W = w - pad.l - pad.r;
  const H = height - pad.t - pad.b;
  const ts = pontos.map((p) => new Date(p.ts).getTime());
  const t0 = ts[0];
  const t1 = ts[ts.length - 1] || t0 + 1;
  const vals = pontos.map((p) => p.valor);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const span0 = hi - lo || Math.abs(hi) * 0.1 || 1;
  if (alarme != null && Math.abs(alarme - (lo + hi) / 2) < span0 * 4) {
    lo = Math.min(lo, alarme);
    hi = Math.max(hi, alarme);
  }
  if (trip != null && Math.abs(trip - (lo + hi) / 2) < (hi - lo || 1) * 1.6) {
    lo = Math.min(lo, trip);
    hi = Math.max(hi, trip);
  }
  const m = (hi - lo || 1) * 0.12;
  lo -= m;
  hi += m;
  const x = (t: number) => pad.l + ((t - t0) / (t1 - t0 || 1)) * W;
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * H;
  const d = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(ts[i]).toFixed(1)},${y(p.valor).toFixed(1)}`).join('');
  const area = `${d}L${x(t1).toFixed(1)},${pad.t + H}L${x(t0).toFixed(1)},${pad.t + H}Z`;
  const last = pontos[pontos.length - 1];
  const lowSide = alarme != null && trip != null && trip < alarme;
  const ticks = [lo + m, (lo + hi) / 2, hi - m];
  const mins = Math.round((t1 - t0) / 60000);

  const thr = (v: number | null, c: string, label: string) =>
    v != null && v >= lo && v <= hi ? (
      <g>
        <line x1={pad.l} x2={pad.l + W} y1={y(v)} y2={y(v)} stroke={c} strokeWidth={1} strokeDasharray="4 3" opacity={0.9} />
        <text x={pad.l + W - 2} y={y(v) - 3} fill={c} fontSize={9.5} textAnchor="end" fontWeight={600}>
          {label} {auto(v)}
        </text>
      </g>
    ) : null;

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg width={w} height={height} style={{ display: 'block' }}>
        <defs>
          <linearGradient id={`a${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={cor} stopOpacity={0.32} />
            <stop offset="1" stopColor={cor} stopOpacity={0} />
          </linearGradient>
        </defs>
        {alarme != null && alarme >= lo && alarme <= hi && (
          <rect
            x={pad.l}
            width={W}
            y={lowSide ? y(alarme) : pad.t}
            height={lowSide ? pad.t + H - y(alarme) : y(alarme) - pad.t}
            fill="#FE5F45"
            opacity={0.06}
          />
        )}
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={pad.l + W} y1={y(t)} y2={y(t)} stroke="rgba(158,183,190,0.09)" />
            <text x={pad.l - 6} y={y(t) + 3} fill="#6E8E96" fontSize={9.5} textAnchor="end">
              {auto(t)}
            </text>
          </g>
        ))}
        {thr(alarme, '#FFAB00', 'alarme')}
        {thr(trip, '#FF3620', 'trip')}
        <path d={area} fill={`url(#a${gid})`} />
        <path d={d} fill="none" stroke={cor} strokeWidth={1.7} strokeLinejoin="round" />
        <circle cx={x(t1)} cy={y(last.valor)} r={6} fill={cor} opacity={0.25} />
        <circle cx={x(t1)} cy={y(last.valor)} r={3} fill={cor} />
        <text x={pad.l} y={height - 4} fill="#6E8E96" fontSize={9.5}>
          −{mins} min
        </text>
        <text x={pad.l + W} y={height - 4} fill="#6E8E96" fontSize={9.5} textAnchor="end">
          agora · {unidade}
        </text>
      </svg>
    </div>
  );
}
