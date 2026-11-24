// Roteador de mocks: implementa todos os endpoints de docs/CONTRACT.md em memória.
import { ApiError } from '../api/client';
import type {
  Agente,
  ComponenteContexto,
  Diagnostico,
  Equipamento,
  GenieResposta,
  Grafo,
  GrafoLink,
  Instalacao,
  Live,
  Overview,
  Severidade,
  SimStatus,
  Trend,
} from '../api/types';
import overviewJson from './overview.json';
import contextoJson from './contexto.json';
import grafoJson from './grafo.json';
import agentesJson from './agentes.json';
import diagnosticoJson from './diagnostico.json';
import genieJson from './genie.json';
import { EQUIP, equipLive, equipamentoAtual, fase, sim, tagDef, taxa, tick, valorTag } from './sim';

type Secundario = [string, string, string, number, number];
const OV = overviewJson as unknown as {
  instalacoes: Instalacao[];
  fluxos: Overview['fluxos'];
  secundarios: Record<string, Secundario>;
};
const CTX = contextoJson as unknown as Record<
  string,
  { ordens: string[]; materiais: ComponenteContexto['materiais']; documentos: ComponenteContexto['documentos'] }
>;
const GRAFO = grafoJson as unknown as Required<Pick<Grafo, 'nodes' | 'links' | 'caminho' | 'ramos'>>;
const DIAG = diagnosticoJson as unknown as Record<string, Diagnostico>;

let nextOrdem = 4000188;
const aprovadas: Record<string, string> = {};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (ms = Date.now()) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

function noise(seed: number, amp: number) {
  const t = Date.now() / 1000;
  return amp * (Math.sin(t / 4.7 + seed) * 0.7 + Math.sin(t / 1.9 + seed * 3) * 0.3);
}

function overview(): Overview {
  const c201 = equipLive('C-201')!;
  const tg01 = equipLive('TG-01')!;
  const tr07 = equipLive('TR-07')!;
  const bcs = equipLive('BCS-P07')!;
  const p = sim.p;
  const prodNorte = 28650 + noise(1, 140);
  const prodSul = 31900 - 1900 * p + noise(2, 160);
  const prodLeste = 32460 + noise(3, 150);
  const vazSul = 2.68 - 0.42 * p + noise(4, 0.015);
  const vazNorte = 1.62 + noise(5, 0.01);
  const mw = tg01.tags['UTE-ATL.TG-01.POT.ATIVA'].valor;
  const carga = tr07.tags['SE-BARRA.TR-07.CARGA'].valor;

  const live: Record<string, { sev: Severidade; risco: number; valor: number }> = {
    'CAMPO-NORTE': { sev: 0, risco: 0.21, valor: Math.round(prodNorte) },
    'CAMPO-SUL': { sev: bcs.severidade, risco: bcs.risco, valor: Math.round(prodSul) },
    'CAMPO-LESTE': { sev: 0, risco: 0.28, valor: Math.round(prodLeste) },
    'ECOMP-NORTE': { sev: 0, risco: 0.24, valor: round(vazNorte, 2) },
    'ECOMP-SUL': { sev: c201.severidade, risco: c201.risco, valor: round(vazSul, 2) },
    'UTE-ATL': { sev: tg01.severidade, risco: tg01.risco, valor: round(mw, 1) },
    'SE-BARRA': { sev: tr07.severidade, risco: tr07.risco, valor: round(carga, 1) },
    'SE-CENTRO': { sev: 0, risco: 0.33, valor: round(80.6 + 3 * p + noise(6, 0.4), 1) },
    'SE-NITEROI': { sev: 0, risco: 0.29, valor: round(75.8 + 2 * p + noise(7, 0.4), 1) },
    'SE-LAGOS': { sev: 1, risco: 0.41, valor: round(87.9 + 2.5 * p + noise(8, 0.4), 1) },
  };
  const instalacoes = OV.instalacoes.map((i) => {
    const l = live[i.id];
    return l ? { ...i, severidade: l.sev, risco: round(l.risco, 2), kpi: { ...i.kpi, valor: l.valor } } : i;
  });
  const sevs = [c201.severidade, tg01.severidade, tr07.severidade, bcs.severidade];
  return {
    ts: iso(),
    kpis: {
      producao_boe_d: Math.round(prodNorte + prodSul + prodLeste),
      plano_boe_d: 95000,
      gas_entregue_mm3_d: round(vazSul + vazNorte, 2),
      mw_gerado: round(mw, 1),
      mw_despachado: 198,
      pld_rs_mwh: round(640 + 112 * p + noise(9, 1.5), 1),
      carga_max_pct: round(carga, 1),
      ativos_em_alarme: sevs.filter((s) => s >= 2).length,
    },
    instalacoes,
    fluxos: OV.fluxos,
  };
}

