// Tipos espelhando docs/CONTRACT.md — nomes de campos idênticos ao contrato.

export type Severidade = 0 | 1 | 2 | 3;
export type Dominio = 'OT' | 'ET' | 'IT' | 'NEG';
export type TipoInstalacao = 'CAMPO' | 'ECOMP' | 'UTE' | 'SUBESTACAO';
export type Segmento = 'Upstream' | 'Midstream' | 'Geração' | 'Distribuição';
export type ClasseEquipamento = 'BCS' | 'COMPRESSOR' | 'TURBINA_GAS' | 'TRANSFORMADOR' | string;

export interface Kpis {
  producao_boe_d: number;
  plano_boe_d: number;
  gas_entregue_mm3_d: number;
  mw_gerado: number;
  mw_despachado: number;
  pld_rs_mwh: number;
  carga_max_pct: number;
  ativos_em_alarme: number;
}

export interface Instalacao {
  id: string;
  nome: string;
  tipo: TipoInstalacao;
  segmento: Segmento | string;
  risco: number;
  severidade: Severidade;
  kpi: { label: string; valor: number; unidade: string };
  equipamentos: string[];
}

export interface Fluxo {
  origem: string;
  destino: string;
  tipo: 'gas' | 'energia';
}

export interface Overview {
  ts: string;
  kpis: Kpis;
  instalacoes: Instalacao[];
  fluxos: Fluxo[];
}

export interface Tag {
  tag_id: string;
  grandeza: string;
  unidade: string;
  valor: number;
  limite_alarme: number | null;
  limite_trip: number | null;
  severidade: Severidade;
}

export interface Componente {
  id: string;
  nome: string;
  posicao_3d: string;
  severidade: Severidade;
  tags: Tag[];
}

export interface Ordem {
  ordem_id: string;
  tipo: string;
  descricao: string;
  status: string;
  data_planejada: string;
  atrasada: boolean;
}

export interface DocumentoRef {
  documento_id: string;
  tipo: string;
  titulo: string;
}

export interface Equipamento {
  id: string;
  nome: string;
  classe: ClasseEquipamento;
  fabricante: string;
  modelo: string;
  instalacao_id: string;
  criticidade: string;
  severidade: Severidade;
  risco: number;
  componentes: Componente[];
  ordens: Ordem[];
  documentos: DocumentoRef[];
}

export interface Live {
  ts: string;
  tags: Record<string, { valor: number; severidade: Severidade }>;
  componentes: Record<string, Severidade>;
}

export interface Trend {
  tag_id: string;
  unidade: string;
  limite_alarme: number | null;
  limite_trip: number | null;
  pontos: { ts: string; valor: number }[];
}

export interface Estoque {
  centro: string;
  centro_nome: string;
  quantidade: number;
}

export interface Material {
  material_id: string;
  descricao: string;
  estoque: Estoque[];
}

export interface ComponenteContexto {
  ordens: Ordem[];
  materiais: Material[];
  documentos: { titulo: string; trecho: string; documento_id?: string; tipo?: string }[];
}

export interface GrafoNode {
  id: string;
  label: string;
  classe: string;
  dominio: Dominio;
  severidade?: Severidade;
  /** frase pt-BR para o painel de narrativa da cascata (opcional) */
  descricao?: string;
  // preenchidos pelo force-graph em runtime
  x?: number;
  y?: number;
  z?: number;
}

export interface GrafoLink {
  source: string | GrafoNode;
  target: string | GrafoNode;
  predicado: string;
}

export interface Grafo {
  nodes: GrafoNode[];
  links: GrafoLink[];
  caminho?: string[];
  /** sequências conectadas por arestas, animadas uma após a outra (só em /cascata) */
  ramos?: string[][];
}

export interface SimStatus {
  ativo: boolean;
  fase: string;
  t_seg: number;
  taxa_msgs_s: number;
  mensagens_enviadas: number;
}

export interface AgenteEvento {
  ts?: string;
  texto: string;
  severidade?: Severidade;
}

export interface Agente {
  id: string;
  nome: string;
  status: string;
  ultimos: (string | AgenteEvento)[];
}

export interface Acao {
  id: string;
  titulo: string;
  impacto_rs: number;
  risco: string;
  requer_aprovacao: boolean;
  /** opcionais (Frontend notes) */
  descricao?: string;
  agente?: string;
}

export interface Diagnostico {
  run_id: string;
  passos: { agente: string; texto: string }[];
  causa_raiz: string;
  acoes: Acao[];
}

export interface AprovacaoResp {
  ok: boolean;
  ordem_sap: string;
}

export interface GenieConfig {
  embed_url: string | null;
}

export interface AppConfig {
  ontobricks_url?: string | null;
}

export interface GeniePergunta {
  pergunta: string;
  conversation_id: string | null;
}

export interface GenieResposta {
  conversation_id: string;
  texto: string;
  sql?: string | null;
  colunas?: string[];
  linhas?: (string | number | null)[][];
  sugestoes?: string[];
}
