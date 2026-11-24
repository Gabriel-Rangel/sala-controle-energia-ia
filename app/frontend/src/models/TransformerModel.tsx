// TR-07 — transformador de potência 138/13,8 kV, 60 MVA (ONAN/ONAF).
// Eixo principal: Y. Peças nomeadas conforme CONTRACT.md (TRANSFORMADOR).
import { useMemo } from 'react';
import type * as THREE from 'three';
import { Instance, Instances } from '@react-three/drei';
import { BoltRing, Box, Flange, Lathe, M, Part, Pipe, SpinningFan, XCyl, YCyl, ZCyl, type V3 } from './kit';

const BASE = 0.42; // fundo do tanque
const TH = 3.2; // altura do tanque
const TOP = BASE + TH;
const TW = 4.2; // largura (X)
const TD = 2.4; // profundidade (Z)

function shedProfile(h: number, n: number, rCore: number, rShed: number): [number, number][] {
  const p: [number, number][] = [[0.001, 0], [rCore + 0.04, 0]];
  const step = h / n;
  for (let i = 0; i < n; i++) {
    const y = i * step;
    p.push([rCore, y + step * 0.15]);
    p.push([rShed * (i % 2 ? 0.86 : 1), y + step * 0.35]);
    p.push([rShed * (i % 2 ? 0.84 : 0.98), y + step * 0.48]);
    p.push([rCore, y + step * 0.62]);
  }
  p.push([rCore, h]);
  p.push([0.001, h]);
  return p;
}

function Bushing({ p, h, rCore, rShed, n, mat }: { p: V3; h: number; rCore: number; rShed: number; n: number; mat: THREE.Material }) {
  const prof = useMemo(() => shedProfile(h, n, rCore, rShed), [h, n, rCore, rShed]);
  const [x, y, z] = p;
  return (
    <group>
      {/* torreta + flange de montagem */}
      <YCyl r={rShed * 0.9} len={0.42} x={x} y={y + 0.21} z={z} mat={M.paint('#7b8a8f', 0.4)} />
      <Flange r={rShed * 1.05} t={0.06} axis="y" pos={[x, y + 0.44, z]} bolts={10} />
      <Lathe profile={prof} pos={[x, y + 0.47, z]} mat={mat} seg={36} />
      {/* terminal */}
      <YCyl r={rCore * 0.9} len={0.16} x={x} y={y + 0.47 + h + 0.08} z={z} mat={M.steel()} />
      <YCyl r={rCore * 0.45} len={0.28} x={x} y={y + 0.47 + h + 0.3} z={z} mat={M.brass()} />
      <mesh position={[x, y + 0.47 + h + 0.48, z]} material={M.chrome()}>
        <sphereGeometry args={[rCore * 0.7, 16, 12]} />
      </mesh>
    </group>
  );
}


