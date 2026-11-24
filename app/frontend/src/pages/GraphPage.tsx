import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D, { type ForceGraphMethods } from 'react-force-graph-3d';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { api, ApiError } from '../api/client';
import { usePoll } from '../api/hooks';
import { usePadroes } from '../api/padroes';
import type { AppConfig, Dominio, Grafo, GrafoLink, GrafoNode } from '../api/types';
import { DOMINIO_COR, DOMINIO_NOME, sevCor } from '../theme';
import { IconExternal, IconPlay, IconReset, IconSearch, IconSpark } from '../components/Icons';
import { navigate } from '../lib/router';

// ---------------------------------------------------------------------------
type GNode = GrafoNode & { __obj?: NodeVisual };
type GLink = GrafoLink & { cascata?: boolean; ordem?: number };

interface NodeVisual {
  group: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  ring?: THREE.Sprite;
  label: THREE.Sprite;
  size: number;
}

const SIZE: Record<string, number> = {
  Instalacao: 7,
  Equipamento: 6,
  Componente: 4.2,
  Tag: 3.2,
  Documento: 3.6,
  OrdemServico: 4.4,
  NotaManutencao: 3.4,
  Material: 3.8,
  Estoque: 3.2,
  CentroLogistico: 4.6,
  ContratoGas: 4.2,
  Despacho: 4.8,
  ClienteCritico: 5,
};

const CLASSE_NOME: Record<string, string> = {
  Instalacao: 'Instalação',
  Equipamento: 'Equipamento',
  Componente: 'Componente',
  Tag: 'Tag SCADA',
  Documento: 'Documento',
  OrdemServico: 'Ordem de serviço',
  NotaManutencao: 'Nota de manutenção',
  Material: 'Material',
  Estoque: 'Estoque',
  CentroLogistico: 'Centro logístico',
  ContratoGas: 'Contrato de gás',
  Despacho: 'Despacho / produção',
  ClienteCritico: 'Cliente crítico',
};

const ALWAYS_LABEL = new Set(['Instalacao', 'Equipamento', 'ClienteCritico']);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const idOf = (v: string | GrafoNode) => (typeof v === 'string' ? v : v.id);

// ---------------- texturas (canvas) ----------------
const ringTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(64, 64, 52, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 0.35;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(64, 64, 60, 0, Math.PI * 2);
    g.stroke();
    t = new THREE.CanvasTexture(c);
    return t;
  };
})();

function textSprite(text: string, color = '#E8F1F2', sub?: string) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const fs = 44;
  g.font = `600 ${fs}px "DM Sans", sans-serif`;
  const w = Math.min(1500, Math.ceil(Math.max(g.measureText(text).width, sub ? g.measureText(sub).width * 0.7 : 0)) + 36);
  const h = sub ? 108 : 66;
  c.width = w;
  c.height = h;
  g.fillStyle = 'rgba(7,21,25,0.78)';
  const r = 14;
  g.beginPath();
  g.roundRect(0, 0, w, h, r);
  g.fill();
  g.strokeStyle = color;
  g.globalAlpha = 0.55;
  g.lineWidth = 2;
  g.stroke();
  g.globalAlpha = 1;
  g.font = `600 ${fs}px "DM Sans", sans-serif`;
  g.fillStyle = '#D5E3E6';
  g.textBaseline = 'middle';
  g.fillText(text, 18, sub ? 36 : h / 2 + 2);
  if (sub) {
    g.font = `500 ${fs * 0.62}px "DM Sans", sans-serif`;
    g.fillStyle = color;
    g.fillText(sub, 18, 82);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
  const s = new THREE.Sprite(m);
  const k = 0.12;
  s.scale.set(w * k, h * k, 1);
  s.renderOrder = 10;
  return s;
}

function shapeFor(dom: Dominio, size: number): THREE.BufferGeometry {
  switch (dom) {
    case 'ET':
      return new THREE.OctahedronGeometry(size * 1.05);
    case 'IT':
      return new THREE.BoxGeometry(size * 1.35, size * 1.35, size * 1.35);
    case 'NEG':
      return new THREE.IcosahedronGeometry(size, 0);
    default:
      return new THREE.SphereGeometry(size, 24, 16);
  }
}

