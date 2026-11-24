// TG-01 — turbina a gás heavy-duty + gerador síncrono (pacote de geração).
// Eixo principal: X. Peças nomeadas conforme CONTRACT.md (TURBINA_GAS).
import { useMemo } from 'react';
import type * as THREE from 'three';
import { Instance, Instances } from '@react-three/drei';
import { BladeRow, BoltRing, Box, Flange, Lathe, M, Part, Pipe, XCyl, YCyl, ZCyl, type V3 } from './kit';

const AX = 2.0;

function Pedestal({ x, h = AX - 0.35, w = 0.6, d = 1.2 }: { x: number; h?: number; w?: number; d?: number }) {
  return <Box s={[w, h, d]} p={[x, 0.35 + h / 2 - 0.2, 0]} mat={M.paint('#44555b')} />;
}

/** Cone/tronco ao longo de X via lathe (perfil r,x). */
function XLathe({ profile, x, mat, seg = 48 }: { profile: [number, number][]; x: number; mat: THREE.Material; seg?: number }) {
  return <Lathe profile={profile} pos={[x, AX, 0]} rot={[0, 0, -Math.PI / 2]} mat={mat} seg={seg} />;
}

function Valve({ p, axis = 'x', body = M.paint('#8c9ba0') }: { p: V3; axis?: 'x' | 'z'; body?: THREE.Material }) {
  const [x, y, z] = p;
  return (
    <group>
      <mesh position={p} material={body}>
        <sphereGeometry args={[0.16, 20, 14]} />
      </mesh>
      {axis === 'x' ? (
        <>
          <Flange r={0.16} t={0.05} axis="x" pos={[x - 0.2, y, z]} bolts={6} />
          <Flange r={0.16} t={0.05} axis="x" pos={[x + 0.2, y, z]} bolts={6} />
        </>
      ) : (
        <>
          <Flange r={0.16} t={0.05} axis="z" pos={[x, y, z - 0.2]} bolts={6} />
          <Flange r={0.16} t={0.05} axis="z" pos={[x, y, z + 0.2]} bolts={6} />
        </>
      )}
      <YCyl r={0.05} len={0.35} x={x} y={y + 0.3} z={z} mat={M.darkSteel()} />
      <YCyl r={0.17} len={0.28} x={x} y={y + 0.6} z={z} mat={M.safety()} />
    </group>
  );
}


