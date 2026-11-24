// BCS-P07 — bomba centrífuga submersa (ESP) em poço revestido, vista em corte.
// Eixo principal: Y (profundidade comprimida para leitura). Peças conforme CONTRACT.md (BCS).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Instance, Instances } from '@react-three/drei';
import * as THREE from 'three';
import { BoltRing, Box, Flange, Lathe, M, Part, Pipe, XCyl, YCyl, ZCyl, type V3 } from './kit';

// corte: remove o quadrante frontal (x>0, z>0) => theta ∈ [π/2, 2π]
const CUT_START = Math.PI / 2;
const CUT_LEN = Math.PI * 1.5;

function CutTube({ r, y0, y1, mat, seg = 48 }: { r: number; y0: number; y1: number; mat: THREE.Material; seg?: number }) {
  return (
    <mesh position={[0, (y0 + y1) / 2, 0]} material={mat} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, y0 - y1, seg, 1, true, CUT_START, CUT_LEN]} />
    </mesh>
  );
}

/** Anel em corte (espessura) — usa lathe com phiLength 270°. */
function CutRing({ r0, r1, y0, y1, mat }: { r0: number; r1: number; y0: number; y1: number; mat: THREE.Material }) {
  const geo = useMemo(() => {
    const prof = [new THREE.Vector2(r0, y1), new THREE.Vector2(r1, y1), new THREE.Vector2(r1, y0), new THREE.Vector2(r0, y0), new THREE.Vector2(r0, y1)];
    return new THREE.LatheGeometry(prof, 48, CUT_START, CUT_LEN);
  }, [r0, r1, y0, y1]);
  return <mesh geometry={geo} material={mat} castShadow receiveShadow />;
}

const STRATA: { y0: number; y1: number; c: string }[] = [
  { y0: 0, y1: -1.4, c: '#3b3a2f' },
  { y0: -1.4, y1: -3.6, c: '#4a4535' },
  { y0: -3.6, y1: -5.8, c: '#3a4440' },
  { y0: -5.8, y1: -8.4, c: '#4b4a40' },
  { y0: -8.4, y1: -10.1, c: '#3c4646' },
  { y0: -10.1, y1: -12.2, c: '#2d2a22' }, // reservatório
];

function Strata() {
  const half = 4.2;
  return (
    <group>
      {STRATA.map((s, i) => {
        const h = s.y0 - s.y1;
        const y = (s.y0 + s.y1) / 2;
        const mat = M.rock(s.c);
        return (
          <group key={i}>
            {/* forma em "L": deixa o quadrante frontal aberto */}
            <Box s={[half, h, half * 2]} p={[-half / 2, y, 0]} mat={mat} />
            <Box s={[half, h, half]} p={[half / 2, y, -half / 2]} mat={mat} />
            {/* face de corte com faixa de destaque */}
            <Box s={[half, 0.025, 0.025]} p={[half / 2, s.y1, 0.0]} mat={M.glow('#00B4D8', 0.6)} />
            <Box s={[0.025, 0.025, half]} p={[0.0, s.y1, half / 2]} mat={M.glow('#00B4D8', 0.6)} />
          </group>
        );
      })}
      {/* arestas do corte */}
      <Box s={[half, 0.03, 0.03]} p={[half / 2, 0, 0]} mat={M.glow('#00B4D8', 1.2)} />
      <Box s={[0.03, 0.03, half]} p={[0, 0, half / 2]} mat={M.glow('#00B4D8', 1.2)} />
      <Box s={[0.03, 12.2, 0.03]} p={[half, -6.1, 0]} mat={M.glow('#00B4D8', 0.7)} />
      <Box s={[0.03, 12.2, 0.03]} p={[0, -6.1, half]} mat={M.glow('#00B4D8', 0.7)} />
      {/* rocha-reservatório com poros de óleo */}
      <Instances limit={60} material={M.rock('#5a3c1c')}>
        <dodecahedronGeometry args={[0.07, 0]} />
        {Array.from({ length: 60 }).map((_, i) => {
          const a = Math.PI / 2 + ((i * 0.618) % 1) * Math.PI * 1.5;
          const r = 0.9 + ((i * 0.37) % 1) * 3;
          const y = -10.3 - ((i * 0.53) % 1) * 1.7;
          return <Instance key={i} position={[Math.sin(a) * r, y, Math.cos(a) * r]} />;
        })}
      </Instances>
    </group>
  );
}

