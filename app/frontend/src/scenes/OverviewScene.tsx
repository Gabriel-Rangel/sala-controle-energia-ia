import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { CameraControls, Grid, Html } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import type CameraControlsImpl from 'camera-controls';
import type { Instalacao, Overview } from '../api/types';
import { sevCor } from '../theme';
import { num } from '../lib/format';
import { CompressionStation, FieldOffshore, FieldOnshore, PowerPlant, Sea, Substation } from './facilities';
import { Halo } from './primitives';
import { Pipeline, PowerLine } from './FlowLines';

type V2 = [number, number];

// Layout fixo: a cadeia flui da esquerda (campos) para a direita (subestações).
export const LAYOUT: Record<string, { p: V2; r: number; h: number }> = {
  'CAMPO-NORTE': { p: [-50, -18], r: 8.5, h: 6 },
  'CAMPO-SUL': { p: [-48, 10], r: 8.5, h: 6 },
  'CAMPO-LESTE': { p: [-42, 38], r: 8.5, h: 9 },
  'ECOMP-NORTE': { p: [-20, -16], r: 8, h: 6.5 },
  'ECOMP-SUL': { p: [-18, 16], r: 8, h: 6.5 },
  'UTE-ATL': { p: [8, 0], r: 11, h: 11 },
  'SE-CENTRO': { p: [34, -14], r: 7.5, h: 4.5 },
  'SE-BARRA': { p: [34, 22], r: 7.5, h: 4.5 },
  'SE-NITEROI': { p: [54, -32], r: 7.5, h: 4.5 },
  'SE-LAGOS': { p: [55, -9], r: 7.5, h: 4.5 },
};

function fallbackPos(i: number): { p: V2; r: number; h: number } {
  return { p: [-40 + (i % 6) * 18, 46 + Math.floor(i / 6) * 14], r: 7, h: 5 };
}

export const HOME = { pos: [22, 96, 118] as const, target: [5, 0, -7] as const };

function FacilityModel({ inst }: { inst: Instalacao }) {
  switch (inst.tipo) {
    case 'CAMPO':
      return inst.id === 'CAMPO-LESTE' ? <FieldOffshore /> : <FieldOnshore seed={inst.id.length} />;
    case 'ECOMP':
      return <CompressionStation />;
    case 'UTE':
      return <PowerPlant />;
    default:
      return <Substation hot={inst.severidade >= 2} />;
  }
}

function Facility({
  inst,
  layout,
  selected,
  onSelect,
}: {
  inst: Instalacao;
  layout: { p: V2; r: number; h: number };
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const cor = sevCor(inst.severidade);
  return (
    <group position={[layout.p[0], 0, layout.p[1]]}>
      <group
        onClick={(e) => {
          e.stopPropagation();
          onSelect(inst.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <FacilityModel inst={inst} />
      </group>
      <Halo r={layout.r} color={cor} sev={inst.severidade} selected={selected} />
      <Html position={[0, layout.h + 1.5, 0]} zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
        <div
          className={`fac-label sev${inst.severidade} ${selected ? 'selected' : ''}`}
          onClick={() => onSelect(inst.id)}
          style={{ pointerEvents: 'auto' }}
        >
          <div className="fac-card">
            <div className="n">
              <span className="sev-dot" style={{ background: cor, width: 7, height: 7, boxShadow: `0 0 8px ${cor}` }} />
              {inst.nome}
            </div>
            <div className="s">{inst.segmento}</div>
            <div className="k">
              {num(inst.kpi.valor, inst.kpi.valor < 10 ? 2 : inst.kpi.valor < 1000 ? 1 : 0)}
              <small>{inst.kpi.unidade}</small>
            </div>
          </div>
          <div className="fac-stem" />
        </div>
      </Html>
    </group>
  );
}

function Rig({ focus }: { focus: string | null }) {
  const ref = useRef<CameraControlsImpl>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const l = focus ? LAYOUT[focus] : null;
    if (l) {
      const [x, z] = l.p;
      c.setLookAt(x + 24, 40, z + 50, x + 9, 1, z - 3, true);
    } else {
      c.setLookAt(HOME.pos[0], HOME.pos[1], HOME.pos[2], HOME.target[0], HOME.target[1], HOME.target[2], true);
    }
  }, [focus]);
  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={18}
      maxDistance={190}
      maxPolarAngle={Math.PI * 0.42}
      minPolarAngle={Math.PI * 0.12}
      smoothTime={0.6}
      dollySpeed={0.6}
    />
  );
}

export function OverviewScene({
  data,
  selected,
  onSelect,
}: {
  data: Overview;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const layouts = useMemo(() => {
    const m: Record<string, { p: V2; r: number; h: number }> = {};
    data.instalacoes.forEach((i, k) => (m[i.id] = LAYOUT[i.id] ?? fallbackPos(k)));
    return m;
  }, [data.instalacoes]);

  // a intensidade do fluxo de gás acompanha a severidade da origem (vazão reduzida)
  const sevById = useMemo(() => Object.fromEntries(data.instalacoes.map((i) => [i.id, i.severidade])), [data.instalacoes]);

  return (
    <Canvas
      dpr={[1, 2]}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: [HOME.pos[0], HOME.pos[1], HOME.pos[2]], fov: 30, near: 1, far: 600 }}
      onPointerMissed={() => undefined}
    >
      <color attach="background" args={['#0B2026']} />
      <fog attach="fog" args={['#0B2026', 110, 250]} />
      <hemisphereLight args={['#9fe6f2', '#0b2026', 0.7]} />
      <directionalLight position={[-30, 60, 40]} intensity={1.4} color="#d8f6ff" />
      <directionalLight position={[50, 30, -40]} intensity={0.5} color="#7fd3e6" />
      <ambientLight intensity={0.25} />

      <Suspense fallback={null}>
        <Grid
          position={[0, 0, 0]}
          args={[400, 400]}
          cellSize={2}
          cellThickness={0.6}
          cellColor="#123c45"
          sectionSize={10}
          sectionThickness={1}
          sectionColor="#1b5763"
          fadeDistance={230}
          fadeStrength={1.6}
          infiniteGrid
        />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
          <planeGeometry args={[600, 600]} />
          <meshBasicMaterial color="#0a1d22" />
        </mesh>
        <Sea position={[-44, 0.03, 40]} size={[46, 26]} />

        {data.fluxos.map((f, i) => {
          const a = layouts[f.origem];
          const b = layouts[f.destino];
          if (!a || !b) return null;
          const from: V2 = [a.p[0] + (f.tipo === 'gas' ? a.r * 0.55 : a.r * 0.4), a.p[1]];
          const to: V2 = [b.p[0] - (f.tipo === 'gas' ? b.r * 0.55 : b.r * 0.4), b.p[1]];
          const intens = (sevById[f.origem] ?? 0) >= 2 ? 0.55 : 1;
          return f.tipo === 'gas' ? (
            <Pipeline key={i} from={from} to={to} intensidade={intens} />
          ) : (
            <PowerLine key={i} from={from} to={to} intensidade={intens} />
          );
        })}

        {data.instalacoes.map((inst) => (
          <Facility key={inst.id} inst={inst} layout={layouts[inst.id]} selected={selected === inst.id} onSelect={onSelect} />
        ))}
      </Suspense>

      <Rig focus={selected} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.62} luminanceSmoothing={0.2} radius={0.7} />
        <Vignette eskil={false} offset={0.25} darkness={0.75} />
      </EffectComposer>
    </Canvas>
  );
}
