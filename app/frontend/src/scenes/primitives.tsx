// Primitivas low-poly com arestas brilhantes (estilo "wireframe" da capa do deck).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export const PAL = {
  body: '#143841',
  body2: '#1a4650',
  bodyDark: '#0f2a31',
  edge: '#37d4ec',
  accent: '#FE5F45',
  amber: '#FFAB00',
  metal: '#5b7882',
};

// ---------- materiais compartilhados (criados uma única vez) ----------
const matCache = new Map<string, THREE.Material>();
export function bodyMat(color = PAL.body, emissive = '#06181d'): THREE.MeshStandardMaterial {
  const k = `b:${color}:${emissive}`;
  if (!matCache.has(k))
    matCache.set(
      k,
      new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.35, emissive, emissiveIntensity: 1, flatShading: true }),
    );
  return matCache.get(k) as THREE.MeshStandardMaterial;
}
export function edgeMat(color = PAL.edge, opacity = 0.55): THREE.LineBasicMaterial {
  const k = `e:${color}:${opacity}`;
  if (!matCache.has(k)) {
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, toneMapped: false, depthWrite: false });
    matCache.set(k, m);
  }
  return matCache.get(k) as THREE.LineBasicMaterial;
}
export function glowMat(color: string, intensity = 2.2): THREE.MeshBasicMaterial {
  const k = `g:${color}:${intensity}`;
  if (!matCache.has(k)) {
    const c = new THREE.Color(color).multiplyScalar(intensity);
    matCache.set(k, new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
  }
  return matCache.get(k) as THREE.MeshBasicMaterial;
}

// ---------- geometrias com cache ----------
const geoCache = new Map<string, THREE.BufferGeometry>();
function cached<T extends THREE.BufferGeometry>(k: string, f: () => T): T {
  if (!geoCache.has(k)) geoCache.set(k, f());
  return geoCache.get(k) as T;
}
export const boxGeo = (w: number, h: number, d: number) => cached(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cylGeo = (rt: number, rb: number, h: number, s = 16) =>
  cached(`cyl:${rt}:${rb}:${h}:${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
export const edgesOf = (g: THREE.BufferGeometry, key: string, angle = 25) =>
  cached(`edges:${key}:${angle}`, () => new THREE.EdgesGeometry(g, angle));

type V3 = [number, number, number];

interface BlkProps {
  size: V3;
  position?: V3;
  rotation?: V3;
  color?: string;
  edge?: string;
  edgeOpacity?: number;
  emissive?: string;
}
/** Caixa sólida + arestas brilhantes. `position` é a base (y=0 no chão da caixa). */
export function Blk({ size, position = [0, 0, 0], rotation, color, edge, edgeOpacity, emissive }: BlkProps) {
  const [w, h, d] = size;
  const g = boxGeo(w, h, d);
  const e = edgesOf(g, `box:${w}:${h}:${d}`);
  return (
    <group position={[position[0], position[1] + h / 2, position[2]]} rotation={rotation}>
      <mesh geometry={g} material={bodyMat(color, emissive)} castShadow receiveShadow />
      <lineSegments geometry={e} material={edgeMat(edge, edgeOpacity)} />
    </group>
  );
}

interface CylProps {
  r: number;
  rb?: number;
  h: number;
  position?: V3;
  rotation?: V3;
  seg?: number;
  color?: string;
  edge?: string;
  edgeOpacity?: number;
  emissive?: string;
}
export function Cyl({ r, rb, h, position = [0, 0, 0], rotation, seg = 14, color, edge, edgeOpacity, emissive }: CylProps) {
  const g = cylGeo(r, rb ?? r, h, seg);
  const e = edgesOf(g, `cyl:${r}:${rb ?? r}:${h}:${seg}`, 40);
  return (
    <group position={[position[0], position[1] + (rotation ? 0 : h / 2), position[2]]} rotation={rotation}>
      <mesh geometry={g} material={bodyMat(color, emissive)} castShadow />
      <lineSegments geometry={e} material={edgeMat(edge, edgeOpacity ?? 0.45)} />
    </group>
  );
}

/** Chama animada (flare) — cone emissivo que tremula. */
export function Flame({ position, scale = 1 }: { position: V3; scale?: number }) {
  const ref = useRef<THREE.Group>(null);
  const seed = useMemo(() => Math.random() * 10, []);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.elapsedTime + seed;
    const s = 1 + 0.18 * Math.sin(t * 11) + 0.1 * Math.sin(t * 23);
    ref.current.scale.set(scale * (1 + 0.08 * Math.sin(t * 17)), scale * s, scale * (1 + 0.08 * Math.cos(t * 13)));
  });
  return (
    <group ref={ref} position={position}>
      <mesh position={[0, 0.55, 0]} material={glowMat('#FE5F45', 2.4)}>
        <coneGeometry args={[0.32, 1.2, 8]} />
      </mesh>
      <mesh position={[0, 0.4, 0]} material={glowMat('#FFAB00', 2.8)}>
        <coneGeometry args={[0.17, 0.75, 8]} />
      </mesh>
    </group>
  );
}

/** Anel de risco pulsante no chão, colorido por severidade. */
export function Halo({ r, color, sev, selected }: { r: number; color: string; sev: number; selected?: boolean }) {
  const ring = useRef<THREE.Mesh>(null);
  const wave = useRef<THREE.Mesh>(null);
  const mats = useMemo(() => {
    const c = new THREE.Color(color).multiplyScalar(1.6);
    return {
      ring: new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }),
      wave: new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }),
      disc: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.06, depthWrite: false }),
    };
  }, [color]);
  useFrame(({ clock }) => {
    const speed = sev >= 3 ? 1.6 : sev >= 2 ? 0.9 : sev >= 1 ? 0.5 : 0.25;
    const ph = (clock.elapsedTime * speed) % 1;
    if (wave.current) {
      const s = 1 + ph * (sev >= 2 ? 0.7 : 0.35);
      wave.current.scale.set(s, s, 1);
      mats.wave.opacity = (1 - ph) * (sev >= 2 ? 0.75 : 0.35);
    }
    mats.ring.opacity = (selected ? 1 : 0.55) + 0.25 * Math.sin(clock.elapsedTime * 3 * speed);
  });
  return (
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
      <mesh material={mats.disc}>
        <circleGeometry args={[r, 48]} />
      </mesh>
      <mesh ref={ring} material={mats.ring}>
        <ringGeometry args={[r * 0.97, r, 72]} />
      </mesh>
      <mesh ref={wave} material={mats.wave}>
        <ringGeometry args={[r * 0.985, r, 72]} />
      </mesh>
    </group>
  );
}
