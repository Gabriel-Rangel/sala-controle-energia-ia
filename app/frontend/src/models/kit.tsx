// Kit de modelagem procedural dos gêmeos 3D: materiais PBR, peças nomeadas
// (com severidade, hover, vista explodida e raio-X) e primitivas mecânicas.
import { createContext, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Instance, Instances } from '@react-three/drei';
import * as THREE from 'three';

export type V3 = [number, number, number];

// ---------------------------------------------------------------------------
// Materiais
// ---------------------------------------------------------------------------
const cache = new Map<string, THREE.Material>();
function std(key: string, p: THREE.MeshStandardMaterialParameters) {
  if (!cache.has(key)) cache.set(key, new THREE.MeshStandardMaterial(p));
  return cache.get(key) as THREE.MeshStandardMaterial;
}
function phys(key: string, p: THREE.MeshPhysicalMaterialParameters) {
  if (!cache.has(key)) cache.set(key, new THREE.MeshPhysicalMaterial(p));
  return cache.get(key) as THREE.MeshPhysicalMaterial;
}
export const M = {
  paint: (color: string, rough = 0.42) => phys(`paint:${color}:${rough}`, { color, roughness: rough, metalness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
  steel: () => std('steel', { color: '#9fb0b6', roughness: 0.28, metalness: 0.95 }),
  darkSteel: () => std('darkSteel', { color: '#3a464b', roughness: 0.45, metalness: 0.85 }),
  chrome: () => std('chrome', { color: '#e3eef0', roughness: 0.12, metalness: 1 }),
  cast: () => std('cast', { color: '#5d6a6f', roughness: 0.7, metalness: 0.6 }),
  copper: () => std('copper', { color: '#c8743f', roughness: 0.32, metalness: 1 }),
  brass: () => std('brass', { color: '#b8913f', roughness: 0.35, metalness: 1 }),
  rubber: () => std('rubber', { color: '#15191b', roughness: 0.9, metalness: 0 }),
  porcelain: () => phys('porcelain', { color: '#8a5a43', roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }),
  porcelainGray: () => phys('porcelainGray', { color: '#a9b4b8', roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }),
  glass: () => phys('glass', { color: '#9adfea', roughness: 0.05, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.55 }),
  safety: () => phys('safety', { color: '#d9a21b', roughness: 0.45, metalness: 0.3, clearcoat: 0.3 }),
  red: () => phys('red', { color: '#b8322a', roughness: 0.45, metalness: 0.3, clearcoat: 0.3 }),
  concrete: () => std('concrete', { color: '#4a5658', roughness: 0.95, metalness: 0 }),
  rock: (c: string) => std(`rock:${c}`, { color: c, roughness: 0.95, metalness: 0, flatShading: true, side: THREE.DoubleSide }),
  glow: (c: string, k = 2) => {
    const key = `glow:${c}:${k}`;
    if (!cache.has(key)) cache.set(key, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false }));
    return cache.get(key) as THREE.MeshBasicMaterial;
  },
};

// ---------------------------------------------------------------------------
// Contexto do gêmeo (refs estáveis: nada re-renderiza o modelo a cada leitura)
// ---------------------------------------------------------------------------
export interface TwinState {
  sev: Record<string, number>;
  hovered: string | null;
  selected: string | null;
  xray: boolean;
  explode: number; // 0..1 animado
}
export interface TwinCtxValue {
  state: React.MutableRefObject<TwinState>;
  onHover: (name: string | null, e?: ThreeEvent<PointerEvent>) => void;
  onSelect: (name: string) => void;
  renderPin: (name: string, position: V3) => ReactNode;
}
export const TwinCtx = createContext<TwinCtxValue | null>(null);

const SEV = [new THREE.Color('#00B378'), new THREE.Color('#FFAB00'), new THREE.Color('#FE5F45'), new THREE.Color('#FF3620')];
const HOVER = new THREE.Color('#00B4D8');
const XRAY = new THREE.Color('#00B4D8');

interface MatBase {
  emissive: THREE.Color;
  emissiveIntensity: number;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
}

interface PartProps {
  name: string;
  children: ReactNode;
  /** deslocamento na vista explodida (unidades do modelo) */
  explode?: V3;
  /** carcaça: fica translúcida no modo raio-X */
  shell?: boolean;
  /** âncora do pino de sensor (coordenadas locais do modelo) */
  pin?: V3;
  /** se informado, desenha uma linha-guia 3D da peça (pinAt) até o pino */
  pinAt?: V3;
  position?: V3;
  rotation?: V3;
}