function equipamento(id: string): Equipamento {
  const e = equipamentoAtual(id);
  if (e) return e;
  const s = OV.secundarios[id];
  if (!s) throw new ApiError(404, `Equipamento ${id} não encontrado`);
  return {
    id,
    nome: s[0],
    classe: s[1],
    fabricante: '—',
    modelo: '—',
    instalacao_id: s[2],
    criticidade: 'B',
    severidade: s[3] as Severidade,
    risco: s[4],
    componentes: [],
    ordens: [],
    documentos: [],
  };
}

function live(id: string): Live {
  const l = equipLive(id);
  if (!l) throw new ApiError(404, `Sem telemetria para ${id}`);
  return { ts: iso(), tags: l.tags, componentes: l.componentes };
}

function trend(tagId: string, min: number): Trend {
  const def = tagDef(tagId);
  if (!def) throw new ApiError(404, `Tag ${tagId} não encontrada`);
  const now = Date.now();
  const n = Math.max(20, Math.min(240, Math.round(min * 2)));
  const step = (min * 60 * 1000) / n;
  const pontos = [];
  for (let i = n; i >= 0; i--) {
    const ts = now - i * step;
    const dtSec = (now - ts) / 1000;
    // A degradação vem se acumulando há horas: p histórico decai exponencialmente
    const pHist = sim.p * Math.exp(-dtSec / 1800);
    pontos.push({ ts: iso(ts), valor: valorTag(tagId, pHist, ts / 1000, false) });
  }
  return { tag_id: tagId, unidade: def.unidade, limite_alarme: def.limite_alarme, limite_trip: def.limite_trip, pontos };
}

function contexto(componenteId: string): ComponenteContexto {
  const eqId = componenteId.split('.')[0];
  const e = EQUIP[eqId];
  if (!e || !e.componentes.find((c) => c.id === componenteId))
    throw new ApiError(404, `Componente ${componenteId} não encontrado`);
  const c = CTX[componenteId];
  if (!c) return { ordens: [], materiais: [], documentos: [] };
  return {
    ordens: e.ordens.filter((o) => c.ordens.includes(o.ordem_id)),
    materiais: c.materiais,
    documentos: c.documentos,
  };
}

function linkEnds(l: GrafoLink): [string, string] {
  const s = typeof l.source === 'string' ? l.source : l.source.id;
  const t = typeof l.target === 'string' ? l.target : l.target.id;
  return [s, t];
}

function liveSev(nodeId: string): Severidade | undefined {
  // severidade atual de equipamentos/tags heróis
  if (EQUIP[nodeId]) return equipLive(nodeId)!.severidade;
  const eq = nodeId.split('.')[1];
  if (eq && EQUIP[eq]) {
    const l = equipLive(eq)!;
    if (l.tags[nodeId]) return l.tags[nodeId].severidade;
  }
  const eq0 = nodeId.split('.')[0];
  if (EQUIP[eq0]) {
    const l = equipLive(eq0)!;
    if (l.componentes[nodeId] !== undefined) return l.componentes[nodeId];
  }
  return undefined;
}

function withLiveSev(nodes: Grafo['nodes']) {
  return nodes.map((n) => {
    if (n.dominio !== 'OT') return { ...n };
    const s = liveSev(n.id);
    return s === undefined ? { ...n } : { ...n, severidade: s };
  });
}

