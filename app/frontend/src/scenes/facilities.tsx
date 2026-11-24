// Instalações procedurais da cadeia gas-to-wire (visão geral).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Blk, Cyl, Flame, PAL, bodyMat, edgeMat, glowMat } from './primitives';

type V3 = [number, number, number];

// ---------------- Upstream ----------------
function Pumpjack({ position, rot = 0, phase = 0 }: { position: V3; rot?: number; phase?: number }) {
  const beam = useRef<THREE.Group>(null);
  const crank = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 1.6 + phase;
    if (beam.current) beam.current.rotation.z = 0.22 * Math.sin(t);
    if (crank.current) crank.current.rotation.z = -t;
  });
  return (
    <group position={position} rotation={[0, rot, 0]}>
      <Blk size={[3.6, 0.25, 1.1]} position={[0, 0, 0]} color={PAL.bodyDark} />
      {/* poste sansão (A-frame) */}
      <Blk size={[0.18, 2.1, 0.18]} position={[0.1, 0.25, 0.38]} rotation={[0.18, 0, 0.05]} />
      <Blk size={[0.18, 2.1, 0.18]} position={[0.1, 0.25, -0.38]} rotation={[-0.18, 0, 0.05]} />
      {/* viga balancim + cabeça de cavalo */}
      <group ref={beam} position={[0.1, 2.35, 0]}>
        <Blk size={[3.2, 0.24, 0.24]} position={[0, -0.12, 0]} color={PAL.body2} />
        <mesh position={[-1.75, -0.2, 0]} material={bodyMat('#7a3a2f', '#2a0d08')}>
          <boxGeometry args={[0.35, 0.85, 0.36]} />
        </mesh>
        <lineSegments position={[-1.75, -0.2, 0]} material={edgeMat(PAL.accent, 0.8)}>
          <edgesGeometry args={[new THREE.BoxGeometry(0.35, 0.85, 0.36)]} />
        </lineSegments>
      </group>
      {/* manivela + contrapesos */}
      <group ref={crank} position={[1.35, 0.85, 0]}>
        <Blk size={[0.9, 0.22, 0.5]} position={[0.3, -0.11, 0]} color="#244f59" />
      </group>
      <Blk size={[0.5, 0.75, 0.6]} position={[1.35, 0.25, 0]} color={PAL.bodyDark} />
      {/* haste polida + cabeça de poço */}
      <mesh position={[-1.65, 0.9, 0]} material={glowMat('#9fe8f5', 1.1)}>
        <cylinderGeometry args={[0.03, 0.03, 1.3, 6]} />
      </mesh>
      <Cyl r={0.22} h={0.45} position={[-1.65, 0, 0]} color="#244f59" />
    </group>
  );
}

function Wellhead({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <Cyl r={0.42} h={0.18} position={[0, 0, 0]} color={PAL.bodyDark} />
      <Cyl r={0.2} h={1.1} position={[0, 0.18, 0]} color="#285866" />
      <Cyl r={0.12} h={0.9} position={[0, 0.65, 0]} rotation={[0, 0, Math.PI / 2]} color="#285866" />
      <mesh position={[0, 1.38, 0]} material={glowMat('#00B4D8', 1.6)}>
        <sphereGeometry args={[0.1, 8, 8]} />
      </mesh>
    </group>
  );
}