/** Grupo nomeado = uma peça mapeável por `posicao_3d`. */
export function Part({ name, children, explode = [0, 0, 0], shell, pin, pinAt, position = [0, 0, 0], rotation }: PartProps) {
  const ctx = useContext(TwinCtx);
  const ref = useRef<THREE.Group>(null);
  const mats = useRef<{ m: THREE.MeshStandardMaterial; base: MatBase; internal: boolean }[]>([]);
  const meshes = useRef<THREE.Mesh[]>([]);
  const lastXray = useRef(false);
  const base = useMemo(() => new THREE.Vector3(...position), [position[0], position[1], position[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  const ex = useMemo(() => new THREE.Vector3(...explode), [explode[0], explode[1], explode[2]]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    const list: { m: THREE.MeshStandardMaterial; base: MatBase; internal: boolean }[] = [];
    const ms: THREE.Mesh[] = [];
    const isInternal = (o: THREE.Object3D) => {
      for (let c: THREE.Object3D | null = o; c && c !== g; c = c.parent) if (c.userData.internal) return true;
      return false;
    };
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const internal = isInternal(mesh);
      if (!internal) ms.push(mesh);
      const src = mesh.material as THREE.Material;
      if (!(src as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      const m = (src as THREE.MeshStandardMaterial).clone();
      mesh.material = m;
      list.push({
        m,
        internal,
        base: {
          emissive: m.emissive.clone(),
          emissiveIntensity: m.emissiveIntensity,
          opacity: m.opacity,
          transparent: m.transparent,
          depthWrite: m.depthWrite,
        },
      });
    });
    mats.current = list;
    meshes.current = ms;
    return () => list.forEach((l) => l.m.dispose());
  }, []);

  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g || !ctx) return;
    const st = ctx.state.current;
    g.position.copy(base).addScaledVector(ex, st.explode);
    const sev = st.sev[name] ?? 0;
    const hov = st.hovered === name;
    const sel = st.selected === name;
    const t = clock.elapsedTime;
    const xr = !!shell && st.xray;

    let col: THREE.Color | null = null;
    let k = 0;
    if (sev >= 3) {
      col = SEV[3];
      k = 0.3 + 0.25 * Math.sin(t * 9);
    } else if (sev === 2) {
      col = SEV[2];
      k = 0.07 + 0.22 * (0.5 + 0.5 * Math.sin(t * 4.5));
    } else if (sev === 1) {
      col = SEV[1];
      k = 0.09;
    }
    if (hov || sel) {
      col = col ?? HOVER;
      k = Math.max(k, sel ? 0.32 : 0.22);
    }
    if (xr) {
      col = col ?? XRAY;
      k = Math.max(k, 0.25);
    }
    for (const { m, base: b, internal } of mats.current) {
      if (col) {
        m.emissive.copy(col);
        m.emissiveIntensity = k * 1.05;
      } else {
        m.emissive.copy(b.emissive);
        m.emissiveIntensity = b.emissiveIntensity;
      }
      if (xr !== lastXray.current && !internal) {
        m.transparent = xr ? true : b.transparent;
        m.opacity = xr ? 0.14 : b.opacity;
        m.depthWrite = xr ? false : b.depthWrite;
        m.needsUpdate = true;
      }
    }
    if (xr !== lastXray.current) {
      // no raio-X a carcaça não intercepta cliques: o usuário alcança as peças internas
      for (const mesh of meshes.current) {
        if (xr) {
          mesh.userData.raycast = mesh.raycast;
          mesh.raycast = () => undefined;
        } else if (mesh.userData.raycast) mesh.raycast = mesh.userData.raycast;
      }
      lastXray.current = xr;
    }
  });

  return (
    <group
      ref={ref}
      name={name}
      rotation={rotation}
      onPointerOver={(e) => {
        e.stopPropagation();
        ctx?.onHover(name, e);
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        ctx?.onHover(name, e);
      }}
      onPointerOut={() => ctx?.onHover(null)}
      onClick={(e) => {
        e.stopPropagation();
        ctx?.onSelect(name);
      }}
    >
      {children}
      {pin && ctx ? ctx.renderPin(name, [pin[0] - position[0], pin[1] - position[1], pin[2] - position[2]]) : null}
      {pin && pinAt ? <Leader a={[pinAt[0] - position[0], pinAt[1] - position[1], pinAt[2] - position[2]]} b={[pin[0] - position[0], pin[1] - position[1], pin[2] - position[2]]} /> : null}
    </group>
  );
}

