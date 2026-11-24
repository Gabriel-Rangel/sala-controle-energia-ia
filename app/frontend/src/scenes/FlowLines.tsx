// Linhas de fluxo animadas: gasodutos (partículas ciano) e linhas de transmissão (pulsos âmbar).
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

type V2 = [number, number];

const flowVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const flowFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uRepeat;
  uniform float uWidth;
  uniform float uBase;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    float f = fract(vUv.x * uRepeat - uTime * uSpeed);
    float pulse = smoothstep(0.0, uWidth * 0.5, f) * (1.0 - smoothstep(uWidth * 0.5, uWidth, f));
    float a = uBase + pulse;
    gl_FragColor = vec4(uColor * (uBase * 0.8 + pulse * uIntensity), a);
  }
`;

export function makeFlowMaterial(color: string, opts: { speed: number; repeat: number; width?: number; base?: number; intensity?: number }) {
  return new THREE.ShaderMaterial({
    vertexShader: flowVert,
    fragmentShader: flowFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uTime: { value: 0 },
      uSpeed: { value: opts.speed },
      uRepeat: { value: opts.repeat },
      uWidth: { value: opts.width ?? 0.18 },
      uBase: { value: opts.base ?? 0.12 },
      uIntensity: { value: opts.intensity ?? 3.0 },
    },
  });
}

/** Rota em "S" suave entre dois pontos no plano. */
export function routeCurve(a: V2, b: V2, y: number) {
  const dx = b[0] - a[0];
  const pts = [
    new THREE.Vector3(a[0], y, a[1]),
    new THREE.Vector3(a[0] + dx * 0.38, y, a[1]),
    new THREE.Vector3(a[0] + dx * 0.62, y, b[1]),
    new THREE.Vector3(b[0], y, b[1]),
  ];
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
}

// ---------------- Gasoduto ----------------
export function Pipeline({ from, to, intensidade = 1 }: { from: V2; to: V2; intensidade?: number }) {
  const { tube, glow, supports, mat } = useMemo(() => {
    const c = routeCurve(from, to, 0.5);
    const len = c.getLength();
    const tube = new THREE.TubeGeometry(c, Math.ceil(len * 3), 0.2, 8, false);
    const glow = new THREE.TubeGeometry(c, Math.ceil(len * 3), 0.27, 8, false);
    const supports: THREE.Vector3[] = [];
    const n = Math.floor(len / 3);
    for (let i = 1; i < n; i++) supports.push(c.getPointAt(i / n));
    const mat = makeFlowMaterial('#00B4D8', { speed: 0.35 * intensidade, repeat: len / 2.6, width: 0.22, base: 0.1, intensity: 3.2 });
    return { tube, glow, supports, mat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from[0], from[1], to[0], to[1], intensidade]);
  useFrame((_, dt) => {
    mat.uniforms.uTime.value += dt;
  });
  const supGeo = useMemo(() => new THREE.BoxGeometry(0.16, 0.5, 0.6), []);
  const supMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1d4b55', roughness: 0.7 }), []);
  return (
    <group>
      <mesh geometry={tube}>
        <meshStandardMaterial color="#2a5965" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh geometry={glow} material={mat} />
      <instancedMesh
        args={[supGeo, supMat, Math.max(1, supports.length)]}
        ref={(m) => {
          if (!m) return;
          const o = new THREE.Object3D();
          supports.forEach((p, i) => {
            o.position.set(p.x, 0.25, p.z);
            o.updateMatrix();
            m.setMatrixAt(i, o.matrix);
          });
          m.count = supports.length;
          m.instanceMatrix.needsUpdate = true;
        }}
      />
    </group>
  );
}

// ---------------- Linha de transmissão ----------------
const TOWER_H = 5.6;

function towerSegments(out: number[], x: number, z: number, rotY: number) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const P = (px: number, py: number, pz: number): [number, number, number] => [x + px * c + pz * s, py, z - px * s + pz * c];
  const seg = (a: [number, number, number], b: [number, number, number]) => out.push(...a, ...b);
  const levels = [0, 1.6, 3.0, 4.2, TOWER_H];
  const half = (y: number) => 0.75 - (0.55 * y) / TOWER_H;
  for (let i = 0; i < levels.length; i++) {
    const y = levels[i];
    const h = half(y);
    const q = [P(-h, y, -h), P(h, y, -h), P(h, y, h), P(-h, y, h)];
    for (let k = 0; k < 4; k++) seg(q[k], q[(k + 1) % 4]);
    if (i < levels.length - 1) {
      const y2 = levels[i + 1];
      const h2 = half(y2);
      const q2 = [P(-h2, y2, -h2), P(h2, y2, -h2), P(h2, y2, h2), P(-h2, y2, h2)];
      for (let k = 0; k < 4; k++) {
        seg(q[k], q2[k]);
        seg(q[k], q2[(k + 1) % 4]);
        seg(q[(k + 1) % 4], q2[k]);
      }
    }
  }
  // braços
  for (const [y, w] of [
    [4.2, 1.9],
    [TOWER_H, 1.4],
  ] as const) {
    seg(P(-w, y, 0), P(w, y, 0));
    seg(P(-w, y, 0), P(-0.25, y + 0.35, 0));
    seg(P(w, y, 0), P(0.25, y + 0.35, 0));
    seg(P(-w, y, 0), P(-w, y - 0.5, 0));
    seg(P(w, y, 0), P(w, y - 0.5, 0));
  }
  seg(P(0, TOWER_H, 0), P(0, TOWER_H + 0.9, 0));
}

function catenary(a: THREE.Vector3, b: THREE.Vector3, sag: number, n = 10) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  return pts;
}

export function PowerLine({ from, to, intensidade = 1 }: { from: V2; to: V2; intensidade?: number }) {
  const data = useMemo(() => {
    const c = routeCurve(from, to, 0);
    const len = c.getLength();
    const nT = Math.max(2, Math.round(len / 7));
    const towers: { p: THREE.Vector3; rot: number }[] = [];
    for (let i = 1; i < nT; i++) {
      const u = i / nT;
      const p = c.getPointAt(u);
      const tg = c.getTangentAt(u);
      towers.push({ p, rot: Math.atan2(tg.x, tg.z) + Math.PI / 2 });
    }
    const segs: number[] = [];
    towers.forEach((t) => towerSegments(segs, t.p.x, t.p.z, t.rot));
    const lattice = new THREE.BufferGeometry();
    lattice.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));

    // cabos: 3 fases (2 laterais no braço inferior e 1 central no topo)
    const wireLines: number[] = [];
    const pulsePts: THREE.Vector3[] = [];
    const offsets: [number, number][] = [
      [-1.9, 4.2 - 0.5],
      [1.9, 4.2 - 0.5],
      [-1.4, TOWER_H - 0.5],
      [1.4, TOWER_H - 0.5],
    ];
    const start = new THREE.Vector3(from[0], 2.2, from[1]);
    const end = new THREE.Vector3(to[0], 2.2, to[1]);
    offsets.forEach(([ox, oy], k) => {
      const anchors = [start.clone().setY(2.2 + k * 0.15)];
      towers.forEach((t) => {
        const cx = Math.cos(t.rot);
        const sx = Math.sin(t.rot);
        anchors.push(new THREE.Vector3(t.p.x + ox * cx, oy, t.p.z - ox * sx));
      });
      anchors.push(end.clone().setY(2.2 + k * 0.15));
      for (let i = 0; i < anchors.length - 1; i++) {
        const pts = catenary(anchors[i], anchors[i + 1], 0.55);
        for (let j = 0; j < pts.length - 1; j++) wireLines.push(pts[j].x, pts[j].y, pts[j].z, pts[j + 1].x, pts[j + 1].y, pts[j + 1].z);
        if (k === 2) pulsePts.push(...pts.slice(i === 0 ? 0 : 1));
      }
    });
    const wires = new THREE.BufferGeometry();
    wires.setAttribute('position', new THREE.Float32BufferAttribute(wireLines, 3));
    const pulseCurve = new THREE.CatmullRomCurve3(pulsePts, false, 'centripetal');
    const pulse = new THREE.TubeGeometry(pulseCurve, Math.ceil(len * 4), 0.09, 6, false);
    const mat = makeFlowMaterial('#FFAB00', { speed: 0.5 * intensidade, repeat: len / 9, width: 0.12, base: 0.05, intensity: 4.0 });
    return { lattice, wires, pulse, mat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from[0], from[1], to[0], to[1], intensidade]);
  useFrame((_, dt) => {
    data.mat.uniforms.uTime.value += dt;
  });
  return (
    <group>
      <lineSegments geometry={data.lattice}>
        <lineBasicMaterial color="#3fc4d8" transparent opacity={0.55} toneMapped={false} />
      </lineSegments>
      <lineSegments geometry={data.wires}>
        <lineBasicMaterial color="#c99a3a" transparent opacity={0.45} toneMapped={false} />
      </lineSegments>
      <mesh geometry={data.pulse} material={data.mat} />
    </group>
  );
}
