// Motor do "feed ao vivo" simulado (modo mock).
// Um único escalar de progressão p ∈ [0,1] representa a "onda de calor":
// enquanto o simulador está ativo, p sobe; cada tag interpola entre um valor
// saudável (p=0) e um valor degradado (p=1), com ruído determinístico + oscilações.

import equipamentosJson from './equipamentos.json';
import type { Equipamento, Severidade, Tag } from '../api/types';

const EQUIP = equipamentosJson as unknown as Record<string, Equipamento>;

const RATE = 1 / 420; // p por segundo com simulador ativo (~7 min até o pico, depois platô)

interface SimState {
  ativo: boolean;
  p: number;
  t_seg: number;
  msgs: number;
  last: number;
}

export const sim: SimState = {
  ativo: true,
  p: 0.34,
  t_seg: 84,
  msgs: 15230,
  last: Date.now(),
};

export function tick(): void {
  const now = Date.now();
  const dt = Math.min(5, (now - sim.last) / 1000);
  sim.last = now;
  if (sim.ativo) {
    sim.p = Math.min(1, sim.p + RATE * dt);
    sim.t_seg += dt;
    sim.msgs += taxa() * dt;
  }
}

export function taxa(): number {
  if (!sim.ativo) return 0;
  const t = Date.now() / 1000;
  return Math.round(180 + 9 * Math.sin(t / 3.1) + 5 * Math.sin(t / 1.3));
}

export function fase(): string {
  if (sim.p < 0.2) return 'normal';
  if (sim.p < 0.5) return 'degradacao';
  if (sim.p < 0.8) return 'alarme';
  return 'critico';
}

// ---------- modelo por tag ----------
interface TagModel {
  v0: number; // saudável
  v1: number; // degradado (p = 1)
  noise?: number; // amplitude relativa do ruído
  osc?: [number, number][]; // [amplitude absoluta, período s]
  oscGrow?: number; // multiplicador extra de oscilação com p
  digits?: number;
}