export function TurbineModel() {
  const compStages = useMemo(() => Array.from({ length: 9 }, (_, i) => ({ x: 0.45 + i * 0.4, r1: 1.0 - i * 0.045 })), []);
  const turbStages = useMemo(() => [5.65, 6.05, 6.45, 6.85].map((x, i) => ({ x, r1: 1.05 + i * 0.09 })), []);
  const cans = useMemo(() => Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2), []);
  const filters = useMemo(() => {
    const out: V3[] = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) out.push([-2.32, 6.55 + r * 0.55, -1.5 + c * 0.6]);
    return out;
  }, []);
  const hoods = useMemo(() => Array.from({ length: 5 }, (_, i) => 6.45 + i * 0.48), []);
  const splitBolts = useMemo(() => Array.from({ length: 16 }, (_, i) => 0.4 + i * 0.27), []);

  return (
    <group position={[-1.2, 0, 0]}>
      {/* fundação + baseplate */}
      <Box s={[22, 0.14, 10]} p={[1.2, -0.07, 1]} mat={M.concrete()} />
      <Box s={[17.5, 0.35, 3.2]} p={[0.5, 0.175, 0]} mat={M.paint('#2c383c', 0.8)} />
      {[1.62, -1.62].map((z) => (
        <Box key={z} s={[17.5, 0.06, 0.06]} p={[0.5, 0.38, z]} mat={M.safety()} />
      ))}

      {/* ---------------- gerador ---------------- */}
      <Part name="gerador" explode={[-3.4, 0, 0]} pin={[-4.9, 5.0, 0.6]}>
        <XCyl r={1.55} len={4.2} x={-4.9} y={AX + 0.1} mat={M.paint('#3f6170')} seg={48} />
        {[-6.6, -5.5, -4.35, -3.2].map((x) => (
          <XCyl key={x} r={1.62} len={0.12} x={x} y={AX + 0.1} mat={M.paint('#35525f')} />
        ))}
        <XCyl r={1.2} rb={1.55} len={0.35} x={-2.62} y={AX + 0.1} mat={M.paint('#3f6170')} />
        <XCyl r={1.55} rb={1.1} len={0.35} x={-7.18} y={AX + 0.1} mat={M.paint('#3f6170')} />
        {/* excitatriz */}
        <XCyl r={0.6} len={0.9} x={-7.8} y={AX + 0.1} mat={M.paint('#35525f')} />
        <Pedestal x={-7.8} h={1.25} w={0.7} />
        {/* resfriador do gerador (topo) */}
        <Box s={[3.2, 0.9, 2.3]} p={[-4.9, AX + 2.05, 0]} mat={M.paint('#4a6e7c')} />
        {Array.from({ length: 12 }).map((_, i) => (
          <Box key={i} s={[0.04, 0.7, 2.32]} p={[-6.3 + i * 0.255, AX + 2.05, 0]} mat={M.paint('#36535f')} />
        ))}
        <Pipe pts={[[-6.3, AX + 2.3, 1.15], [-6.3, AX + 2.3, 1.8], [-6.3, 0.4, 1.8]]} r={0.07} rc={0.15} mat={M.paint('#2d6c8a')} />
        <Pipe pts={[[-3.5, AX + 2.3, 1.15], [-3.5, AX + 2.3, 1.8], [-3.5, 0.4, 1.8]]} r={0.07} rc={0.15} mat={M.paint('#2d6c8a')} />
        {/* cubículo de terminais + barramento de fase isolada */}
        <Box s={[1.4, 1.1, 1.0]} p={[-4.6, 0.95, -1.9]} mat={M.paint('#3f6170')} />
        {[-5.0, -4.6, -4.2].map((x) => (
          <Pipe key={x} pts={[[x, 1.5, -2.2], [x, 1.5, -3.4], [x, 3.0, -3.4]]} r={0.12} rc={0.2} mat={M.paint('#8c9ba0')} />
        ))}
        {[-6.2, -3.6].map((x) => [-1.05, 1.05].map((z) => <Box key={`${x}${z}`} s={[0.5, 0.9, 0.35]} p={[x, 0.8, z]} mat={M.paint('#35525f')} />))}
        <Box s={[0.5, 0.3, 0.01]} p={[-4.9, AX + 0.3, 1.66]} mat={M.chrome()} />
      </Part>

      {/* eixo de carga (estático) */}
      <XCyl r={0.18} len={1.9} x={-1.6} y={AX} mat={M.chrome()} />
      <XCyl r={0.32} len={0.12} x={-1.95} y={AX} mat={M.steel()} />
      <BoltRing r={0.26} n={10} size={0.02} axis="x" pos={[-1.88, AX, 0]} />

      {/* ---------------- mancal nº 1 ---------------- */}
      <Part name="mancal_1" explode={[-1.2, 0, 0]} pin={[-1.5, 4.3, 2.0]} pinAt={[-1.1, AX + 0.45, 0.3]}>
        <Pedestal x={-1.1} w={0.55} />
        <XCyl r={0.48} len={0.5} x={-1.1} y={AX} mat={M.paint('#55666c', 0.5)} />
        <Box s={[0.58, 0.05, 1.1]} p={[-1.1, AX, 0]} mat={M.darkSteel()} />
        <Pipe pts={[[-1.2, AX + 0.45, 0.1], [-1.2, AX + 0.8, 0.1], [-1.2, AX + 0.8, 0.85], [-1.2, 0.4, 0.85]]} r={0.035} rc={0.1} mat={M.copper()} />
        <mesh position={[-1.1, AX + 0.36, 0.36]} rotation={[-0.785, 0, 0]} material={M.brass()}>
          <cylinderGeometry args={[0.03, 0.03, 0.2, 8]} />
        </mesh>
      </Part>

      {/* ---------------- entrada de ar: casa de filtros + duto + plenum ---------------- */}
      <Part name="entrada_ar" explode={[0, 2.2, 0]} pin={[-0.6, 9.4, 1.6]}>
        <Box s={[1.5, 2.6, 2.6]} p={[-0.45, AX + 0.6, 0]} mat={M.paint('#5d7178')} />
        <Lathe profile={[[0.75, 0], [0.95, 0.1], [1.05, 0.3]]} pos={[0.32, AX, 0]} rot={[0, 0, -Math.PI / 2]} mat={M.steel()} />
        <Box s={[1.6, 2.6, 2.2]} p={[-0.6, 5.0, 0]} mat={M.paint('#6a7f84')} />
        {[4.0, 5.0, 6.0].map((y) => (
          <Box key={y} s={[1.7, 0.08, 2.3]} p={[-0.6, y - 0.4, 0]} mat={M.paint('#55666c')} />
        ))}
        {/* casa de filtros */}
        <Box s={[3.4, 2.6, 4.0]} p={[-0.6, 7.6, 0]} mat={M.paint('#7a8d92')} />
        <Box s={[3.6, 0.12, 4.2]} p={[-0.6, 8.95, 0]} mat={M.paint('#5d7178')} />
        <Instances limit={filters.length} material={M.paint('#c3ccce', 0.7)}>
          <cylinderGeometry args={[0.2, 0.2, 0.08, 18]} />
          {filters.map((p, i) => (
            <Instance key={i} position={p} rotation={[0, 0, Math.PI / 2]} />
          ))}
        </Instances>
        {/* coifas de proteção contra chuva */}
        {hoods.map((y) => (
          <Box key={y} s={[0.45, 0.04, 4.1]} p={[-2.45, y, 0]} r={[0, 0, -0.6]} mat={M.paint('#5d7178')} />
        ))}
        {/* escada de acesso */}
        <Box s={[0.05, 6.5, 0.05]} p={[1.25, 3.3, 1.9]} mat={M.safety()} />
        <Box s={[0.05, 6.5, 0.05]} p={[1.25, 3.3, 1.5]} mat={M.safety()} />
        {Array.from({ length: 16 }).map((_, i) => (
          <Box key={i} s={[0.03, 0.03, 0.4]} p={[1.25, 0.4 + i * 0.4, 1.7]} mat={M.safety()} />
        ))}
      </Part>

      {/* ---------------- compressor axial ---------------- */}
      <Part name="compressor_axial" shell explode={[0, 0.9, 0]} pin={[1.7, 4.6, 2.4]} pinAt={[2.0, AX + 0.8, 0.75]}>
        <XLathe
          x={0.35}
          profile={[
            [1.12, 0],
            [1.16, 0.1],
            [1.1, 1.5],
            [0.98, 3.0],
            [0.95, 3.85],
          ]}
          mat={M.paint('#7d8f93', 0.38)}
        />
        {/* flange de partição horizontal */}
        {[1, -1].map((s) => (
          <Box key={s} s={[3.8, 0.08, 0.14]} p={[2.25, AX, s * 1.08]} r={[0, s * 0.04, 0]} mat={M.paint('#6c7e82')} />
        ))}
        <Instances limit={splitBolts.length * 2} material={M.chrome()}>
          <cylinderGeometry args={[0.035, 0.035, 0.1, 6]} />
          {splitBolts.flatMap((x) => [1, -1].map((s) => <Instance key={`${x}${s}`} position={[x, AX + 0.08, s * (1.13 - (x - 0.4) * 0.04)]} />))}
        </Instances>
        {/* válvulas de sangria */}
        <Pipe pts={[[2.6, AX + 0.95, 0.3], [2.6, AX + 1.5, 0.3], [4.6, AX + 1.5, 0.3]]} r={0.09} rc={0.2} mat={M.steel()} />
        <Flange r={0.16} axis="y" pos={[2.6, AX + 0.97, 0.3]} bolts={6} />
        {/* interno: rotor + estágios */}
        <group userData={{ internal: true }}>
          <XCyl r={0.42} rb={0.5} len={4} x={2.3} y={AX} mat={M.steel()} />
          {compStages.map((s) => (
            <BladeRow key={s.x} x={s.x} y={AX} r0={0.45} r1={s.r1} n={28} chord={0.14} twist={0.7} mat={M.steel()} />
          ))}
        </group>
      </Part>

      {/* ---------------- câmaras de combustão (can-annular) ---------------- */}
      <Part name="camara_combustao" explode={[0, 1.5, 0]} pin={[4.4, 5.9, 2.2]} pinAt={[4.7, AX + 1.35, 0.5]}>
        <XCyl r={1.22} len={1.4} x={4.9} y={AX} mat={M.paint('#6f7f84', 0.4)} />
        <BoltRing r={1.18} n={28} size={0.03} axis="x" pos={[4.18, AX, 0]} />
        {cans.map((a) => {
          const y = AX + Math.cos(a) * 1.4;
          const z = Math.sin(a) * 1.4;
          return (
            <group key={a}>
              <mesh position={[4.7, y, z]} rotation={[a, 0, Math.PI / 2 + 0.35]} material={M.paint('#8b9ba0', 0.35)} castShadow>
                <cylinderGeometry args={[0.2, 0.22, 1.05, 18]} />
              </mesh>
              <mesh position={[4.2, AX + Math.cos(a) * 1.57, Math.sin(a) * 1.57]} rotation={[a, 0, Math.PI / 2]} material={M.steel()}>
                <cylinderGeometry args={[0.24, 0.24, 0.08, 18]} />
              </mesh>
              <mesh position={[4.1, AX + Math.cos(a) * 1.57, Math.sin(a) * 1.57]} rotation={[a, 0, Math.PI / 2]} material={M.brass()}>
                <cylinderGeometry args={[0.08, 0.08, 0.16, 10]} />
              </mesh>
            </group>
          );
        })}
        {/* anel distribuidor de gás combustível */}
        <mesh position={[3.95, AX, 0]} rotation={[0, Math.PI / 2, 0]} material={M.paint('#d9a21b')}>
          <torusGeometry args={[1.62, 0.06, 10, 64]} />
        </mesh>
        {/* interno: chama */}
        <group userData={{ internal: true }}>
          {cans.map((a) => (
            <mesh key={a} position={[4.8, AX + Math.cos(a) * 1.15, Math.sin(a) * 1.15]} rotation={[a, 0, Math.PI / 2 + 0.35]} material={M.glow('#FF7A3D', 1.6)}>
              <coneGeometry args={[0.12, 0.7, 10]} />
            </mesh>
          ))}
        </group>
      </Part>

      {/* ---------------- turbina ---------------- */}
      <Part name="turbina" shell explode={[0, 1.0, 0]} pin={[6.6, 5.0, 3.0]} pinAt={[6.3, AX + 1.0, 0.9]}>
        <XLathe
          x={5.6}
          profile={[
            [1.25, 0],
            [1.32, 0.4],
            [1.45, 1.0],
            [1.55, 1.45],
          ]}
          mat={M.paint('#8a7f72', 0.35)}
        />
        <BoltRing r={1.36} n={30} size={0.035} axis="x" pos={[5.62, AX, 0]} />
        {[1, -1].map((s) => (
          <Box key={s} s={[1.45, 0.08, 0.12]} p={[6.32, AX, s * 1.45]} mat={M.paint('#776d61')} />
        ))}
        <Pipe pts={[[5.9, AX + 1.3, -0.3], [5.9, AX + 1.75, -0.3], [3.4, AX + 1.75, -0.3], [3.4, AX + 1.0, -0.3]]} r={0.07} rc={0.18} mat={M.steel()} />
        <group userData={{ internal: true }}>
          <XCyl r={0.55} rb={0.62} len={1.6} x={6.25} y={AX} mat={M.steel()} />
          {turbStages.map((s) => (
            <BladeRow key={s.x} x={s.x} y={AX} r0={0.6} r1={s.r1} n={34} chord={0.16} twist={-0.8} mat={M.paint('#c9b287', 0.3)} />
          ))}
        </group>
      </Part>

      {/* ---------------- mancal nº 2 (no frame de exaustão) ---------------- */}
      <Part name="mancal_2" explode={[0.9, 0, 0]} pin={[8.2, 1.4, 3.4]} pinAt={[7.3, AX - 1.1, 1.1]}>
        <XCyl r={1.62} len={0.36} x={7.3} y={AX} mat={M.paint('#6f6559', 0.45)} open />
        <mesh position={[7.3, AX, 0]} rotation={[0, Math.PI / 2, 0]} material={M.paint('#6f6559', 0.45)}>
          <torusGeometry args={[1.62, 0.08, 10, 64]} />
        </mesh>
        <XCyl r={0.46} len={0.5} x={7.3} y={AX} mat={M.paint('#55666c', 0.5)} />
        {Array.from({ length: 6 }).map((_, i) => {
          const a = (i / 6) * Math.PI * 2 + 0.26;
          return <Box key={i} s={[0.18, 1.15, 0.12]} p={[7.3, AX + Math.cos(a) * 1.03, Math.sin(a) * 1.03]} r={[a, 0, 0]} mat={M.paint('#6f6559')} />;
        })}
        <Pedestal x={7.3} h={0.55} w={0.7} d={2.6} />
        <Pipe pts={[[7.3, AX - 0.5, 0.2], [7.3, 0.6, 0.2], [7.3, 0.6, 1.6]]} r={0.04} rc={0.12} mat={M.copper()} />
      </Part>

      {/* ---------------- exaustão: difusor + coletor + chaminé ---------------- */}
      <Part name="exaustao" explode={[2.0, 0, 0]} pin={[11.4, 9.2, 0.6]}>
        <XLathe
          x={7.5}
          profile={[
            [1.6, 0],
            [1.75, 0.8],
            [1.95, 1.8],
          ]}
          mat={M.paint('#8c8378', 0.5)}
        />
        <BoltRing r={1.66} n={30} size={0.035} axis="x" pos={[7.52, AX, 0]} />
        <Box s={[2.3, 3.8, 4.0]} p={[10.45, 2.25, 0]} mat={M.paint('#7b736a', 0.55)} />
        {[9.6, 10.45, 11.3].map((x) => (
          <Box key={x} s={[0.1, 3.85, 4.05]} p={[x, 2.25, 0]} mat={M.paint('#655e56')} />
        ))}
        <YCyl r={1.15} rb={1.35} len={4.8} x={10.45} y={6.55} mat={M.paint('#7b736a', 0.55)} />
        {[5.0, 6.6, 8.2].map((y) => (
          <YCyl key={y} r={1.24 - (y - 5) * 0.02} len={0.1} x={10.45} y={y} mat={M.paint('#655e56')} />
        ))}
        <mesh position={[10.45, 9.0, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.glow('#FFAB00', 0.8)}>
          <torusGeometry args={[1.08, 0.04, 8, 48]} />
        </mesh>
      </Part>

      {/* ---------------- skid de gás combustível ---------------- */}
      <Part name="skid_gas" explode={[0, 0, 2.2]} pin={[2.6, 3.2, 5.6]} pinAt={[2.65, 1.6, 4.4]}>
        <Box s={[4.6, 0.25, 2.0]} p={[3.6, 0.125, 4.1]} mat={M.paint('#2c383c', 0.8)} />
        {[1.6, 5.6].map((x) => [3.15, 5.05].map((z) => <Box key={`${x}${z}`} s={[0.08, 1.6, 0.08]} p={[x, 1.05, z]} mat={M.safety()} />))}
        <Box s={[4.1, 0.06, 0.06]} p={[3.6, 1.85, 5.05]} mat={M.safety()} />
        {/* filtros separadores (coalescedores) */}
        {[2.2, 3.1].map((x) => (
          <group key={x}>
            <YCyl r={0.36} len={1.7} x={x} y={1.15} z={4.4} mat={M.paint('#9aa7ab', 0.35)} />
            <mesh position={[x, 2.0, 4.4]} material={M.paint('#9aa7ab', 0.35)}>
              <sphereGeometry args={[0.36, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
            <Flange r={0.42} t={0.06} axis="y" pos={[x, 1.75, 4.4]} bolts={10} />
            <ZCyl r={0.06} len={0.12} x={x} y={1.4} z={4.06} mat={M.glass()} />
          </group>
        ))}
        {/* trem de válvulas: bloqueio, razão, controle */}
        <Pipe pts={[[1.4, 0.9, 3.6], [5.9, 0.9, 3.6]]} r={0.09} mat={M.paint('#d9a21b')} />
        <Valve p={[3.9, 0.9, 3.6]} />
        <Valve p={[4.6, 0.9, 3.6]} body={M.red()} />
        <Valve p={[5.3, 0.9, 3.6]} />
        <ZCyl r={0.08} len={0.06} x={4.25} y={1.2} z={3.6} seg={16} mat={M.glow('#00B4D8', 1.1)} />
        {/* linha até o anel distribuidor */}
        <Pipe pts={[[5.9, 0.9, 3.6], [6.3, 0.9, 3.6], [6.3, 0.9, 2.0], [3.95, 0.9, 2.0], [3.95, AX - 1.62, 0.05]]} r={0.08} rc={0.25} mat={M.paint('#d9a21b')} />
        <Pipe pts={[[1.4, 0.9, 3.6], [0.8, 0.9, 3.6], [0.8, 0.9, 6.0]]} r={0.09} rc={0.25} mat={M.paint('#d9a21b')} />
        <Flange r={0.18} axis="z" pos={[0.8, 0.9, 6.0]} bolts={8} />
      </Part>
    </group>
  );
}