/** Fluido do reservatório subindo pelo anular até a sucção. */
function FluidFlow() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const N = 70;
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => ({ a: Math.random() * (Math.PI / 2), r: 0.38 + Math.random() * 0.2, ph: i / N, gas: i % 4 === 0 })), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const colors = useMemo(() => {
    const arr = new Float32Array(N * 3);
    const oil = new THREE.Color('#FFAB00').multiplyScalar(1.4);
    const gas = new THREE.Color('#00B4D8').multiplyScalar(2.0);
    seeds.forEach((s, i) => (s.gas ? gas : oil).toArray(arr, i * 3));
    return arr;
  }, [seeds]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    seeds.forEach((s, i) => {
      const u = (t * (s.gas ? 0.16 : 0.1) + s.ph) % 1;
      const y = -11.4 + u * 4.3;
      const r = y < -10.6 ? 0.6 - (y + 11.4) * 0.2 : s.r;
      const aa = s.a + Math.sin(t + i) * 0.05;
      o.position.set(Math.sin(aa) * r, y, Math.cos(aa) * r);
      const sc = (s.gas ? 0.06 : 0.035) * (u > 0.92 ? (1 - u) / 0.08 : 1);
      o.scale.setScalar(sc);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]}>
      <sphereGeometry args={[1, 8, 6]}>
        <instancedBufferAttribute attach="attributes-color" args={[colors, 3]} />
      </sphereGeometry>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </instancedMesh>
  );
}

function Handwheel({ p, axis = 'z' }: { p: V3; axis?: 'x' | 'z' }) {
  const rot: V3 = axis === 'z' ? [0, 0, 0] : [0, Math.PI / 2, 0];
  return (
    <group position={p} rotation={rot}>
      <mesh material={M.red()}>
        <torusGeometry args={[0.2, 0.025, 8, 28]} />
      </mesh>
      {[0, Math.PI / 3, (2 * Math.PI) / 3].map((a) => (
        <mesh key={a} rotation={[0, 0, a]} material={M.red()}>
          <boxGeometry args={[0.4, 0.025, 0.025]} />
        </mesh>
      ))}
    </group>
  );
}

function GateValve({ y, wheelZ = 0.42 }: { y: number; wheelZ?: number }) {
  return (
    <group>
      <Box s={[0.42, 0.36, 0.42]} p={[0, y, 0]} mat={M.paint('#8c9ba0', 0.35)} />
      <Flange r={0.26} t={0.06} axis="y" pos={[0, y - 0.21, 0]} bolts={8} />
      <Flange r={0.26} t={0.06} axis="y" pos={[0, y + 0.21, 0]} bolts={8} />
      <ZCyl r={0.04} len={0.3} x={0} y={y} z={wheelZ - 0.15} mat={M.chrome()} />
      <Handwheel p={[0, y, wheelZ]} />
    </group>
  );
}