const MODELS: Record<string, TagModel> = {
  // C-201 — herói
  'ECOMP-SUL.C-201.VIB.MANCAL_LOA': { v0: 4.6, v1: 7.7, noise: 0.025, osc: [[0.12, 7]], digits: 2 },
  'ECOMP-SUL.C-201.TEMP.MANCAL_LOA': { v0: 84, v1: 104, noise: 0.004 },
  'ECOMP-SUL.C-201.VAZ.SELO_PRIMARIO': { v0: 2.1, v1: 4.2, noise: 0.02, digits: 2 },
  'ECOMP-SUL.C-201.TEMP.SAIDA_RESFRIADOR': { v0: 40, v1: 51, noise: 0.004 },
  'ECOMP-SUL.C-201.POS.ANTI_SURGE': { v0: 18, v1: 34, noise: 0.02 },
  'ECOMP-SUL.C-201.CORR.MOTOR': { v0: 598, v1: 642, noise: 0.004 },
  'ECOMP-SUL.C-201.VIB.MANCAL_LA': { v0: 2.8, v1: 3.4, noise: 0.03, digits: 2 },
  'ECOMP-SUL.C-201.DESL.AXIAL': { v0: 0.3, v1: 0.38, noise: 0.02, digits: 3 },
  'ECOMP-SUL.C-201.PRES.DESCARGA': { v0: 69.5, v1: 66.4, noise: 0.003 },
  // BCS-P07
  'CAMPO-SUL.BCS-P07.CORR.MOTOR': { v0: 47, v1: 53, noise: 0.006, osc: [[3.6, 13], [1.4, 4.7]], oscGrow: 0.9 },
  'CAMPO-SUL.BCS-P07.TEMP.MOTOR': { v0: 124, v1: 147, noise: 0.003 },
  'CAMPO-SUL.BCS-P07.VIB.SENSOR': { v0: 0.8, v1: 1.85, noise: 0.03, digits: 2 },
  'CAMPO-SUL.BCS-P07.FGL.INTAKE': { v0: 8, v1: 16.5, noise: 0.02 },
  'CAMPO-SUL.BCS-P07.PRES.INTAKE': { v0: 98, v1: 86, noise: 0.004 },
  // TG-01
  'UTE-ATL.TG-01.POT.ATIVA': { v0: 197, v1: 179.5, noise: 0.002, osc: [[0.6, 9]] },
  'UTE-ATL.TG-01.PRES.GAS_ENTRADA': { v0: 25.4, v1: 21.0, noise: 0.004, digits: 2 },
  'UTE-ATL.TG-01.TEMP.AR_ENTRADA': { v0: 29.5, v1: 38.5, noise: 0.004 },
  'UTE-ATL.TG-01.TEMP.EXAUSTAO': { v0: 590, v1: 612, noise: 0.002 },
  'UTE-ATL.TG-01.DIN.COMBUSTAO': { v0: 38, v1: 52, noise: 0.03 },
  // TR-07
  'SE-BARRA.TR-07.CARGA': { v0: 95.4, v1: 98.8, noise: 0.002 },
  'SE-BARRA.TR-07.TEMP.OLEO_TOPO': { v0: 82, v1: 93.5, noise: 0.003 },
  'SE-BARRA.TR-07.TEMP.OLEO_BASE': { v0: 58, v1: 70.5, noise: 0.003 },
  'SE-BARRA.TR-07.DGA.H2': { v0: 140, v1: 290, noise: 0.006 },
  'SE-BARRA.TR-07.DGA.C2H2': { v0: 1.3, v1: 4.9, noise: 0.01, digits: 2 },
  'SE-BARRA.TR-07.CORR.VENTILADORES': { v0: 19, v1: 27, noise: 0.01 },
  'SE-BARRA.TR-07.POS.TAP': { v0: 13, v1: 16, noise: 0, digits: 0 },
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function smoothNoise(seed: number, t: number): number {
  return (
    0.55 * Math.sin(t / 5.3 + seed * 40) + 0.3 * Math.sin(t / 2.1 + seed * 91) + 0.15 * Math.sin(t / 0.9 + seed * 13)
  );
}

const TAG_INDEX: Record<string, Tag> = {};
for (const e of Object.values(EQUIP)) for (const c of e.componentes) for (const t of c.tags) TAG_INDEX[t.tag_id] = t;

export function tagDef(tagId: string): Tag | undefined {
  return TAG_INDEX[tagId];
}

function ease(p: number) {
  return p * p * (3 - 2 * p) * 0.35 + p * 0.65;
}

export function valorTag(tagId: string, p: number, tSec: number, jitter = true): number {
  const def = TAG_INDEX[tagId];
  const m: TagModel = MODELS[tagId] ?? { v0: def?.valor ?? 0, v1: def?.valor ?? 0, noise: 0.006 };
  const seed = hash(tagId);
  const base = m.v0 + (m.v1 - m.v0) * ease(p);
  let v = base + Math.abs(base) * (m.noise ?? 0.005) * smoothNoise(seed, tSec);
  if (m.osc) {
    const g = 1 + (m.oscGrow ?? 0) * p;
    for (const [a, per] of m.osc) v += a * g * Math.sin((2 * Math.PI * tSec) / per + seed * 7);
  }
  if (jitter) v += Math.abs(base) * (m.noise ?? 0.005) * 0.3 * (Math.random() - 0.5);
  const d = m.digits ?? (Math.abs(v) >= 100 ? 1 : 2);
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

export function severidade(valor: number, alarme: number | null, trip: number | null): Severidade {
  if (alarme == null) return 0;
  const low = trip != null && trip < alarme;
  const band = Math.min(trip != null ? 0.35 * Math.abs(trip - alarme) : Infinity, 0.1 * Math.abs(alarme));
  if (low) {
    if (trip != null && valor <= trip) return 3;
    if (valor <= alarme) return 2;
    if (valor <= alarme + band) return 1;
    return 0;
  }
  if (trip != null && valor >= trip) return 3;
  if (valor >= alarme) return 2;
  if (valor >= alarme - band) return 1;
  return 0;
}

export interface EquipLive {
  tags: Record<string, { valor: number; severidade: Severidade }>;
  componentes: Record<string, Severidade>;
  severidade: Severidade;
  risco: number;
}

export function equipLive(id: string): EquipLive | null {
  const e = EQUIP[id];
  if (!e) return null;
  const t = Date.now() / 1000;
  const tags: EquipLive['tags'] = {};
  const componentes: EquipLive['componentes'] = {};
  let sev: Severidade = 0;
  for (const c of e.componentes) {
    let cs: Severidade = c.tags.length ? 0 : c.severidade;
    for (const tg of c.tags) {
      const valor = valorTag(tg.tag_id, sim.p, t);
      const s = severidade(valor, tg.limite_alarme, tg.limite_trip);
      tags[tg.tag_id] = { valor, severidade: s };
      if (s > cs) cs = s;
    }
    componentes[c.id] = cs;
    if (cs > sev) sev = cs;
  }
  const risco = Math.min(0.98, Math.round((e.risco * 0.75 + 0.3 * sim.p) * 100) / 100);
  return { tags, componentes, severidade: sev, risco };
}

export function equipamentoAtual(id: string): Equipamento | null {
  const e = EQUIP[id];
  if (!e) return null;
  const live = equipLive(id)!;
  return {
    ...e,
    severidade: live.severidade,
    risco: live.risco,
    componentes: e.componentes.map((c) => ({
      ...c,
      severidade: live.componentes[c.id] ?? c.severidade,
      tags: c.tags.map((tg) => ({ ...tg, ...(live.tags[tg.tag_id] ?? {}) })),
    })),
  };
}

export const HERO_IDS = Object.keys(EQUIP);
export { EQUIP };