function Leader({ a, b }: { a: V3; b: V3 }) {
  const geo = useMemo(() => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), [a.join(), b.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const mat = useMemo(() => new THREE.LineDashedMaterial({ color: new THREE.Color('#00B4D8').multiplyScalar(1.5), dashSize: 0.08, gapSize: 0.05, toneMapped: false, transparent: true, opacity: 0.9 }), []);
  return (
    <lineSegments
      geometry={geo}
      material={mat}
      onUpdate={(l) => l.computeLineDistances()}
      raycast={() => undefined}
    />
  );
}

// ---------------------------------------------------------------------------
// Primitivas mecânicas
// ---------------------------------------------------------------------------
const X_ROT: V3 = [0, 0, Math.PI / 2];
const Z_ROT: V3 = [Math.PI / 2, 0, 0];

/** Cilindro orientado no eixo X (máquinas horizontais). */
export function XCyl({ r, rb, len, x = 0, y = 0, z = 0, seg = 32, mat, open }: { r: number; rb?: number; len: number; x?: number; y?: number; z?: number; seg?: number; mat: THREE.Material; open?: boolean }) {
  return (
    <mesh position={[x, y, z]} rotation={X_ROT} material={mat} castShadow receiveShadow>
      <cylinderGeometry args={[rb ?? r, r, len, seg, 1, open]} />
    </mesh>
  );
}
export function YCyl({ r, rb, len, x = 0, y = 0, z = 0, seg = 32, mat }: { r: number; rb?: number; len: number; x?: number; y?: number; z?: number; seg?: number; mat: THREE.Material }) {
  return (
    <mesh position={[x, y, z]} material={mat} castShadow receiveShadow>
      <cylinderGeometry args={[r, rb ?? r, len, seg]} />
    </mesh>
  );
}
export function ZCyl({ r, len, x = 0, y = 0, z = 0, seg = 32, mat }: { r: number; len: number; x?: number; y?: number; z?: number; seg?: number; mat: THREE.Material }) {
  return (
    <mesh position={[x, y, z]} rotation={Z_ROT} material={mat} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, len, seg]} />
    </mesh>
  );
}
export function Box({ s, p = [0, 0, 0], r, mat }: { s: V3; p?: V3; r?: V3; mat: THREE.Material }) {
  return (
    <mesh position={p} rotation={r} material={mat} castShadow receiveShadow>
      <boxGeometry args={s} />
    </mesh>
  );
}

/** Anel de parafusos instanciado (porcas sextavadas) em torno de um eixo. */
export function BoltRing({ r, n, size = 0.05, axis = 'x', pos = [0, 0, 0], mat }: { r: number; n: number; size?: number; axis?: 'x' | 'y' | 'z'; pos?: V3; mat?: THREE.Material }) {
  const items = useMemo(() => {
    const out: { p: V3; rot: V3 }[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r;
      if (axis === 'x') out.push({ p: [0, c, s], rot: [0, 0, Math.PI / 2] });
      else if (axis === 'y') out.push({ p: [c, 0, s], rot: [0, 0, 0] });
      else out.push({ p: [c, s, 0], rot: [Math.PI / 2, 0, 0] });
    }
    return out;
  }, [r, n, axis]);
  return (
    <group position={pos}>
      <Instances limit={n} material={mat ?? M.chrome()}>
        <cylinderGeometry args={[size, size, size * 1.3, 6]} />
        {items.map((it, i) => (
          <Instance key={i} position={it.p} rotation={it.rot} />
        ))}
      </Instances>
    </group>
  );
}

/** Flange com parafusos, orientado no eixo dado. */
export function Flange({ r, t = 0.08, axis = 'x', pos = [0, 0, 0], bolts = 12, mat }: { r: number; t?: number; axis?: 'x' | 'y' | 'z'; pos?: V3; bolts?: number; mat?: THREE.Material }) {
  const rot: V3 = axis === 'x' ? X_ROT : axis === 'z' ? Z_ROT : [0, 0, 0];
  const off = t * 0.55;
  const bp: V3 = axis === 'x' ? [pos[0] + off, pos[1], pos[2]] : axis === 'y' ? [pos[0], pos[1] + off, pos[2]] : [pos[0], pos[1], pos[2] + off];
  return (
    <group>
      <mesh position={pos} rotation={rot} material={mat ?? M.steel()} castShadow>
        <cylinderGeometry args={[r, r, t, 36]} />
      </mesh>
      <BoltRing r={r * 0.82} n={bolts} size={Math.max(0.025, r * 0.07)} axis={axis} pos={bp} />
    </group>
  );
}

/** Caminho de tubulação com curvas (cotovelos) arredondadas. */
export function elbowPath(pts: V3[], rc = 0.25): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const v = pts.map((p) => new THREE.Vector3(...p));
  let cur = v[0].clone();
  for (let i = 1; i < v.length; i++) {
    const p = v[i];
    if (i < v.length - 1) {
      const dIn = p.clone().sub(v[i - 1]).normalize();
      const dOut = v[i + 1].clone().sub(p).normalize();
      const r = Math.min(rc, p.distanceTo(v[i - 1]) / 2, p.distanceTo(v[i + 1]) / 2);
      const a = p.clone().addScaledVector(dIn, -r);
      const b = p.clone().addScaledVector(dOut, r);
      if (cur.distanceTo(a) > 1e-4) path.add(new THREE.LineCurve3(cur, a));
      path.add(new THREE.QuadraticBezierCurve3(a, p.clone(), b));
      cur = b;
    } else if (cur.distanceTo(p) > 1e-4) path.add(new THREE.LineCurve3(cur, p));
  }
  return path;
}