function subgrafo(foco: string, hops: number): Grafo {
  if (!GRAFO.nodes.find((n) => n.id === foco)) throw new ApiError(404, `Nó ${foco} não encontrado no grafo`);
  const adj = new Map<string, Set<string>>();
  for (const l of GRAFO.links) {
    const [s, t] = linkEnds(l);
    if (!adj.has(s)) adj.set(s, new Set());
    if (!adj.has(t)) adj.set(t, new Set());
    adj.get(s)!.add(t);
    adj.get(t)!.add(s);
  }
  const seen = new Set([foco]);
  let frontier = [foco];
  for (let h = 0; h < hops; h++) {
    const next: string[] = [];
    for (const f of frontier) for (const nb of adj.get(f) ?? []) if (!seen.has(nb)) (seen.add(nb), next.push(nb));
    frontier = next;
  }
  const nodes = withLiveSev(GRAFO.nodes.filter((n) => seen.has(n.id)));
  const links = GRAFO.links
    .filter((l) => {
      const [s, t] = linkEnds(l);
      return seen.has(s) && seen.has(t);
    })
    .map((l) => ({ ...l }));
  return { nodes, links };
}

function cascata(origem: string): Grafo {
  const path = GRAFO.caminho;
  const idx = path.indexOf(origem);
  if (idx < 0) throw new ApiError(404, `Sem cascata de impacto a partir de ${origem}`);
  const ids = new Set(path);
  // inclui vizinhos diretos dos nós do caminho para dar contexto
  for (const l of GRAFO.links) {
    const [s, t] = linkEnds(l);
    if (path.includes(s) && !ids.has(t) && ids.size < 52) ids.add(t);
    if (path.includes(t) && !ids.has(s) && ids.size < 52) ids.add(s);
  }
  const nodes = withLiveSev(GRAFO.nodes.filter((n) => ids.has(n.id)));
  const links = GRAFO.links
    .filter((l) => {
      const [s, t] = linkEnds(l);
      return ids.has(s) && ids.has(t);
    })
    .map((l) => ({ ...l }));
  return { nodes, links, caminho: path, ramos: GRAFO.ramos };
}

