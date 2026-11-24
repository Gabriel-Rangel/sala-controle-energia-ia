// C-201 — trem de compressão centrífugo acionado por motor elétrico, sobre skid.
// Eixo principal: X. Peças nomeadas conforme CONTRACT.md (COMPRESSOR).
import { useMemo } from 'react';
import { Instance, Instances } from '@react-three/drei';
import { BladeRow, BoltRing, Box, Flange, IBeam, Lathe, M, Part, Pipe, SpinningFan, XCyl, YCyl, ZCyl, type V3 } from './kit';

const AX = 1.45; // altura da linha de centro do eixo

function Pedestal({ x, w = 0.5 }: { x: number; w?: number }) {
  return (
    <group>
      <Box s={[w, AX - 0.45 - 0.2, 0.9]} p={[x, 0.45 + (AX - 0.65) / 2, 0]} mat={M.paint('#4b5c62')} />
      <Box s={[w + 0.12, 0.06, 1.0]} p={[x, 0.48, 0]} mat={M.darkSteel()} />
      {[-0.38, 0.38].map((z) => (
        <YCyl key={z} r={0.03} len={0.08} x={x + w / 2 - 0.06} y={0.53} z={z} seg={6} mat={M.chrome()} />
      ))}
    </group>
  );
}

function BearingHousing({ x, r = 0.36, len = 0.45 }: { x: number; r?: number; len?: number }) {
  return (
    <group>
      <Pedestal x={x} />
      <XCyl r={r} len={len} x={x} y={AX} mat={M.paint('#55666c', 0.5)} />
      <Box s={[len + 0.08, 0.05, r * 2 + 0.16]} p={[x, AX, 0]} mat={M.darkSteel()} />
      {[-1, 1].map((sz) =>
        [-1, 1].map((sx) => <YCyl key={`${sx}${sz}`} r={0.025} len={0.12} x={x + sx * len * 0.32} y={AX + 0.04} z={sz * (r + 0.04)} seg={6} mat={M.chrome()} />),
      )}
      {/* sondas de proximidade X/Y a 45° */}
      {[0.785, -0.785].map((a) => (
        <mesh key={a} position={[x, AX + Math.cos(a) * (r + 0.06), Math.sin(a) * (r + 0.06)]} rotation={[-a, 0, 0]} material={M.brass()}>
          <cylinderGeometry args={[0.025, 0.025, 0.16, 8]} />
        </mesh>
      ))}
      {/* linha de óleo */}
      <Pipe pts={[[x - 0.1, AX + r - 0.02, 0.1], [x - 0.1, AX + r + 0.25, 0.1], [x - 0.1, AX + r + 0.25, 0.62], [x - 0.1, 0.5, 0.62]]} r={0.028} rc={0.08} mat={M.copper()} />
    </group>
  );
}