export function TransformerModel() {
  const coverBolts = useMemo(() => {
    const out: V3[] = [];
    for (let i = 0; i <= 20; i++) {
      const x = -TW / 2 - 0.05 + ((TW + 0.1) * i) / 20;
      out.push([x, TOP + 0.07, TD / 2 + 0.06], [x, TOP + 0.07, -TD / 2 - 0.06]);
    }
    for (let i = 1; i < 10; i++) {
      const z = -TD / 2 - 0.05 + ((TD + 0.1) * i) / 10;
      out.push([TW / 2 + 0.06, TOP + 0.07, z], [-TW / 2 - 0.06, TOP + 0.07, z]);
    }
    return out;
  }, []);
  const finsBack = useMemo(() => Array.from({ length: 22 }, (_, i) => -1.55 + i * 0.148), []);
  const finsLeft = useMemo(() => Array.from({ length: 11 }, (_, i) => -0.8 + i * 0.16), []);

  return (
    <group>
      {/* base de concreto + bacia de contenção com brita */}
      <Box s={[9.2, 0.16, 7.6]} p={[-0.3, -0.08, -0.6]} mat={M.concrete()} />
      <Box s={[8.6, 0.04, 7.0]} p={[-0.3, 0.02, -0.6]} mat={M.rock('#2b3335')} />
      {[-0.7, 0.7].map((z) => (
        <Box key={z} s={[5.4, 0.18, 0.18]} p={[0, 0.11, z]} mat={M.darkSteel()} />
      ))}

      {/* ---------------- tanque ---------------- */}
      <Part name="tanque" shell pin={[0.8, 2.6, TD / 2 + 0.1]}>
        <Box s={[TW, TH, TD]} p={[0, BASE + TH / 2, 0]} mat={M.paint('#6d7f86', 0.5)} />
        <Box s={[TW + 0.2, 0.2, TD + 0.2]} p={[0, BASE + 0.1, 0]} mat={M.paint('#5d6e74')} />
        {/* reforços verticais */}
        {[-1.65, -0.825, 0, 0.825, 1.65].map((x) =>
          [1, -1].map((s) => <Box key={`${x}${s}`} s={[0.14, TH - 0.1, 0.12]} p={[x, BASE + TH / 2, s * (TD / 2 + 0.06)]} mat={M.paint('#62747b', 0.5)} />),
        )}
        {[-0.6, 0.6].map((z) => [1, -1].map((s) => <Box key={`${z}${s}`} s={[0.12, TH - 0.1, 0.14]} p={[s * (TW / 2 + 0.06), BASE + TH / 2, z]} mat={M.paint('#62747b', 0.5)} />))}
        {/* tampa aparafusada */}
        <Box s={[TW + 0.24, 0.14, TD + 0.24]} p={[0, TOP, 0]} mat={M.paint('#5d6e74', 0.45)} />
        <Instances limit={coverBolts.length} material={M.chrome()}>
          <cylinderGeometry args={[0.03, 0.03, 0.08, 6]} />
          {coverBolts.map((p, i) => (
            <Instance key={i} position={p} />
          ))}
        </Instances>
        {/* olhais de içamento + rodas */}
        {[-1, 1].map((sx) =>
          [-1, 1].map((sz) => (
            <group key={`${sx}${sz}`}>
              <Box s={[0.12, 0.3, 0.1]} p={[sx * (TW / 2 - 0.2), TOP + 0.2, sz * (TD / 2 + 0.05)]} mat={M.paint('#5d6e74')} />
              <ZCyl r={0.16} len={0.12} x={sx * 1.9} y={0.2} z={sz * 0.7} mat={M.darkSteel()} />
            </group>
          )),
        )}
        {/* placa de identificação + aterramento */}
        <Box s={[0.5, 0.34, 0.02]} p={[-0.4, 1.6, TD / 2 + 0.13]} mat={M.chrome()} />
        <Box s={[0.12, 0.05, 0.02]} p={[1.5, 0.75, TD / 2 + 0.13]} mat={M.copper()} />
        {/* interno: núcleo trifásico + enrolamentos */}
        <group userData={{ internal: true }}>
          {[-1.25, 0, 1.25].map((x) => (
            <group key={x}>
              <Box s={[0.32, 2.5, 0.32]} p={[x, BASE + 1.6, 0]} mat={M.paint('#8a9599', 0.6)} />
              <YCyl r={0.52} len={2.1} x={x} y={BASE + 1.6} mat={M.copper()} seg={36} />
              <YCyl r={0.42} len={2.16} x={x} y={BASE + 1.6} mat={M.paint('#d7b17a', 0.6)} seg={36} />
              {[0.7, 1.1, 1.5, 1.9, 2.3].map((y) => (
                <YCyl key={y} r={0.55} len={0.03} x={x} y={BASE + y} mat={M.paint('#a17040', 0.5)} seg={36} />
              ))}
            </group>
          ))}
          <Box s={[3.0, 0.3, 0.34]} p={[0, BASE + 2.95, 0]} mat={M.paint('#8a9599', 0.6)} />
          <Box s={[3.0, 0.3, 0.34]} p={[0, BASE + 0.25, 0]} mat={M.paint('#8a9599', 0.6)} />
        </group>
      </Part>

      {/* ---------------- buchas de AT ---------------- */}
      <Part name="bucha_at" explode={[0, 1.8, 0]} pin={[1.25, 6.9, -0.35]}>
        {[-1.25, 0, 1.25].map((x) => (
          <Bushing key={x} p={[x, TOP + 0.07, -0.35]} h={2.3} rCore={0.11} rShed={0.24} n={14} mat={M.porcelain()} />
        ))}
      </Part>

      {/* ---------------- buchas de BT ---------------- */}
      <Part name="bucha_bt" explode={[0, 1.1, 0.7]} pin={[-1.9, 5.3, 2.0]} pinAt={[-1.4, TOP + 1.3, 0.75]}>
        {[-1.4, -0.7, 0, 0.7].map((x) => (
          <Bushing key={x} p={[x, TOP + 0.07, 0.75]} h={0.85} rCore={0.09} rShed={0.18} n={5} mat={M.porcelainGray()} />
        ))}
        {/* barramentos de BT */}
        {[-1.4, -0.7, 0].map((x) => (
          <Pipe key={x} pts={[[x, TOP + 1.75, 0.75], [x, TOP + 1.95, 0.75], [x, TOP + 1.95, 2.4]]} r={0.05} rc={0.12} mat={M.copper()} />
        ))}
      </Part>

      {/* ---------------- comutador sob carga ---------------- */}
      <Part name="oltc" explode={[1.7, 0, 0]} pin={[TW / 2 + 0.6, 3.6, 0.6]}>
        <Box s={[0.85, 2.3, 1.5]} p={[TW / 2 + 0.47, BASE + 1.85, 0.2]} mat={M.paint('#6d7f86', 0.5)} />
        <Box s={[0.95, 0.12, 1.6]} p={[TW / 2 + 0.47, BASE + 3.04, 0.2]} mat={M.paint('#5d6e74')} />
        <BoltRing r={0.28} n={10} size={0.025} axis="y" pos={[TW / 2 + 0.47, BASE + 3.12, 0.2]} />
        <YCyl r={0.32} len={0.25} x={TW / 2 + 0.47} y={BASE + 3.24} z={0.2} mat={M.paint('#7b8a8f')} />
        {/* acionamento motorizado */}
        <Box s={[0.6, 1.1, 0.75]} p={[TW / 2 + 1.25, 1.35, 0.55]} mat={M.paint('#8c9ba0', 0.4)} />
        <Box s={[0.02, 0.9, 0.6]} p={[TW / 2 + 1.56, 1.35, 0.55]} mat={M.paint('#7b8a8f')} />
        <ZCyl r={0.03} len={0.1} x={TW / 2 + 1.58} y={1.45} z={0.82} seg={8} mat={M.chrome()} />
        <XCyl r={0.06} len={0.04} x={TW / 2 + 1.58} y={1.7} z={0.4} seg={16} mat={M.glow('#00B378', 1.4)} />
        <YCyl r={0.03} len={1.5} x={TW / 2 + 1.25} y={2.65} z={0.55} mat={M.chrome()} />
        <Box s={[0.18, 0.18, 0.18]} p={[TW / 2 + 1.25, 3.45, 0.55]} mat={M.darkSteel()} />
        <XCyl r={0.03} len={0.6} x={TW / 2 + 0.95} y={3.45} z={0.55} mat={M.chrome()} />
      </Part>

      {/* ---------------- radiadores ---------------- */}
      <Part name="radiador" explode={[-0.6, 0, -1.4]} pin={[-3.4, 3.6, 1.5]} pinAt={[-2.95, 2.9, 0.6]}>
        {/* banco traseiro */}
        <Instances limit={finsBack.length} material={M.paint('#7c8d93', 0.45)}>
          <boxGeometry args={[0.05, 2.5, 0.62]} />
          {finsBack.map((x) => (
            <Instance key={x} position={[x, BASE + 1.65, -TD / 2 - 0.85]} />
          ))}
        </Instances>
        <XCyl r={0.09} len={3.4} x={0} y={BASE + 2.95} z={-TD / 2 - 0.85} mat={M.paint('#6d7f86')} />
        <XCyl r={0.09} len={3.4} x={0} y={BASE + 0.35} z={-TD / 2 - 0.85} mat={M.paint('#6d7f86')} />
        {[-1, 1].map((sx) =>
          [BASE + 2.95, BASE + 0.35].map((y) => (
            <group key={`${sx}${y}`}>
              <ZCyl r={0.08} len={0.62} x={sx * 1.2} y={y} z={-TD / 2 - 0.36} mat={M.paint('#6d7f86')} />
              <Flange r={0.14} t={0.05} axis="z" pos={[sx * 1.2, y, -TD / 2 - 0.12]} bolts={6} />
              <mesh position={[sx * 1.2, y + 0.14, -TD / 2 - 0.36]} material={M.red()}>
                <boxGeometry args={[0.12, 0.05, 0.05]} />
              </mesh>
            </group>
          )),
        )}
        {/* banco lateral */}
        <Instances limit={finsLeft.length} material={M.paint('#7c8d93', 0.45)}>
          <boxGeometry args={[0.62, 2.5, 0.05]} />
          {finsLeft.map((z) => (
            <Instance key={z} position={[-TW / 2 - 0.85, BASE + 1.65, z]} />
          ))}
        </Instances>
        <ZCyl r={0.09} len={1.8} x={-TW / 2 - 0.85} y={BASE + 2.95} z={0} mat={M.paint('#6d7f86')} />
        <ZCyl r={0.09} len={1.8} x={-TW / 2 - 0.85} y={BASE + 0.35} z={0} mat={M.paint('#6d7f86')} />
        {[BASE + 2.95, BASE + 0.35].map((y) => (
          <XCyl key={y} r={0.08} len={0.62} x={-TW / 2 - 0.36} y={y} z={0} mat={M.paint('#6d7f86')} />
        ))}
      </Part>

      {/* ---------------- ventiladores (ONAF) ---------------- */}
      <Part name="ventiladores" explode={[-0.4, -0.2, -2.4]} pin={[0, 1.1, -TD / 2 - 1.75]}>
        {[-1.05, 0, 1.05].map((x, i) => (
          <group key={x}>
            <SpinningFan r={0.4} pos={[x, BASE + 1.4, -TD / 2 - 1.36]} rot={[Math.PI / 2, 0, 0]} speed={9 + i} />
            <ZCyl r={0.13} len={0.22} x={x} y={BASE + 1.4} z={-TD / 2 - 1.55} mat={M.paint('#365a6e')} />
            <Box s={[0.05, 0.9, 0.05]} p={[x - 0.45, BASE + 1.4, -TD / 2 - 1.3]} mat={M.darkSteel()} />
          </group>
        ))}
        {[-0.45, 0.45].map((z, i) => (
          <group key={z}>
            <SpinningFan r={0.36} pos={[-TW / 2 - 1.36, BASE + 1.4, z]} rot={[0, 0, Math.PI / 2]} speed={8 + i} />
            <XCyl r={0.12} len={0.22} x={-TW / 2 - 1.55} y={BASE + 1.4} z={z} mat={M.paint('#365a6e')} />
          </group>
        ))}
      </Part>

      {/* ---------------- conservador ---------------- */}
      <Part name="conservador" explode={[0, 1.6, -0.4]} pin={[-2.6, 5.9, -1.05]} pinAt={[-1.62, TOP + 1.25, -1.05]}>
        <XCyl r={0.45} len={2.8} x={-0.2} y={TOP + 1.25} z={-1.05} mat={M.paint('#6d7f86', 0.45)} />
        {[-1.6, 1.2].map((x) => (
          <XCyl key={x} r={0.47} len={0.06} x={x} y={TOP + 1.25} z={-1.05} mat={M.paint('#5d6e74')} />
        ))}
        {[-1.2, 0.8].map((x) => (
          <group key={x}>
            <Box s={[0.1, 1.1, 0.1]} p={[x, TOP + 0.6, -1.05]} mat={M.paint('#5d6e74')} />
            <Box s={[0.5, 0.06, 0.12]} p={[x, TOP + 0.83, -1.05]} r={[0, 0, 0]} mat={M.paint('#5d6e74')} />
          </group>
        ))}
        {/* indicador de nível */}
        <XCyl r={0.18} len={0.06} x={-1.66} y={TOP + 1.25} z={-1.05} mat={M.chrome()} />
        <XCyl r={0.15} len={0.07} x={-1.67} y={TOP + 1.25} z={-1.05} mat={M.glow('#E8F1F2', 0.8)} />
        {/* secador de ar (sílica) */}
        <Pipe pts={[[-1.0, TOP + 0.85, -1.05], [-1.0, TOP + 0.55, -1.05], [-1.0, TOP + 0.55, -1.45], [-1.0, 2.6, -1.45]]} r={0.03} rc={0.08} />
        <YCyl r={0.1} len={0.4} x={-1.0} y={2.35} z={-1.45} mat={M.glass()} />
        <YCyl r={0.08} len={0.36} x={-1.0} y={2.35} z={-1.45} mat={M.paint('#e88a2a', 0.7)} />
      </Part>

      {/* ---------------- relé Buchholz + monitor DGA ---------------- */}
      <Part name="buchholz" explode={[1.1, 0.9, 0]} pin={[1.55, 5.0, -0.5]}>
        <Pipe pts={[[1.0, TOP + 0.85, -1.05], [1.0, TOP + 0.6, -1.05], [1.0, TOP + 0.6, -0.4], [1.0, TOP + 0.07, -0.4]]} r={0.06} rc={0.12} />
        <Box s={[0.3, 0.28, 0.3]} p={[1.0, TOP + 0.6, -0.72]} mat={M.paint('#8c9ba0', 0.4)} />
        <Flange r={0.12} t={0.05} axis="z" pos={[1.0, TOP + 0.6, -0.9]} bolts={6} />
        <Flange r={0.12} t={0.05} axis="z" pos={[1.0, TOP + 0.6, -0.54]} bolts={6} />
        <XCyl r={0.07} len={0.02} x={1.16} y={TOP + 0.6} z={-0.72} seg={16} mat={M.glass()} />
        <Box s={[0.14, 0.1, 0.14]} p={[1.0, TOP + 0.79, -0.72]} mat={M.darkSteel()} />
        {/* monitor DGA online */}
        <Box s={[0.55, 0.65, 0.3]} p={[1.65, TOP + 0.4, 0.0]} mat={M.paint('#d6dde0', 0.4)} />
        <Box s={[0.36, 0.22, 0.01]} p={[1.65, TOP + 0.5, 0.16]} mat={M.glow('#00B4D8', 0.9)} />
      </Part>

      {/* painel de controle (estático) */}
      <Box s={[1.0, 1.4, 0.45]} p={[-1.4, 1.2, TD / 2 + 0.45]} mat={M.paint('#8c9ba0', 0.4)} />
      <Box s={[0.02, 1.2, 0.4]} p={[-0.89, 1.2, TD / 2 + 0.45]} mat={M.paint('#7b8a8f')} />
      <Pipe pts={[[-1.4, 1.9, TD / 2 + 0.45], [-1.4, 2.3, TD / 2 + 0.45], [-1.4, 2.3, TD / 2 + 0.14]]} r={0.035} rc={0.08} mat={M.darkSteel()} />
    </group>
  );
}
