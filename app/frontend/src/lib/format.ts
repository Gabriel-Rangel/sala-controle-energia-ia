const nf = (d: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const cache: Record<number, Intl.NumberFormat> = {};
export function num(v: number | null | undefined, d = 0): string {
  if (v == null || Number.isNaN(v)) return '—';
  if (!cache[d]) cache[d] = nf(d);
  return cache[d].format(v);
}
/** casas decimais "inteligentes" para leituras de sensor */
export function auto(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—';
  const a = Math.abs(v);
  return num(v, a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 1 : 2);
}
export function brl(v: number): string {
  if (Math.abs(v) >= 1e6) return `R$ ${num(v / 1e6, 2)} mi`;
  if (Math.abs(v) >= 1e3) return `R$ ${num(v / 1e3, 0)} mil`;
  return `R$ ${num(v, 0)}`;
}
export function dataBR(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
}
export function hora(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