export function CompressorModel() {
  const impellers = useMemo(() => [0.15, 0.6, 1.05, 1.5, 1.95], []);
  const ribs = useMemo(() => Array.from({ length: 14 }, (_, i) => -4.85 + i * 0.19), []);
  return (
    <group position={[-0.2, 0, 0.6]}>
      {/* fundação */}
      <Box s={[13.5, 0.12, 9.4]} p={[0.2, -0.06, -1.6]} mat={M.concrete()} />

      {/* ---------------- skid ---------------- */}
      <Part name="skid" explode={[0, -1.1, 0]} pin={[-5.6, 0.9, 1.5]}>
        <IBeam len={12} h={0.42} w={0.22} pos={[0, 0.21, 1.4]} />
        <IBeam len={12} h={0.42} w={0.22} pos={[0, 0.21, -1.4]} />
        {[-5.8, -4.2, -2.6, -1.0, 0.6, 2.2, 3.8, 5.4].map((x) => (
          <IBeam key={x} len={2.6} h={0.36} w={0.16} pos={[x, 0.2, 0]} rot={[0, Math.PI / 2, 0]} />
        ))}
        <Box s={[12, 0.04, 3.0]} p={[0, 0.43, 0]} mat={M.paint('#2c383c', 0.85)} />
        {/* cantoneiras de borda em amarelo de segurança */}
        {[1.5, -1.5].map((z) => (
          <Box key={z} s={[12, 0.06, 0.06]} p={[0, 0.47, z]} mat={M.safety()} />
        ))}
        {[
          [-6, 1.4],
          [6, 1.4],
          [-6, -1.4],
          [6, -1.4],
        ].map(([x, z], i) => (
          <group key={i}>
            <Box s={[0.12, 0.3, 0.06]} p={[x, 0.55, z]} mat={M.safety()} />
            <ZCyl r={0.05} len={0.08} x={x} y={0.64} z={z} seg={10} mat={M.darkSteel()} />
          </group>
        ))}
        {/* eletrocalha */}
        <Box s={[5, 0.08, 0.3]} p={[-3.5, 0.5, -1.25]} mat={M.steel()} />
      </Part>

      {/* ---------------- motor elétrico ---------------- */}
      <Part name="motor" explode={[-3.2, 0, 0]} pin={[-3.6, 3.35, 0.4]}>
        <XCyl r={0.95} len={2.7} x={-3.6} y={AX} mat={M.paint('#365a6e')} />
        <Instances limit={ribs.length} material={M.paint('#2f5062')}>
          <cylinderGeometry args={[1.02, 1.02, 0.05, 40]} />
          {ribs.map((x) => (
            <Instance key={x} position={[x, AX, 0]} rotation={[0, 0, Math.PI / 2]} />
          ))}
        </Instances>
        <XCyl r={0.62} rb={0.9} len={0.3} x={-2.1} y={AX} mat={M.paint('#365a6e')} />
        <XCyl r={0.9} rb={0.7} len={0.3} x={-5.1} y={AX} mat={M.paint('#365a6e')} />
        {/* capota do ventilador com grade */}
        <XCyl r={0.78} len={0.5} x={-5.5} y={AX} mat={M.paint('#2a4655')} />
        {[0.25, 0.45, 0.65].map((r) => (
          <mesh key={r} position={[-5.76, AX, 0]} rotation={[0, Math.PI / 2, 0]} material={M.darkSteel()}>
            <torusGeometry args={[r, 0.02, 6, 36]} />
          </mesh>
        ))}
        {/* trocador ar-ar no topo (TEAAC) */}
        <Box s={[2.3, 0.7, 1.5]} p={[-3.6, AX + 1.25, 0]} mat={M.paint('#3e6376')} />
        {Array.from({ length: 9 }).map((_, i) => (
          <Box key={i} s={[0.03, 0.55, 1.52]} p={[-4.6 + i * 0.25, AX + 1.25, 0]} mat={M.paint('#2c4a59')} />
        ))}
        {/* caixa de terminais + eletroduto */}
        <Box s={[0.7, 0.6, 0.45]} p={[-3.2, AX + 0.15, 1.12]} mat={M.paint('#365a6e')} />
        <BoltRing r={0.26} n={8} size={0.022} axis="z" pos={[-3.2, AX + 0.15, 1.36]} />
        <Pipe pts={[[-3.2, AX - 0.15, 1.2], [-3.2, 0.62, 1.2], [-3.2, 0.62, -1.15]]} r={0.05} rc={0.12} mat={M.darkSteel()} />
        {/* pés */}
        {[-4.6, -2.6].map((x) =>
          [-0.75, 0.75].map((z) => <Box key={`${x}${z}`} s={[0.42, 0.55, 0.3]} p={[x, 0.73, z]} mat={M.paint('#2f4f60')} />),
        )}
        <XCyl r={0.12} len={0.4} x={-1.85} y={AX} mat={M.chrome()} />
        {/* placa de identificação */}
        <Box s={[0.35, 0.2, 0.01]} p={[-3.9, AX + 0.15, 0.97]} mat={M.chrome()} />
      </Part>

      {/* ---------------- acoplamento ---------------- */}
      <Part name="acoplamento" explode={[-1.6, 0.5, 0]} pin={[-1.42, 2.15, 0.25]}>
        <XCyl r={0.24} len={0.22} x={-1.62} y={AX} mat={M.steel()} />
        <XCyl r={0.24} len={0.22} x={-1.22} y={AX} mat={M.steel()} />
        <XCyl r={0.32} len={0.04} x={-1.5} y={AX} mat={M.darkSteel()} />
        <XCyl r={0.32} len={0.04} x={-1.34} y={AX} mat={M.darkSteel()} />
        <XCyl r={0.1} len={0.2} x={-1.42} y={AX} mat={M.chrome()} />
        <BoltRing r={0.27} n={8} size={0.02} axis="x" pos={[-1.53, AX, 0]} />
        {/* proteção do acoplamento */}
        <mesh position={[-1.42, AX, 0]} rotation={[0, 0, Math.PI / 2]} material={M.safety()}>
          <cylinderGeometry args={[0.5, 0.5, 0.95, 32, 1, true, -Math.PI / 2, Math.PI]} />
        </mesh>
        <Box s={[0.95, 0.04, 1.0]} p={[-1.42, AX - 0.02, 0]} mat={M.safety()} />
      </Part>

      {/* ---------------- mancais ---------------- */}
      <Part name="mancal_la" explode={[-0.9, 0, 0]} pin={[-0.9, 2.0, 1.9]} pinAt={[-0.85, AX + 0.2, 0.38]}>
        <BearingHousing x={-0.85} />
      </Part>
      <Part name="mancal_loa" explode={[1.0, 0, 0]} pin={[3.3, 3.4, 1.5]} pinAt={[3.05, AX + 0.38, 0.15]}>
        <BearingHousing x={3.05} />
      </Part>
      <Part name="mancal_axial" explode={[2.0, 0, 0]} pin={[4.9, 2.4, 1.2]} pinAt={[3.8, AX + 0.3, 0.3]}>
        <Pedestal x={3.65} w={0.45} />
        <XCyl r={0.48} len={0.42} x={3.65} y={AX} mat={M.paint('#55666c', 0.5)} />
        <XCyl r={0.32} rb={0.42} len={0.16} x={3.94} y={AX} mat={M.paint('#4b5c62')} />
        <BoltRing r={0.42} n={12} size={0.024} axis="x" pos={[3.87, AX, 0]} />
        <Pipe pts={[[3.65, AX + 0.46, -0.1], [3.65, AX + 0.75, -0.1], [3.65, AX + 0.75, -0.62], [3.65, 0.5, -0.62]]} r={0.03} rc={0.08} mat={M.copper()} />
        <ZCyl r={0.03} len={0.18} x={3.78} y={AX + 0.3} z={0.4} seg={8} mat={M.brass()} />
      </Part>

      {/* ---------------- carcaça (barril) + rotor interno ---------------- */}
      <Part name="carcaca" shell explode={[0, 0.25, 0]} pin={[1.05, 2.95, 0.9]}>
        <XCyl r={0.92} len={2.4} x={1.05} y={AX} mat={M.paint('#6a7f7c')} />
        <XCyl r={1.04} len={0.2} x={-0.2} y={AX} mat={M.paint('#5e7370')} />
        <XCyl r={1.04} len={0.2} x={2.3} y={AX} mat={M.paint('#5e7370')} />
        <BoltRing r={0.96} n={24} size={0.035} axis="x" pos={[-0.31, AX, 0]} />
        <BoltRing r={0.96} n={24} size={0.035} axis="x" pos={[2.41, AX, 0]} />
        {/* bocais de sucção e descarga */}
        <YCyl r={0.33} len={0.75} x={0.3} y={AX + 1.1} mat={M.paint('#6a7f7c')} />
        <Flange r={0.46} t={0.09} axis="y" pos={[0.3, AX + 1.5, 0]} bolts={16} />
        <YCyl r={0.27} len={0.75} x={1.85} y={AX + 1.05} mat={M.paint('#6a7f7c')} />
        <Flange r={0.4} t={0.09} axis="y" pos={[1.85, AX + 1.45, 0]} bolts={12} />
        {/* pés de apoio */}
        {[-0.05, 2.15].map((x) =>
          [-0.72, 0.72].map((z) => <Box key={`${x}${z}`} s={[0.3, AX - 0.5, 0.26]} p={[x, 0.45 + (AX - 0.5) / 2, z]} mat={M.paint('#4b5c62')} />),
        )}
        {/* interno: eixo + impelidores (visível no raio-X) */}
        <group userData={{ internal: true }}>
          <XCyl r={0.1} len={6.2} x={0.95} y={AX} mat={M.chrome()} />
          {impellers.map((x) => (
            <group key={x}>
              <Lathe
                profile={[
                  [0.12, -0.1],
                  [0.62, -0.03],
                  [0.66, 0.0],
                  [0.62, 0.05],
                  [0.18, 0.12],
                ]}
                pos={[x, AX, 0]}
                rot={[0, 0, -Math.PI / 2]}
                mat={M.steel()}
                seg={36}
              />
              <BladeRow x={x} y={AX} r0={0.2} r1={0.6} n={14} chord={0.12} twist={0.9} mat={M.brass()} />
            </group>
          ))}
        </group>
      </Part>

      {/* ---------------- selo seco (cartuchos + painel de gás de selagem) ---------------- */}
      <Part name="selo_seco" explode={[0, 1.3, 0.4]} pin={[2.3, 1.0, 2.1]} pinAt={[2.62, AX - 0.1, 0.3]}>
        {[-0.42, 2.62].map((x) => (
          <group key={x}>
            <XCyl r={0.3} len={0.22} x={x} y={AX} mat={M.steel()} />
            <XCyl r={0.33} len={0.04} x={x - 0.06} y={AX} mat={M.brass()} />
            <XCyl r={0.33} len={0.04} x={x + 0.06} y={AX} mat={M.brass()} />
            <YCyl r={0.035} len={0.3} x={x} y={AX + 0.42} seg={8} mat={M.steel()} />
          </group>
        ))}
        {/* painel de gás de selagem */}
        <Box s={[1.1, 1.25, 0.32]} p={[1.05, 1.1, 1.3]} mat={M.paint('#8c9ba0', 0.5)} />
        {[0.7, 1.05, 1.4].map((x, i) => (
          <group key={x}>
            <ZCyl r={0.08} len={0.04} x={x} y={1.45} z={1.48} seg={20} mat={M.chrome()} />
            <ZCyl r={0.065} len={0.045} x={x} y={1.45} z={1.49} seg={20} mat={M.glow(i === 1 ? '#FE5F45' : '#E8F1F2', 0.9)} />
          </group>
        ))}
        <Box s={[0.9, 0.25, 0.04]} p={[1.05, 0.95, 1.47]} mat={M.darkSteel()} />
        <Pipe pts={[[0.6, 1.72, 1.2], [0.6, 2.0, 1.2], [-0.42, 2.0, 1.2], [-0.42, 2.0, 0.0], [-0.42, AX + 0.55, 0]]} r={0.022} rc={0.07} mat={M.steel()} />
        <Pipe pts={[[1.5, 1.72, 1.2], [1.5, 2.05, 1.2], [2.62, 2.05, 1.2], [2.62, 2.05, 0.0], [2.62, AX + 0.55, 0]]} r={0.022} rc={0.07} mat={M.steel()} />
      </Part>

      {/* ---------------- tubulação de processo (estática) ---------------- */}
      <Pipe pts={[[-6.2, 4.05, 1.75], [0.3, 4.05, 1.75], [0.3, 4.05, 0], [0.3, AX + 1.55, 0]]} r={0.26} rc={0.55} mat={M.paint('#7f9196', 0.4)} />
      <Pipe pts={[[1.85, AX + 1.5, 0], [1.85, 3.75, 0], [1.85, 3.75, -3.3], [4.75, 3.75, -3.3], [4.75, 3.3, -3.3]]} r={0.22} rc={0.45} mat={M.paint('#7f9196', 0.4)} />
      <Pipe pts={[[-0.75, 3.3, -3.3], [-0.75, 3.75, -3.3], [-6.2, 3.75, -3.3]]} r={0.22} rc={0.4} mat={M.paint('#7f9196', 0.4)} />
      {[
        [-5.6, 4.05, 1.75],
        [-5.6, 3.75, -3.3],
      ].map(([x, y, z], i) => (
        <group key={i}>
          <YCyl r={0.08} len={y - 0.26} x={x} y={(y - 0.26) / 2} z={z} mat={M.paint('#33444a')} />
          <Box s={[0.6, 0.08, 0.5]} p={[x, y - 0.27, z]} mat={M.paint('#33444a')} />
        </group>
      ))}
      <Flange r={0.36} axis="x" pos={[-6.2, 4.05, 1.75]} bolts={12} />
      <Flange r={0.32} axis="x" pos={[-6.2, 3.75, -3.3]} bolts={12} />

      {/* ---------------- válvula anti-surge na linha de reciclo ---------------- */}
      <Pipe pts={[[-2.2, 3.75, -3.3], [-2.2, 4.65, -3.3], [-2.2, 4.65, 1.75], [-2.2, 4.05, 1.75]]} r={0.14} rc={0.3} mat={M.paint('#7f9196', 0.4)} />
      <Part name="anti_surge" explode={[0, 1.6, 0]} pin={[-2.2, 6.15, -0.75]}>
        <AntiSurgeValve pos={[-2.2, 4.65, -0.75]} />
      </Part>

      {/* ---------------- resfriador a ar (fin-fan) ---------------- */}
      <Part name="resfriador" explode={[0, 0.6, -2.2]} pin={[2.0, 3.85, -4.3]}>
        {[
          [-0.6, -2.45],
          [4.6, -2.45],
          [-0.6, -4.15],
          [4.6, -4.15],
          [2.0, -2.45],
          [2.0, -4.15],
        ].map(([x, z], i) => (
          <Box key={i} s={[0.16, 2.6, 0.16]} p={[x, 1.3, z]} mat={M.paint('#33444a')} />
        ))}
        <Box s={[5.4, 0.12, 0.12]} p={[2.0, 1.2, -2.45]} mat={M.paint('#33444a')} />
        <Box s={[5.4, 0.12, 0.12]} p={[2.0, 1.2, -4.15]} mat={M.paint('#33444a')} />
        {/* feixe tubular aletado */}
        <Box s={[5.0, 0.42, 1.8]} p={[2.0, 2.85, -3.3]} mat={M.paint('#7e8e92', 0.6)} />
        {Array.from({ length: 22 }).map((_, i) => (
          <Box key={i} s={[0.02, 0.44, 1.82]} p={[-0.4 + i * 0.23, 2.85, -3.3]} mat={M.steel()} />
        ))}
        {/* cabeçotes */}
        <Box s={[0.32, 0.6, 1.95]} p={[-0.65, 2.95, -3.3]} mat={M.paint('#6a7f7c')} />
        <Box s={[0.32, 0.6, 1.95]} p={[4.65, 2.95, -3.3]} mat={M.paint('#6a7f7c')} />
        {[-3.0, -3.6].map((z) =>
          [0, 1, 2, 3, 4].map((k) => <ZCyl key={`${z}${k}`} r={0.035} len={0.05} x={-0.82} y={2.75 + k * 0.1} z={z} seg={6} mat={M.chrome()} />),
        )}
        {/* plenum + ventiladores de tiragem forçada */}
        <Box s={[5.0, 0.5, 1.8]} p={[2.0, 2.4, -3.3]} mat={M.paint('#33444a')} />
        <SpinningFan r={0.75} pos={[0.85, 2.05, -3.3]} speed={7} />
        <SpinningFan r={0.75} pos={[3.15, 2.05, -3.3]} speed={6.3} />
        {[0.85, 3.15].map((x) => (
          <group key={x}>
            <YCyl r={0.22} len={0.4} x={x} y={1.65} z={-3.3} mat={M.paint('#365a6e')} />
            <YCyl r={0.05} len={0.4} x={x} y={1.9} z={-3.3} mat={M.chrome()} />
          </group>
        ))}
      </Part>
    </group>
  );
}