function buildNode(n: GNode): THREE.Object3D {
  const size = SIZE[n.classe] ?? 3.6;
  const color = new THREE.Color(DOMINIO_COR[n.dominio] ?? '#9EB7BE');
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.35, metalness: 0.15, transparent: true });
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(shapeFor(n.dominio, size), mat);
  group.add(mesh);
  let ring: THREE.Sprite | undefined;
  if (n.dominio === 'OT' && (n.severidade ?? 0) >= 1) {
    ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex(), color: new THREE.Color(sevCor(n.severidade)).multiplyScalar(1.6), transparent: true, depthWrite: false, toneMapped: false }));
    ring.scale.setScalar(size * 3.2);
    group.add(ring);
  }
  const label = textSprite(n.label.length > 46 ? n.label.slice(0, 44) + '…' : n.label, DOMINIO_COR[n.dominio], CLASSE_NOME[n.classe] ?? n.classe);
  label.position.set(0, size + 7.5, 0);
  label.visible = false;
  group.add(label);
  n.__obj = { group, mat, ring, label, size };
  return group;
}

interface Step {
  id: string;
  prev: string | null;
  ramo: number;
}

function stepsFrom(g: Grafo): Step[] {
  const ramos = g.ramos?.length ? g.ramos : g.caminho?.length ? [g.caminho] : [];
  const out: Step[] = [];
  const seen = new Set<string>();
  ramos.forEach((r, ri) => {
    r.forEach((id, i) => {
      const prev = i > 0 ? r[i - 1] : null;
      // nós já narrados em um ramo anterior não repetem a narração, mas a aresta é animada
      if (seen.has(id) && i === 0) return;
      out.push({ id, prev, ramo: ri });
      seen.add(id);
    });
  });
  return out;
}

function ramoTitulo(g: Grafo, ri: number, byId: Map<string, GrafoNode>) {
  const ramo = (g.ramos ?? [g.caminho ?? []])[ri] ?? [];
  const doms = new Set(ramo.map((id) => byId.get(id)?.dominio));
  if (doms.has('IT') && !doms.has('NEG')) return 'Manutenção e suprimentos';
  if (doms.has('NEG')) return 'Impacto físico na cadeia';
  return `Ramo ${ri + 1}`;
}