function hhmm(offsetMin: number) {
  const d = new Date(Date.now() - offsetMin * 60000);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function agentes(): Agente[] {
  const base = agentesJson as unknown as Agente[];
  const t = Math.floor(Date.now() / 7000);
  const tr = equipLive('TR-07')!;
  const c2 = equipLive('C-201')!;
  return base.map((a) => {
    let status = a.status;
    if (a.id === 'saude') status = c2.severidade >= 2 ? 'alerta' : 'monitorando';
    if (a.id === 'despacho') status = t % 3 === 0 ? 'monitorando' : 'analisando';
    if (a.id === 'rede') status = tr.severidade >= 2 ? 'alerta' : 'monitorando';
    const ultimos = a.ultimos.map((u, i) => (typeof u === 'string' ? u : { ...u, ts: hhmm(1 + i * 4) }));
    return { ...a, status, ultimos };
  });
}

function q(path: string): [string, URLSearchParams] {
  const [p, qs] = path.split('?');
  return [p, new URLSearchParams(qs ?? '')];
}

export async function handle<T>(method: string, fullPath: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  await sleep(70 + Math.random() * 160);
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
  tick();
  const [path, params] = q(fullPath);
  const seg = path.replace(/^\/api\/?/, '').split('/').map(decodeURIComponent);
  const r = (v: unknown) => v as T;

  if (method === 'GET') {
    if (seg[0] === 'overview') return r(overview());
    if (seg[0] === 'equipamentos' && seg[1]) return r(equipamento(seg[1]));
    if (seg[0] === 'live' && seg[1]) return r(live(seg[1]));
    if (seg[0] === 'tags' && seg[1] && seg[2] === 'trend') return r(trend(seg[1], Number(params.get('min') ?? 60)));
    if (seg[0] === 'componentes' && seg[1] && seg[2] === 'contexto') return r(contexto(seg[1]));
    if (seg[0] === 'grafo' && seg[1] === 'cascata') return r(cascata(params.get('origem') || 'C-201'));
    if (seg[0] === 'grafo') return r(subgrafo(params.get('foco') || 'C-201', Math.max(1, Math.min(3, Number(params.get('hops') ?? 2)))));
    if (seg[0] === 'simulador' && seg[1] === 'status') return r(status());
    if (seg[0] === 'agentes') return r(agentes());
    if (seg[0] === 'padroes') return r({ origem: 'C-201', sintoma: 'TG-01', gemeo: 'C-201' });
    if (seg[0] === 'genie' && seg[1] === 'config') return r({ embed_url: null });
    if (seg[0] === 'config')
      return r({ ontobricks_url: '' });
  }
  if (method === 'POST') {
    if (seg[0] === 'simulador') {
      if (seg[1] === 'iniciar') sim.ativo = true;
      else if (seg[1] === 'parar' || seg[1] === 'retomar') sim.ativo = seg[1] === 'retomar';
      else if (seg[1] === 'reset') {
        sim.ativo = false;
        sim.p = 0;
        sim.t_seg = 0;
        sim.msgs = 0;
      } else throw new ApiError(404, 'Ação do simulador desconhecida');
      return r(status());
    }
    if (seg[0] === 'agentes' && seg[1] === 'diagnostico') {
      await sleep(900);
      const eq = (body as { equipamento_id?: string })?.equipamento_id ?? 'TG-01';
      const d = DIAG[eq] ?? DIAG.default;
      return r({ ...d, run_id: `diag-${eq}-${Date.now().toString(36)}` });
    }
    if (seg[0] === 'genie' && seg[1] === 'perguntar') {
      const b = (body ?? {}) as { pergunta?: string; conversation_id?: string | null };
      const pergunta = (b.pergunta ?? '').trim();
      if (!pergunta) throw new ApiError(422, 'Pergunta vazia');
      await sleep(2600 + Math.random() * 1800);
      return r(genie(pergunta, b.conversation_id ?? null));
    }
    if (seg[0] === 'acoes' && seg[1] && seg[2] === 'aprovar') {
      await sleep(600);
      if (!aprovadas[seg[1]]) aprovadas[seg[1]] = String(nextOrdem++);
      return r({ ok: true, ordem_sap: aprovadas[seg[1]] });
    }
  }
  throw new ApiError(404, `Mock sem rota para ${method} ${path}`);
}

type GenieMock = { chaves: string[]; texto: string; sql: string | null; colunas: string[]; linhas: (string | number)[][]; sugestoes: string[] };
function genie(pergunta: string, conv: string | null): GenieResposta {
  const q = pergunta.toLowerCase();
  const all = genieJson as unknown as GenieMock[];
  const hit = all.find((g) => g.chaves.some((k) => q.includes(k)));
  const conversation_id = conv ?? `conv-${Date.now().toString(36)}`;
  if (hit) return { conversation_id, texto: hit.texto, sql: hit.sql, colunas: hit.colunas, linhas: hit.linhas, sugestoes: hit.sugestoes };
  const tr = equipLive('TR-07')!;
  const c2 = equipLive('C-201')!;
  const tg = equipLive('TG-01')!;
  return {
    conversation_id,
    texto: `Encontrei a situação atual dos ativos críticos relacionados à sua pergunta. No momento, ${[c2, tg, tr].filter((x) => x.severidade >= 2).length} dos 4 ativos heróis estão em alarme.`,
    sql: "SELECT equipamento_id AS equipamento, severidade, ROUND(risco * 100) AS risco_pct\nFROM atlantica.ouro.status_ativos\nWHERE criticidade = 'A'\nORDER BY risco_pct DESC",
    colunas: ['equipamento', 'risco_pct'],
    linhas: [
      ['C-201', Math.round(c2.risco * 100)],
      ['TR-07', Math.round(tr.risco * 100)],
      ['TG-01', Math.round(tg.risco * 100)],
      ['BCS-P07', Math.round(equipLive('BCS-P07')!.risco * 100)],
    ],
    sugestoes: ['Quais ativos críticos têm alarme ativo e OS atrasada no SAP?', 'Resumo da operação em 3 linhas'],
  };
}

function status(): SimStatus {
  return {
    ativo: sim.ativo,
    fase: fase(),
    t_seg: Math.round(sim.t_seg),
    taxa_msgs_s: taxa(),
    mensagens_enviadas: Math.round(sim.msgs),
  };
}