export function BcsModel() {
  const stages = useMemo(() => Array.from({ length: 16 }, (_, i) => -3.75 - i * 0.165), []);
  const clamps = useMemo(() => Array.from({ length: 6 }, (_, i) => -0.6 - i * 0.55), []);
  const perfs = useMemo(() => {
    const out: { p: V3; r: V3 }[] = [];
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < 7; j++) {
        const a = CUT_START + 0.2 + j * 0.62;
        out.push({ p: [Math.sin(a) * 0.63, -10.7 - k * 0.24, Math.cos(a) * 0.63], r: [0, a, Math.PI / 2] });
      }
    return out;
  }, []);

  return (
    <group position={[0, 0, 0]}>
      {/* laje do poço na superfície */}
      <Box s={[3.4, 0.14, 3.4]} p={[-1.1, 0.07, -1.1]} mat={M.concrete()} />
      {/* subsuperfície: profundidade comprimida e diâmetros ampliados para leitura */}
      <group scale={[1.35, 0.72, 1.35]}>
      <pointLight position={[1.6, -5, 1.6]} intensity={9} distance={9} color="#cdf3ff" />
      <pointLight position={[1.2, -9.5, 1.2]} intensity={5} distance={6} color="#ffd9a0" />
      <Strata />
      <FluidFlow />

      {/* ---------------- revestimentos + cimentação (corte) ---------------- */}
      <Part name="revestimento" explode={[-1.2, 0, -1.2]} pin={[2.0, -3.0, 0.08]} pinAt={[0.62, -3.0, 0.0]}>
        <CutTube r={0.98} y0={0.1} y1={-2.4} mat={M.steel()} />
        <CutRing r0={0.82} r1={0.97} y0={0.08} y1={-2.4} mat={M.concrete()} />
        <CutTube r={0.82} y0={0.12} y1={-5.6} mat={M.steel()} />
        <CutRing r0={0.64} r1={0.81} y0={-2.4} y1={-11.8} mat={M.concrete()} />
        <CutTube r={0.63} y0={0.14} y1={-11.8} mat={M.paint('#6f8085', 0.35)} />
        {/* sapata e fundo */}
        <mesh position={[0, -11.85, 0]} material={M.concrete()}>
          <cylinderGeometry args={[0.8, 0.6, 0.15, 32, 1, false, CUT_START, CUT_LEN]} />
        </mesh>
        {/* luvas de conexão */}
        {[-1.8, -3.9, -6.0, -8.1].map((y) => (
          <mesh key={y} position={[0, y, 0]} material={M.steel()}>
            <cylinderGeometry args={[0.66, 0.66, 0.12, 48, 1, true, CUT_START, CUT_LEN]} />
          </mesh>
        ))}
        {/* canhoneados */}
        <Instances limit={perfs.length} material={M.glow('#FFAB00', 0.9)}>
          <cylinderGeometry args={[0.035, 0.035, 0.2, 8]} />
          {perfs.map((p, i) => (
            <Instance key={i} position={p.p} rotation={p.r} />
          ))}
        </Instances>
      </Part>

      {/* coluna de produção (estática) */}
      <YCyl r={0.12} len={3.7} x={0} y={0.25 - 1.85} mat={M.steel()} />
      {[-0.9, -2.0, -3.1].map((y) => (
        <YCyl key={y} r={0.15} len={0.12} x={0} y={y} mat={M.chrome()} />
      ))}

      {/* ---------------- cabo elétrico (MLE) ---------------- */}
      <Part name="cabo" explode={[0.7, 0, 0.7]} pin={[0.08, -1.6, 2.0]} pinAt={[0.2, -1.6, 0.2]}>
        {/* superfície: caixa de junção -> VSD */}
        <Pipe pts={[[0.26, 0.75, 0.26], [0.6, 0.75, 0.6], [1.3, 0.3, 1.3], [1.3, 0.3, -2.4]]} r={0.045} rc={0.25} mat={M.rubber()} />
        <Box s={[0.5, 0.6, 0.3]} p={[1.3, 0.6, -2.6]} mat={M.paint('#8c9ba0', 0.4)} />
        {/* cabo chato descendo ao lado da coluna */}
        <Box s={[0.06, 9.85, 0.14]} p={[0.2, -4.3, 0.2]} r={[0, Math.PI / 4, 0]} mat={M.rubber()} />
        <Instances limit={clamps.length + 6} material={M.chrome()}>
          <torusGeometry args={[0.2, 0.018, 6, 24]} />
          {[...clamps, -3.9, -4.7, -5.6, -6.6, -7.4, -8.2].map((y) => (
            <Instance key={y} position={[0.04, y, 0.04]} rotation={[Math.PI / 2, 0, 0]} scale={y < -3.6 ? 1.75 : 1} />
          ))}
        </Instances>
        {/* pothead no motor */}
        <Box s={[0.14, 0.3, 0.18]} p={[0.25, -8.35, 0.25]} r={[0, Math.PI / 4, 0]} mat={M.steel()} />
      </Part>

      {/* ---------------- bomba multiestágio ---------------- */}
      <Part name="bomba" shell explode={[0, 1.2, 0]} pin={[0.08, -4.8, 2.0]} pinAt={[0.2, -4.8, 0.21]}>
        <YCyl r={0.17} len={0.25} x={0} y={-3.55} mat={M.steel()} />
        <YCyl r={0.29} len={2.75} x={0} y={-5.05} mat={M.paint('#3c86a6', 0.3)} />
        {[-3.7, -5.05, -6.4].map((y) => (
          <YCyl key={y} r={0.32} len={0.12} x={0} y={y} mat={M.steel()} />
        ))}
        <BoltRing r={0.3} n={8} size={0.02} axis="y" pos={[0, -5.0, 0]} />
        <group userData={{ internal: true }}>
          <YCyl r={0.04} len={2.8} x={0} y={-5.05} mat={M.chrome()} />
          {stages.map((y) => (
            <Lathe
              key={y}
              profile={[
                [0.05, 0],
                [0.24, 0.02],
                [0.25, 0.05],
                [0.12, 0.11],
              ]}
              pos={[0, y - 0.06, 0]}
              mat={M.brass()}
              seg={24}
            />
          ))}
        </group>
      </Part>

      {/* ---------------- separador de gás / sucção ---------------- */}
      <Part name="separador_gas" explode={[0, 0.5, 0]} pin={[2.0, -6.85, 0.08]} pinAt={[0.28, -6.85, 0.0]}>
        <YCyl r={0.28} len={0.75} x={0} y={-6.85} mat={M.paint('#3f7a8f', 0.35)} />
        {Array.from({ length: 8 }).map((_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return <Box key={i} s={[0.06, 0.3, 0.02]} p={[Math.sin(a) * 0.282, -6.95, Math.cos(a) * 0.282]} r={[0, a, 0]} mat={M.rubber()} />;
        })}
        <YCyl r={0.31} len={0.1} x={0} y={-7.25} mat={M.steel()} />
      </Part>

      {/* ---------------- protetor (seção selante) ---------------- */}
      <Part name="protetor" explode={[0, -0.4, 0]}>
        <YCyl r={0.27} len={0.85} x={0} y={-7.73} mat={M.paint('#4f6870', 0.35)} />
        {[-7.45, -7.95].map((y) => (
          <YCyl key={y} r={0.3} len={0.08} x={0} y={y} mat={M.steel()} />
        ))}
        <YCyl r={0.31} len={0.1} x={0} y={-8.2} mat={M.steel()} />
      </Part>

      {/* ---------------- motor ---------------- */}
      <Part name="motor" shell explode={[0, -1.2, 0]} pin={[0.08, -9.1, 2.0]} pinAt={[0.21, -9.1, 0.21]}>
        <YCyl r={0.3} len={1.95} x={0} y={-9.25} mat={M.paint('#41658a', 0.3)} />
        {[-8.55, -9.25, -9.95].map((y) => (
          <YCyl key={y} r={0.32} len={0.08} x={0} y={y} mat={M.steel()} />
        ))}
        <group userData={{ internal: true }}>
          <YCyl r={0.22} len={1.7} x={0} y={-9.25} mat={M.copper()} />
          <YCyl r={0.08} len={1.85} x={0} y={-9.25} mat={M.chrome()} />
        </group>
      </Part>

      {/* ---------------- sensor de fundo ---------------- */}
      <Part name="sensor_fundo" explode={[0, -1.9, 0]} pin={[2.0, -10.4, 0.08]} pinAt={[0.24, -10.4, 0.0]}>
        <YCyl r={0.24} len={0.3} x={0} y={-10.38} mat={M.steel()} />
        <mesh position={[0, -10.65, 0]} rotation={[Math.PI, 0, 0]} material={M.steel()}>
          <coneGeometry args={[0.24, 0.25, 24]} />
        </mesh>
        <YCyl r={0.05} len={0.04} x={0.17} y={-10.3} z={0.17} mat={M.glow('#00B4D8', 1.4)} />
      </Part>

      {/* inversor de frequência (VSD) + transformador na superfície */}
      <Box s={[1.1, 1.6, 0.7]} p={[1.3, 0.94, -3.3]} mat={M.paint('#8c9ba0', 0.4)} />
      <Box s={[0.02, 1.4, 0.6]} p={[1.86, 0.94, -3.3]} mat={M.paint('#7b8a8f')} />
      <XCyl r={0.08} len={0.03} x={1.87} y={1.4} z={-3.15} seg={16} mat={M.glow('#00B378', 1.3)} />
      <Box s={[0.34, 0.2, 0.02]} p={[1.87, 1.1, -3.4]} r={[0, Math.PI / 2, 0]} mat={M.glow('#00B4D8', 0.7)} />
      </group>

      {/* ---------------- cabeça de poço / árvore de natal ---------------- */}
      <Part name="cabeca_poco" explode={[0, 2.2, 0]} pin={[0.55, 2.6, 0.5]}>
        <YCyl r={0.5} rb={0.6} len={0.35} x={0} y={0.32} mat={M.paint('#8c9ba0', 0.35)} />
        <BoltRing r={0.52} n={12} size={0.035} axis="y" pos={[0, 0.5, 0]} />
        <YCyl r={0.38} len={0.35} x={0} y={0.68} mat={M.paint('#8c9ba0', 0.35)} />
        <Flange r={0.46} t={0.07} axis="y" pos={[0, 0.88, 0]} bolts={12} />
        <GateValve y={1.15} />
        <GateValve y={1.62} />
        {/* cruzeta + válvula lateral (wing) + linha de produção */}
        <Box s={[0.4, 0.36, 0.4]} p={[0, 2.05, 0]} mat={M.paint('#8c9ba0', 0.35)} />
        <XCyl r={0.12} len={0.5} x={-0.45} y={2.05} mat={M.paint('#8c9ba0', 0.35)} />
        <Box s={[0.32, 0.32, 0.32]} p={[-0.85, 2.05, 0]} mat={M.paint('#8c9ba0', 0.35)} />
        <Handwheel p={[-0.85, 2.05, 0.36]} />
        <Pipe pts={[[-1.0, 2.05, 0], [-2.2, 2.05, 0], [-2.2, 0.5, 0], [-2.2, 0.5, -2.6]]} r={0.1} rc={0.3} mat={M.paint('#d9a21b')} />
        <GateValve y={2.48} />
        <YCyl r={0.2} len={0.24} x={0} y={2.82} mat={M.paint('#8c9ba0', 0.35)} />
        {/* manômetro */}
        <YCyl r={0.025} len={0.25} x={0.12} y={3.05} mat={M.steel()} />
        <ZCyl r={0.1} len={0.05} x={0.12} y={3.22} z={0.02} seg={20} mat={M.chrome()} />
        <ZCyl r={0.085} len={0.055} x={0.12} y={3.22} z={0.03} seg={20} mat={M.glow('#E8F1F2', 0.8)} />
      </Part>

    </group>
  );
}