// ---------------------------------------------------------------------------
export default function GraphPage({ foco: focoParam }: { foco?: string }) {
  const fg = useRef<ForceGraphMethods>();
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const padroes = usePadroes();
  const [foco, setFoco] = useState(focoParam || '');
  useEffect(() => {
    if (!foco && padroes.data?.origem) setFoco(padroes.data.origem);
  }, [foco, padroes.data]);
  const [hops, setHops] = useState(2);
  const [graph, setGraph] = useState<{ nodes: GNode[]; links: GLink[] } | null>(null);
  const [raw, setRaw] = useState<Grafo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'explorar' | 'cascata'>('explorar');
  const [step, setStep] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [query, setQuery] = useState('');
  const [showSug, setShowSug] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const cfg = usePoll<AppConfig>('/api/config', 0);
  const fitted = useRef(false);

  const steps = useMemo(() => (raw && mode === 'cascata' ? stepsFrom(raw) : []), [raw, mode]);
  const byId = useMemo(() => new Map((graph?.nodes ?? []).map((n) => [n.id, n] as const)), [graph]);

  // ---------- tamanho ----------
  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver((e) => setSize({ w: e[0].contentRect.width, h: e[0].contentRect.height }));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  // ---------- bloom ----------
  useEffect(() => {
    const f = fg.current;
    if (!f) return;
    const comp = f.postProcessingComposer();
    if ((comp as unknown as { __bloom?: boolean }).__bloom) return;
    f.scene().background = new THREE.Color('#0B2026');
    comp.addPass(new UnrealBloomPass(new THREE.Vector2(size.w, size.h), 0.65, 0.45, 0.8));
    comp.addPass(new OutputPass());
    (comp as unknown as { __bloom?: boolean }).__bloom = true;
  }, [graph, size.w, size.h]);

  // ---------- forças: grafo mais "aberto" e legível ----------
  useEffect(() => {
    const f = fg.current;
    if (!f || !graph) return;
    const charge = f.d3Force('charge') as unknown as { strength: (v: number) => void } | undefined;
    charge?.strength(mode === 'cascata' ? -320 : -170);
    const link = f.d3Force('link') as unknown as { distance: (fn: (l: GLink) => number) => void } | undefined;
    link?.distance((l: GLink) => (l.cascata ? 75 : mode === 'cascata' ? 50 : 38));
    // na cascata, "achata" o eixo Z para que os ramos não se sobreponham na projeção
    if (mode === 'cascata') {
      let ns: GNode[] = [];
      const flat = Object.assign(
        (alpha: number) => {
          for (const n of ns as (GNode & { vz?: number })[]) n.vz = (n.vz ?? 0) - (n.z ?? 0) * 0.12 * alpha;
        },
        { initialize: (n: GNode[]) => (ns = n) },
      );
      f.d3Force('flatZ', flat as never);
    } else f.d3Force('flatZ', null as never);
    f.d3ReheatSimulation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph]);

  // ---------- carregar ----------
  const load = useCallback(async (f: string, h: number) => {
    setLoading(true);
    setErro(null);
    try {
      const g = await api.get<Grafo>(`/api/grafo?foco=${encodeURIComponent(f)}&hops=${h}`);
      if (!g.nodes?.length) throw new ApiError(404, `Nenhum nó encontrado para ${f}`);
      fitted.current = false;
      setRaw(g);
      setMode('explorar');
      setStep(-1);
      setPlaying(false);
      setGraph({ nodes: g.nodes.map((n) => ({ ...n })), links: g.links.map((l) => ({ ...l, source: idOf(l.source), target: idOf(l.target) })) });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar o grafo');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(foco, hops);
  }, [foco, hops, load]);

  const startCascade = async () => {
    setLoading(true);
    setErro(null);
    try {
      let g: Grafo;
      try {
        g = await api.get<Grafo>(`/api/grafo/cascata?origem=${encodeURIComponent(foco)}`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) g = await api.get<Grafo>('/api/grafo/cascata');
        else throw e;
      }
      const ids = new Set(g.nodes.map((n) => n.id));
      const synth: GLink[] = [];
      let ordem = 0;
      stepsFrom(g).forEach((s) => {
        if (s.prev && ids.has(s.prev) && ids.has(s.id)) synth.push({ source: s.prev, target: s.id, predicado: 'cascata', cascata: true, ordem: ordem });
        ordem++;
      });
      fitted.current = false;
      setRaw(g);
      setGraph({
        nodes: g.nodes.map((n) => ({ ...n })),
        links: [...g.links.map((l) => ({ ...l, source: idOf(l.source), target: idOf(l.target) })), ...synth],
      });
      setMode('cascata');
      setStep(-1);
      // aguarda o layout assentar antes de iniciar a narrativa
      window.setTimeout(() => {
        setPlaying(true);
        setStep(0);
      }, 1700);
    } catch (e) {
      setErro(e instanceof Error ? `Cascata indisponível: ${e.message}` : 'Cascata indisponível');
    } finally {
      setLoading(false);
    }
  };

  // ---------- animação passo a passo ----------
  useEffect(() => {
    if (!playing || mode !== 'cascata') return;
    if (step >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setStep((s) => s + 1), 2600);
    return () => window.clearTimeout(t);
  }, [playing, step, steps.length, mode]);

  // ao final da narrativa: vista frontal e enquadramento de toda a cascata
  const finishedCascade = mode === 'cascata' && !playing && steps.length > 0 && step >= steps.length - 1;
  useEffect(() => {
    if (!finishedCascade) return;
    const t1 = window.setTimeout(() => fg.current?.cameraPosition({ x: 120, y: 40, z: 760 }, { x: 120, y: 0, z: 0 }, 1400), 1800);
    const t2 = window.setTimeout(() => fg.current?.zoomToFit(1200, 150), 3400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [finishedCascade]);

  const reached = useMemo(() => new Set(steps.slice(0, step + 1).map((s) => s.id)), [steps, step]);
  const current = step >= 0 ? steps[step]?.id : null;

  // câmera acompanha o nó atual
  useEffect(() => {
    if (!current || !fg.current) return;
    const n = byId.get(current);
    if (!n || n.x === undefined) return;
    // câmera frontal (o layout da cascata é achatado em Z), levemente acima do nó atual
    fg.current.cameraPosition({ x: (n.x ?? 0) + 90, y: (n.y ?? 0) + 40, z: (n.z ?? 0) + 430 }, { x: (n.x ?? 0) + 70, y: n.y ?? 0, z: n.z ?? 0 }, 1500);
  }, [current, byId]);

  // ---------- loop de destaque (sem re-render) ----------
  const st = useRef({ mode, reached, current, foco, hover });
  st.current = { mode, reached, current, foco, hover };
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const t = performance.now() / 1000;
      const s = st.current;
      for (const n of graph?.nodes ?? []) {
        const v = n.__obj;
        if (!v) continue;
        const inPath = s.reached.has(n.id);
        const dim = s.mode === 'cascata' && s.reached.size > 0 && !inPath;
        v.mat.opacity = dim ? 0.18 : 1;
        v.mat.emissiveIntensity = n.id === s.current ? 0.9 + 0.4 * Math.sin(t * 6) : inPath ? 0.7 : n.id === s.foco && s.mode === 'explorar' ? 0.6 + 0.25 * Math.sin(t * 3) : 0.3;
        const sc = n.id === s.current ? 1.35 + 0.08 * Math.sin(t * 6) : 1;
        v.group.children[0].scale.setScalar(sc);
        if (v.ring) {
          const sev = n.severidade ?? 0;
          const p = sev >= 2 ? 1 + 0.25 * ((t * 1.2) % 1) : 1;
          v.ring.scale.setScalar(v.size * 3.2 * p);
          (v.ring.material as THREE.SpriteMaterial).opacity = (dim ? 0.15 : 1) * (sev >= 2 ? 1 - 0.6 * ((t * 1.2) % 1) : 0.8);
        }
        const showLabel = n.id === s.hover || n.id === s.foco || inPath || (!dim && ALWAYS_LABEL.has(n.classe) && s.mode === 'explorar');
        v.label.visible = showLabel;
        (v.label.material as THREE.SpriteMaterial).opacity = n.id === s.current || n.id === s.hover ? 1 : 0.82;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [graph]);

  // ---------- acessores de aresta ----------
  const linkActive = useCallback((l: GLink) => !!l.cascata && l.ordem !== undefined && l.ordem <= step, [step]);
  const linkColor = useCallback(
    (l: GLink) => {
      if (l.cascata) return linkActive(l) ? '#FE5F45' : 'rgba(0,0,0,0)';
      if (mode === 'cascata' && reached.size) return reached.has(idOf(l.source)) && reached.has(idOf(l.target)) ? 'rgba(254,95,69,0.35)' : 'rgba(80,140,155,0.08)';
      return 'rgba(110,180,195,0.32)';
    },
    [linkActive, mode, reached],
  );

  const sugestoes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return (graph?.nodes ?? []).filter((n) => n.id.toLowerCase().includes(q) || n.label.toLowerCase().includes(q)).slice(0, 8);
  }, [query, graph]);

  const submitSearch = (id?: string) => {
    const v = (id ?? query).trim();
    if (!v) return;
    setShowSug(false);
    setQuery('');
    setFoco(v);
  };

  const storyEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    storyEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [step, playing]);

  const ontobricks = cfg.data?.ontobricks_url;
  const storySteps = steps.slice(0, step + 1);

  return (
    <div className="page">
      <div ref={wrap} className="graph-wrap">
        {graph && (
          <ForceGraph3D
            ref={fg}
            width={size.w}
            height={size.h}
            graphData={graph}
            backgroundColor="#0B2026"
            showNavInfo={false}
            enableNodeDrag={false}
            nodeThreeObject={(n: object) => buildNode(n as GNode)}
            nodeLabel={(n: object) => {
              const x = n as GNode;
              return `<div style="font-family:DM Sans,sans-serif"><div style="font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:${DOMINIO_COR[x.dominio]}">${esc(x.dominio)} · ${esc(CLASSE_NOME[x.classe] ?? x.classe)}</div><div style="font-weight:700;margin-top:2px">${esc(x.label)}</div><div style="font-family:DM Mono,monospace;font-size:11px;color:#9EB7BE;margin-top:2px">${esc(x.id)}</div></div>`;
            }}
            onNodeHover={(n: object | null) => {
              setHover(n ? (n as GNode).id : null);
              document.body.style.cursor = n ? 'pointer' : '';
            }}
            onNodeClick={(n: object) => {
              const x = n as GNode;
              if (mode === 'cascata') return;
              setFoco(x.id);
            }}
            linkColor={(l: object) => linkColor(l as GLink)}
            linkWidth={(l: object) => ((l as GLink).cascata ? (linkActive(l as GLink) ? 1.6 : 0) : 0.35)}
            linkOpacity={0.9}
            linkCurvature={(l: object) => ((l as GLink).cascata ? 0.28 : 0)}
            linkVisibility={(l: object) => !(l as GLink).cascata || linkActive(l as GLink)}
            linkDirectionalParticles={(l: object) => ((l as GLink).cascata ? (linkActive(l as GLink) ? 5 : 0) : mode === 'explorar' ? 1 : 0)}
            linkDirectionalParticleWidth={(l: object) => ((l as GLink).cascata ? 3.2 : 1.1)}
            linkDirectionalParticleSpeed={(l: object) => ((l as GLink).cascata ? 0.012 : 0.004)}
            linkDirectionalParticleColor={(l: object) => ((l as GLink).cascata ? '#FFB3A6' : '#5fe3f5')}
            d3VelocityDecay={0.32}
            cooldownTicks={140}
            warmupTicks={40}
            onEngineStop={() => {
              if (!fitted.current && fg.current && mode === 'explorar') {
                fitted.current = true;
                fg.current.zoomToFit(900, 30);
              }
              if (!fitted.current && fg.current && mode === 'cascata' && step < 0) {
                fitted.current = true;
                fg.current.zoomToFit(900, 60);
              }
            }}
          />
        )}
      </div>

      {/* ---------- controles ---------- */}
      <div className="graph-controls glass">
        <div className="search">
          <IconSearch size={14} />
          <input
            value={query}
            placeholder={`Foco: ${foco}`}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowSug(true);
            }}
            onKeyDown={(e) => e.key === 'Enter' && submitSearch(sugestoes[0]?.id)}
            onBlur={() => window.setTimeout(() => setShowSug(false), 150)}
            aria-label="Buscar nó do grafo"
          />
          {showSug && sugestoes.length > 0 && (
            <div className="suggest glass">
              {sugestoes.map((n) => (
                <div key={n.id} onMouseDown={() => submitSearch(n.id)}>
                  <span className="sev-dot" style={{ background: DOMINIO_COR[n.dominio], width: 8, height: 8 }} />
                  <span className="mono" style={{ fontSize: 11.5 }}>{n.id}</span>
                  <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="hops">
          Vizinhança
          <input type="range" min={1} max={3} step={1} value={hops} onChange={(e) => setHops(Number(e.target.value))} disabled={mode === 'cascata'} />
          <span className="mono" style={{ color: 'var(--text)' }}>{hops} {hops === 1 ? 'salto' : 'saltos'}</span>
        </div>
        {mode === 'explorar' ? (
          <button className="btn coral" onClick={startCascade} disabled={loading}>
            <IconSpark size={15} /> Mostrar cascata
          </button>
        ) : (
          <>
            <button
              className="btn"
              onClick={() => {
                setStep(0);
                setPlaying(true);
              }}
            >
              <IconPlay size={13} /> Repetir
            </button>
            <button className="btn ghost" onClick={() => load(foco, hops)}>
              <IconReset size={14} /> Sair da cascata
            </button>
          </>
        )}
        <button
          className="btn ghost"
          onClick={() => ontobricks && window.open(ontobricks, '_blank', 'noopener')}
          disabled={!ontobricks}
          title={ontobricks ? 'Abrir a ontologia no OntoBricks' : 'URL do OntoBricks não configurada'}
        >
          <IconExternal size={14} /> Abrir no OntoBricks
        </button>
      </div>

      {loading && (
        <div className="center-msg" style={{ pointerEvents: 'none' }}>
          <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
            <div className="spinner" />
            <div className="eyebrow">Consultando o grafo de conhecimento…</div>
          </div>
        </div>
      )}
      {erro && (
        <div style={{ position: 'absolute', top: 84, left: 14, zIndex: 6, maxWidth: 460 }}>
          <div className="error-box">
            {erro}{' '}
            <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => setFoco(padroes.data?.origem ?? '')}>
              Voltar ao equipamento de maior risco
            </button>
          </div>
        </div>
      )}

      {/* ---------- painel de narrativa ---------- */}
      {mode === 'cascata' && raw && (
        <div className="story glass">
          <div className="side-head">
            <div className="eyebrow" style={{ color: 'var(--coral)' }}>Cascata de impacto · origem {foco}</div>
            <div className="h-title" style={{ marginTop: 4 }}>Do sensor ao cliente</div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
              {Math.max(0, step + 1)} de {steps.length} saltos · OT → ET → IT → NEG
            </div>
          </div>
          <div className="side-body">
            {storySteps.length === 0 && <div className="dim" style={{ fontSize: 13 }}>Preparando a travessia do grafo…</div>}
            {storySteps.map((s, i) => {
              const n = byId.get(s.id);
              const cor = n ? DOMINIO_COR[n.dominio] : '#9EB7BE';
              const novoRamo = i === 0 || storySteps[i - 1].ramo !== s.ramo;
              const link = raw.links.find((l) => s.prev && ((idOf(l.source) === s.prev && idOf(l.target) === s.id) || (idOf(l.target) === s.prev && idOf(l.source) === s.id)));
              return (
                <div key={`${s.ramo}-${s.id}`}>
                  {novoRamo && (
                    <div className="eyebrow" style={{ margin: i ? '6px 0 10px' : '0 0 10px', color: 'var(--text-2)' }}>
                      Ramo {s.ramo + 1} · {ramoTitulo(raw, s.ramo, byId)}
                    </div>
                  )}
                  <div className={`story-step ${s.id === current ? 'current' : ''}`} style={{ color: cor }}>
                    <div className="rail">
                      <div className="n">{i + 1}</div>
                      {i < storySteps.length - 1 && <div className="ln" />}
                    </div>
                    <div className="tx" style={{ color: 'var(--text)' }}>
                      <div className="lb" style={{ color: cor }}>
                        {n?.dominio ?? '—'} · {n ? CLASSE_NOME[n.classe] ?? n.classe : 'Nó'}
                        {link && <span className="dim" style={{ fontWeight: 400 }}> · {link.predicado}</span>}
                      </div>
                      <div style={{ fontWeight: 600, marginBottom: 2 }}>{n?.label ?? s.id}</div>
                      <div className="muted">{n?.descricao ?? n?.label ?? s.id}</div>
                    </div>
                  </div>
                </div>
              );
            })}
            {!playing && step >= steps.length - 1 && steps.length > 0 && (
              <div className="root-cause" style={{ marginTop: 6 }}>
                <div className="eyebrow" style={{ color: 'var(--coral)' }}>Conclusão</div>
                <div style={{ marginTop: 6, fontSize: 13.5, lineHeight: 1.5 }}>
                  Um alarme de vibração em um compressor conecta, em {steps.length} saltos, uma OS vencida no SAP, um sobressalente fora do lugar, uma turbina em derate e um hospital em risco.
                </div>
                <button className="btn coral sm" style={{ marginTop: 12 }} onClick={() => navigate('agentes')}>
                  Pedir diagnóstico aos agentes →
                </button>
              </div>
            )}
            <div ref={storyEnd} />
          </div>
        </div>
      )}

      <div className="graph-legend glass">
        {(Object.keys(DOMINIO_COR) as Dominio[]).map((d) => (
          <span key={d} className="it">
            <span className="sw" style={{ background: DOMINIO_COR[d], boxShadow: `0 0 10px ${DOMINIO_COR[d]}`, borderRadius: d === 'IT' ? 2 : d === 'ET' ? 0 : '50%', transform: d === 'ET' ? 'rotate(45deg) scale(.85)' : undefined }} />
            {DOMINIO_NOME[d]}
          </span>
        ))}
        <span className="it">
          <span className="sw" style={{ background: 'transparent', border: '2px solid #FE5F45' }} /> Anel = severidade OT
        </span>
        <span className="it dim">{graph ? `${graph.nodes.length} nós · ${graph.links.filter((l) => !l.cascata).length} relações` : ''}</span>
      </div>
    </div>
  );
}
