import type { Dominio, Severidade } from './api/types';

export const C = {
  bg: '#0B2026',
  bgDeep: '#071519',
  panel: '#122E36',
  panel2: '#16353E',
  line: '#24505B',
  text: '#E8F1F2',
  text2: '#9EB7BE',
  text3: '#6E8E96',
  coral: '#FE5F45',
  critico: '#FF3620',
  cyan: '#00B4D8',
  amber: '#FFAB00',
  violet: '#7B61FF',
  green: '#00B378',
};

export const DOMINIO_COR: Record<Dominio, string> = {
  OT: '#00B4D8',
  ET: '#FFAB00',
  IT: '#7B61FF',
  NEG: '#00B378',
};

export const DOMINIO_NOME: Record<Dominio, string> = {
  OT: 'OT · Operação',
  ET: 'ET · Engenharia',
  IT: 'IT · Corporativo/SAP',
  NEG: 'NEG · Negócio',
};

export const SEV_COR: Record<Severidade, string> = {
  0: '#00B378',
  1: '#FFAB00',
  2: '#FE5F45',
  3: '#FF3620',
};

export const SEV_NOME: Record<Severidade, string> = {
  0: 'Normal',
  1: 'Atenção',
  2: 'Alarme',
  3: 'Trip / crítico',
};

export function sevCor(s: number | undefined | null): string {
  const k = Math.max(0, Math.min(3, Math.round(s ?? 0))) as Severidade;
  return SEV_COR[k];
}

export function sevNome(s: number | undefined | null): string {
  const k = Math.max(0, Math.min(3, Math.round(s ?? 0))) as Severidade;
  return SEV_NOME[k];
}

export const HERO_IDS = ['BCS-P07', 'C-201', 'TG-01', 'TR-07'] as const;
export type HeroId = (typeof HERO_IDS)[number];
export const isHero = (id: string): id is HeroId => (HERO_IDS as readonly string[]).includes(id);
