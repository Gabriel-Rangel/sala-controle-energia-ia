import { sevCor, sevNome } from '../theme';

export function SevChip({ s, label }: { s: number; label?: string }) {
  return (
    <span className={`chip ${s >= 2 ? 'pulse' : ''}`} style={{ color: sevCor(s), background: `${sevCor(s)}14` }}>
      <span className="d" />
      {label ?? sevNome(s)}
    </span>
  );
}

export function SevDot({ s, size = 9 }: { s: number; size?: number }) {
  return (
    <span
      className={`sev-dot ${s >= 2 ? 'pulse' : ''}`}
      style={{ background: sevCor(s), width: size, height: size, boxShadow: `0 0 8px ${sevCor(s)}` }}
    />
  );
}

export function RiskBar({ v }: { v: number }) {
  const c = v >= 0.7 ? '#FE5F45' : v >= 0.45 ? '#FFAB00' : '#00B378';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 5, background: 'rgba(255,255,255,0.07)', borderRadius: 4, overflow: 'hidden' }}>
        <div style={{ width: `${Math.round(v * 100)}%`, height: '100%', background: c, boxShadow: `0 0 10px ${c}`, transition: 'width .6s' }} />
      </div>
      <span className="mono" style={{ fontSize: 12, color: c, minWidth: 34, textAlign: 'right' }}>{Math.round(v * 100)}%</span>
    </div>
  );
}