function Tank({ position, r = 1.4, h = 1.8 }: { position: V3; r?: number; h?: number }) {
  return (
    <group position={position}>
      <Cyl r={r} h={h} seg={20} color={PAL.body} />
      <mesh position={[0, h, 0]} material={bodyMat(PAL.body2)} scale={[1, 0.25, 1]}>
        <sphereGeometry args={[r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
    </group>
  );
}

export function FieldOnshore({ seed = 0 }: { seed?: number }) {
  const jacks = useMemo(
    () =>
      [
        [-3.4, -2.6, 0.3],
        [2.8, -3.2, -0.4],
        [-2.2, 3.4, 0.9],
        [3.6, 2.6, -1.2],
      ].map(([x, z, r], i) => ({ x, z, r: r + seed, ph: i * 1.7 + seed })),
    [seed],
  );
  return (
    <group>
      <Blk size={[12, 0.12, 11]} position={[0, 0, 0]} color="#0e272d" edgeOpacity={0.3} />
      {jacks.map((j, i) => (
        <Pumpjack key={i} position={[j.x, 0.12, j.z]} rot={j.r} phase={j.ph} />
      ))}
      <Wellhead position={[0.6, 0.12, 0.2]} />
      <Wellhead position={[-0.8, 0.12, -0.6]} />
      <Tank position={[4.2, 0.12, -0.2]} r={1.1} h={1.6} />
      <Tank position={[4.2, 0.12, -2.2 + 4.2]} r={0.9} h={1.3} />
      <Blk size={[2.2, 1.2, 1.4]} position={[-4.3, 0.12, 0.2]} color={PAL.body2} />
      <Cyl r={0.14} h={5} position={[-5.2, 0.12, -4.2]} color="#3c7a87" />
      <Flame position={[-5.2, 5.1, -4.2]} scale={1.3} />
    </group>
  );
}

export function FieldOffshore() {
  const derrick = useMemo(() => {
    const s: number[] = [];
    const H = 7;
    const lv = [0, 1.75, 3.5, 5.25, 7];
    const half = (y: number) => 1.1 - (0.85 * y) / H;
    for (let i = 0; i < lv.length; i++) {
      const y = lv[i];
      const h = half(y);
      const q = [
        [-h, y, -h],
        [h, y, -h],
        [h, y, h],
        [-h, y, h],
      ];
      for (let k = 0; k < 4; k++) s.push(...q[k], ...q[(k + 1) % 4]);
      if (i < lv.length - 1) {
        const y2 = lv[i + 1];
        const h2 = half(y2);
        const q2 = [
          [-h2, y2, -h2],
          [h2, y2, -h2],
          [h2, y2, h2],
          [-h2, y2, h2],
        ];
        for (let k = 0; k < 4; k++) s.push(...q[k], ...q2[k], ...q[k], ...q2[(k + 1) % 4]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
    return g;
  }, []);
  return (
    <group>
      {/* jaqueta */}
      {[
        [-3, -2.4],
        [3, -2.4],
        [-3, 2.4],
        [3, 2.4],
      ].map(([x, z], i) => (
        <Cyl key={i} r={0.32} rb={0.5} h={3.2} position={[x, -0.6, z]} color={PAL.bodyDark} />
      ))}
      <Blk size={[8, 0.35, 6.4]} position={[0, 2.6, 0]} color={PAL.body2} />
      <Blk size={[7, 1.4, 5.4]} position={[0, 2.95, 0]} color={PAL.body} />
      <Blk size={[7.4, 0.25, 5.8]} position={[0, 4.35, 0]} color={PAL.body2} />
      <Blk size={[3.2, 1.4, 2.6]} position={[-1.6, 4.6, -1.1]} color={PAL.body} />
      <Blk size={[2.2, 1.0, 2.0]} position={[2.2, 4.6, 1.3]} color={PAL.body} />
      {/* torre de perfuração */}
      <lineSegments geometry={derrick} position={[1.6, 4.6, -1.2]} material={edgeMat('#5fe3f5', 0.85)} />
      {/* heliponto */}
      <group position={[-2.6, 6.1, 1.8]}>
        <Cyl r={1.5} h={0.12} seg={8} color="#16424b" />
        <mesh position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]} material={glowMat('#FFAB00', 1.4)}>
          <ringGeometry args={[0.9, 1.0, 24]} />
        </mesh>
      </group>
      <Cyl r={0.12} h={1.6} position={[-2.6, 4.6, 1.8]} color={PAL.bodyDark} />
      {/* lança do flare */}
      <group position={[5.23, 5.95, -2.6]} rotation={[0, 0, -0.75]}>
        <Cyl r={0.1} h={4.2} color="#3c7a87" />
      </group>
      <Flame position={[6.7, 7.4, -2.6]} scale={1.4} />
    </group>
  );
}

// ---------------- Midstream ----------------
function Fan({ position, r = 0.7 }: { position: V3; r?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 6;
  });
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={edgeMat('#5fe3f5', 0.7)}>
        <ringGeometry args={[r * 0.95, r, 24]} />
      </mesh>
      <group ref={ref}>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[0, (i * Math.PI) / 2, 0.25]} position={[0, 0.02, 0]} material={bodyMat('#3c7a87')}>
            <boxGeometry args={[r * 1.8, 0.03, 0.16]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export function CompressionStation() {
  return (
    <group>
      <Blk size={[12, 0.12, 10]} position={[0, 0, 0]} color="#0e272d" edgeOpacity={0.3} />
      {/* galpão dos compressores */}
      <Blk size={[6.4, 2.6, 3.6]} position={[-1.6, 0.12, -2.2]} color={PAL.body} />
      <mesh position={[-1.6, 2.72 + 0.4, -2.2]} rotation={[0, 0, 0]} material={bodyMat(PAL.body2)}>
        <boxGeometry args={[6.6, 0.12, 3.8]} />
      </mesh>
      {/* pacotes de compressão expostos */}
      {[-3.2, 0.2].map((x, i) => (
        <group key={i} position={[x, 0.12, 1.6]}>
          <Blk size={[2.8, 0.25, 1.4]} color={PAL.bodyDark} />
          <Cyl r={0.45} h={1.6} position={[-0.6, 0.75, 0]} rotation={[0, 0, Math.PI / 2]} color="#26606c" />
          <Cyl r={0.55} h={1.0} position={[0.75, 0.8, 0]} rotation={[0, 0, Math.PI / 2]} color="#2f6f7c" />
          <Cyl r={0.12} h={1.1} position={[0.75, 1.2, 0]} color="#2f6f7c" />
        </group>
      ))}
      {/* vasos depuradores */}
      {[3.2, 4.4].map((x, i) => (
        <group key={i} position={[x, 0.12, -2.6]}>
          <Cyl r={0.5} h={3} seg={16} color={PAL.body2} />
          <mesh position={[0, 3, 0]} material={bodyMat(PAL.body2)}>
            <sphereGeometry args={[0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
        </group>
      ))}
      {/* air cooler elevado */}
      <group position={[3.6, 0.12, 1.8]}>
        {[
          [-1.5, -1.1],
          [1.5, -1.1],
          [-1.5, 1.1],
          [1.5, 1.1],
        ].map(([x, z], i) => (
          <Blk key={i} size={[0.14, 2, 0.14]} position={[x, 0, z]} color={PAL.bodyDark} />
        ))}
        <Blk size={[3.4, 0.5, 2.6]} position={[0, 2, 0]} color="#1b4d58" />
        <Fan position={[-0.8, 2.55, 0]} />
        <Fan position={[0.8, 2.55, 0]} />
      </group>
      {/* vent stack */}
      <Cyl r={0.16} h={5.5} position={[-5.2, 0.12, 3.6]} color={PAL.bodyDark} />
      <mesh position={[-5.2, 5.7, 3.6]} material={glowMat('#FE5F45', 2)}>
        <sphereGeometry args={[0.14, 8, 8]} />
      </mesh>
    </group>
  );
}

// ---------------- Geração ----------------
function CoolingTower({ position }: { position: V3 }) {
  const geo = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const y = t * 6;
      const r = 2.4 - 1.25 * Math.sin(t * Math.PI * 0.82) + 0.15 * t;
      pts.push(new THREE.Vector2(r, y));
    }
    return new THREE.LatheGeometry(pts, 28);
  }, []);
  const edges = useMemo(() => new THREE.EdgesGeometry(geo, 12), [geo]);
  const steam = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!steam.current) return;
    steam.current.children.forEach((c, i) => {
      const t = (clock.elapsedTime * 0.25 + i / 5) % 1;
      c.position.y = 6.2 + t * 4;
      c.position.x = t * 1.2;
      const s = 0.8 + t * 1.8;
      c.scale.setScalar(s);
      ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.16 * (1 - t);
    });
  });
  return (
    <group position={position}>
      <mesh geometry={geo} material={bodyMat('#16404a')} />
      <lineSegments geometry={edges} material={edgeMat('#37d4ec', 0.28)} />
      <group ref={steam}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshBasicMaterial color="#cfe7ea" transparent opacity={0.1} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Stack({ position, h = 8 }: { position: V3; h?: number }) {
  return (
    <group position={position}>
      <Cyl r={0.55} rb={0.7} h={h} seg={16} color={PAL.body2} />
      {[0.35, 0.7].map((f) => (
        <mesh key={f} position={[0, h * f + 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]} material={glowMat('#FE5F45', 0.9)}>
          <torusGeometry args={[0.6 - 0.1 * f, 0.05, 6, 20]} />
        </mesh>
      ))}
      <mesh position={[0, h + 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} material={glowMat('#FFAB00', 1.4)}>
        <ringGeometry args={[0.38, 0.52, 20]} />
      </mesh>
    </group>
  );
}

export function PowerPlant() {
  return (
    <group>
      <Blk size={[16, 0.12, 13]} position={[0, 0, 0]} color="#0e272d" edgeOpacity={0.3} />
      {/* casa de máquinas */}
      <Blk size={[9, 3.4, 4]} position={[-1.5, 0.12, -1.2]} color={PAL.body} />
      <Blk size={[9.2, 0.25, 4.2]} position={[-1.5, 3.52, -1.2]} color={PAL.body2} />
      {/* entradas de ar das TGs */}
      <Blk size={[1.8, 1.8, 1.6]} position={[-4.4, 3.52, -1.2]} color="#1b4d58" />
      <Blk size={[1.8, 1.8, 1.6]} position={[-0.8, 3.52, -1.2]} color="#1b4d58" />
      {/* HRSGs + chaminés */}
      <Blk size={[2.2, 4.4, 2.6]} position={[4.4, 0.12, -2.4]} color={PAL.body2} />
      <Blk size={[2.2, 4.4, 2.6]} position={[4.4, 0.12, 0.6]} color={PAL.body2} />
      <Stack position={[6.2, 0.12, -2.4]} h={9} />
      <Stack position={[6.2, 0.12, 0.6]} h={9} />
      {/* torre de resfriamento */}
      <CoolingTower position={[-4.6, 0.12, 3.6]} />
      {/* transformadores elevadores */}
      {[0.4, 2.4].map((x, i) => (
        <group key={i} position={[x, 0.12, 3.4]}>
          <Blk size={[1.4, 1.2, 1.1]} color="#1d4f5a" />
          {[-0.4, 0, 0.4].map((bx) => (
            <Cyl key={bx} r={0.06} h={0.7} position={[bx, 1.2, 0]} color="#7aa7b0" />
          ))}
        </group>
      ))}
      <Blk size={[1.6, 1.2, 1.2]} position={[4.8, 0.12, 4]} color={PAL.body} />
    </group>
  );
}

// ---------------- Distribuição ----------------
function Gantry({ position, w = 4 }: { position: V3; w?: number }) {
  const geo = useMemo(() => {
    const s: number[] = [];
    const h = 2.6;
    for (const x of [-w / 2, w / 2]) {
      s.push(x, 0, -0.2, x, h, -0.2, x, 0, 0.2, x, h, 0.2, x, 0, -0.2, x, h * 0.5, 0.2, x, h * 0.5, -0.2, x, h, 0.2);
    }
    s.push(-w / 2, h, -0.2, w / 2, h, -0.2, -w / 2, h, 0.2, w / 2, h, 0.2);
    for (let i = 0; i < 6; i++) {
      const x0 = -w / 2 + (w * i) / 6;
      const x1 = -w / 2 + (w * (i + 1)) / 6;
      s.push(x0, h, -0.2, x1, h, 0.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
    return g;
  }, [w]);
  return <lineSegments geometry={geo} position={position} material={edgeMat('#5fe3f5', 0.75)} />;
}

function MiniTrafo({ position, hot }: { position: V3; hot?: boolean }) {
  return (
    <group position={position}>
      <Blk size={[1.5, 1.3, 1.1]} color={hot ? '#3b2a2a' : '#1d4f5a'} edge={hot ? '#FE5F45' : undefined} edgeOpacity={hot ? 0.9 : undefined} />
      {[-0.95, 0.95].map((x) => (
        <Blk key={x} size={[0.35, 1.0, 0.9]} position={[x, 0.15, 0]} color="#163f48" />
      ))}
      {[-0.45, 0, 0.45].map((bx) => (
        <Cyl key={bx} r={0.07} h={0.8} position={[bx, 1.3, 0]} color="#8fb7bf" />
      ))}
    </group>
  );
}

export function Substation({ hot }: { hot?: boolean }) {
  const fence = useMemo(() => {
    const W = 5.4;
    const D = 4.4;
    const s: number[] = [];
    const n = 12;
    const corners = [
      [-W, -D],
      [W, -D],
      [W, D],
      [-W, D],
    ];
    for (let k = 0; k < 4; k++) {
      const [x0, z0] = corners[k];
      const [x1, z1] = corners[(k + 1) % 4];
      s.push(x0, 0.9, z0, x1, 0.9, z1, x0, 0.2, z0, x1, 0.2, z1);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const x = x0 + (x1 - x0) * t;
        const z = z0 + (z1 - z0) * t;
        s.push(x, 0, z, x, 0.9, z);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s, 3));
    return g;
  }, []);
  return (
    <group>
      <Blk size={[11, 0.1, 9]} position={[0, 0, 0]} color="#0e272d" edgeOpacity={0.25} />
      <lineSegments geometry={fence} material={edgeMat('#37d4ec', 0.35)} />
      <Gantry position={[-1.5, 0.1, -2.6]} w={5} />
      <Gantry position={[-1.5, 0.1, 0.2]} w={5} />
      <MiniTrafo position={[-2.6, 0.1, 2.4]} hot={hot} />
      <MiniTrafo position={[0.2, 0.1, 2.4]} />
      <Blk size={[2.4, 1.6, 2]} position={[3.4, 0.1, -1.6]} color={PAL.body} />
      {[-3.8, -2.6, -1.4, -0.2, 1].map((x) => (
        <Cyl key={x} r={0.06} h={1.1} position={[x, 0.1, -1.2]} color="#8fb7bf" />
      ))}
    </group>
  );
}

// ---------------- Mar ----------------
export function Sea({ position, size }: { position: V3; size: [number, number] }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
        fragmentShader: `
          uniform float uTime; varying vec2 vUv;
          void main(){
            vec2 p = vUv;
            float edge = smoothstep(0.0,0.18,p.x)*(1.0-smoothstep(0.82,1.0,p.x))*smoothstep(0.0,0.2,p.y)*(1.0-smoothstep(0.8,1.0,p.y));
            float w = sin(p.x*70.0 + uTime*0.8 + sin(p.y*20.0)*2.0)*0.5+0.5;
            float lines = smoothstep(0.96,1.0,w);
            vec3 col = mix(vec3(0.02,0.11,0.16), vec3(0.03,0.2,0.27), p.y);
            col += vec3(0.0,0.55,0.75)*lines*0.35;
            gl_FragColor = vec4(col, 0.85*edge);
          }`,
      }),
    [],
  );
  useFrame((_, dt) => {
    mat.uniforms.uTime.value += dt;
  });
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
      <planeGeometry args={size} />
    </mesh>
  );
}