function AntiSurgeValve({ pos }: { pos: V3 }) {
  const [x, y, z] = pos;
  return (
    <group>
      {/* corpo globo + flanges no eixo Z */}
      <mesh position={[x, y, z]} material={M.red()} castShadow>
        <sphereGeometry args={[0.28, 28, 20]} />
      </mesh>
      <ZCyl r={0.17} len={0.8} x={x} y={y} z={z} mat={M.red()} />
      <Flange r={0.27} t={0.07} axis="z" pos={[x, y, z - 0.42]} bolts={8} />
      <Flange r={0.27} t={0.07} axis="z" pos={[x, y, z + 0.42]} bolts={8} />
      {/* castelo + yoke */}
      <YCyl r={0.12} len={0.35} x={x} y={y + 0.4} mat={M.red()} />
      <Flange r={0.18} t={0.05} axis="y" pos={[x, y + 0.6, z]} bolts={6} />
      {[-0.12, 0.12].map((dx) => (
        <Box key={dx} s={[0.04, 0.42, 0.06]} p={[x + dx, y + 0.84, z]} mat={M.darkSteel()} />
      ))}
      <YCyl r={0.025} len={0.45} x={x} y={y + 0.84} mat={M.chrome()} />
      {/* atuador de diafragma */}
      <Lathe
        profile={[
          [0.02, 0],
          [0.32, 0.03],
          [0.4, 0.12],
          [0.4, 0.16],
          [0.32, 0.25],
          [0.02, 0.28],
        ]}
        pos={[x, y + 1.05, z]}
        mat={M.safety()}
      />
      <BoltRing r={0.38} n={16} size={0.02} axis="y" pos={[x, y + 1.19, z]} />
      {/* posicionador */}
      <Box s={[0.22, 0.26, 0.16]} p={[x + 0.3, y + 0.82, z]} mat={M.paint('#d6dde0', 0.4)} />
      <ZCyl r={0.05} len={0.02} x={x + 0.3} y={y + 0.86} z={z + 0.09} seg={16} mat={M.glow('#00B4D8', 1.2)} />
      <Pipe pts={[[x + 0.3, y + 0.95, z], [x + 0.3, y + 1.15, z], [x + 0.05, y + 1.15, z]]} r={0.012} rc={0.04} mat={M.copper()} />
    </group>
  );
}