export function Pipe({ pts, r = 0.08, rc = 0.3, mat, seg = 64 }: { pts: V3[]; r?: number; rc?: number; mat?: THREE.Material; seg?: number }) {
  const geo = useMemo(() => new THREE.TubeGeometry(elbowPath(pts, rc), seg, r, 14, false), [JSON.stringify(pts), r, rc, seg]); // eslint-disable-line react-hooks/exhaustive-deps
  return <mesh geometry={geo} material={mat ?? M.steel()} castShadow />;
}

/** Perfil I extrudado ao longo do eixo X. */
export function IBeam({ len, h = 0.3, w = 0.18, pos = [0, 0, 0], rot, mat }: { len: number; h?: number; w?: number; pos?: V3; rot?: V3; mat?: THREE.Material }) {
  const geo = useMemo(() => {
    const tf = h * 0.12;
    const tw = w * 0.22;
    const s = new THREE.Shape();
    s.moveTo(-w / 2, -h / 2);
    s.lineTo(w / 2, -h / 2);
    s.lineTo(w / 2, -h / 2 + tf);
    s.lineTo(tw / 2, -h / 2 + tf);
    s.lineTo(tw / 2, h / 2 - tf);
    s.lineTo(w / 2, h / 2 - tf);
    s.lineTo(w / 2, h / 2);
    s.lineTo(-w / 2, h / 2);
    s.lineTo(-w / 2, h / 2 - tf);
    s.lineTo(-tw / 2, h / 2 - tf);
    s.lineTo(-tw / 2, -h / 2 + tf);
    s.lineTo(-w / 2, -h / 2 + tf);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    g.rotateY(Math.PI / 2);
    return g;
  }, [len, h, w]);
  return <mesh geometry={geo} position={pos} rotation={rot} material={mat ?? M.paint('#33444a')} castShadow receiveShadow />;
}

/** Superfície de revolução a partir de um perfil [raio, altura] (eixo Y). */
export function Lathe({ profile, seg = 48, pos = [0, 0, 0], rot, mat, phiLength }: { profile: [number, number][]; seg?: number; pos?: V3; rot?: V3; mat: THREE.Material; phiLength?: number }) {
  const geo = useMemo(
    () => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg, 0, phiLength ?? Math.PI * 2),
    [JSON.stringify(profile), seg, phiLength], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return <mesh geometry={geo} position={pos} rotation={rot} material={mat} castShadow receiveShadow />;
}

/** Ventilador com pás girando (eixo Y local). */
export function SpinningFan({ r, blades = 5, speed = 6, pos = [0, 0, 0], rot, mat }: { r: number; blades?: number; speed?: number; pos?: V3; rot?: V3; mat?: THREE.Material }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * speed;
  });
  return (
    <group position={pos} rotation={rot}>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={M.darkSteel()}>
        <torusGeometry args={[r * 1.04, r * 0.05, 8, 40]} />
      </mesh>
      <group ref={ref}>
        <mesh material={M.darkSteel()}>
          <cylinderGeometry args={[r * 0.16, r * 0.16, r * 0.18, 16]} />
        </mesh>
        {Array.from({ length: blades }).map((_, i) => (
          <mesh key={i} rotation={[0.35, (i / blades) * Math.PI * 2, 0]} position={[0, 0, 0]} material={mat ?? M.cast()}>
            <boxGeometry args={[r * 0.24, r * 0.02, r * 1.85]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Anéis de pás (rotor de compressor/turbina) instanciados. */
export function BladeRow({ x, y = 0, r0, r1, n, chord = 0.08, twist = 0.6, mat }: { x: number; y?: number; r0: number; r1: number; n: number; chord?: number; twist?: number; mat?: THREE.Material }) {
  const items = useMemo(() => {
    const out: { p: V3; r: V3 }[] = [];
    const rm = (r0 + r1) / 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push({ p: [x, y + Math.cos(a) * rm, Math.sin(a) * rm], r: [a, twist, 0] });
    }
    return out;
  }, [x, y, r0, r1, n, twist]);
  return (
    <Instances limit={n} material={mat ?? M.steel()}>
      <boxGeometry args={[chord, r1 - r0, chord * 0.18]} />
      {items.map((it, i) => (
        <Instance key={i} position={it.p} rotation={it.r} />
      ))}
    </Instances>
  );
}
