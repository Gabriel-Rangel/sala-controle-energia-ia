import { Suspense, useEffect, useRef, type ComponentType } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Html, Lightformer, OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { TwinCtx, type TwinCtxValue, type TwinState, type V3 } from '../models/kit';
import { CompressorModel } from '../models/CompressorModel';
import { TurbineModel } from '../models/TurbineModel';
import { TransformerModel } from '../models/TransformerModel';
import { BcsModel } from '../models/BcsModel';

export interface ModelDef {
  Component: ComponentType;
  camera: V3;
  target: V3;
  /** distância mínima/máxima de órbita */
  dist: [number, number];
  label: string;
  /** multiplicador da distância de enquadramento automático */
  fit?: number;
}

export const MODELS: Record<string, ModelDef> = {
  COMPRESSOR: { Component: CompressorModel, camera: [11.5, 8.2, 15.5], target: [0.2, 1.5, -0.9], dist: [5, 30], label: 'Trem de compressão' },
  TURBINA_GAS: { Component: TurbineModel, camera: [15, 12.5, 24], target: [1.2, 3.4, 0.6], dist: [6, 40], label: 'Turbogerador' },
  TRANSFORMADOR: { Component: TransformerModel, camera: [-8.5, 6.2, 10.5], target: [0, 2.4, 0], dist: [5, 28], label: 'Transformador de potência' },
  BCS: { Component: BcsModel, camera: [10, 3.2, 10], target: [0, 0, 0], dist: [3, 30], label: 'Conjunto BCS em poço', fit: 0.78 },
};

function ExplodeDriver({ target, state }: { target: number; state: React.MutableRefObject<TwinState> }) {
  useFrame((_, dt) => {
    state.current.explode = THREE.MathUtils.damp(state.current.explode, target, 3.2, dt);
  });
  return null;
}

function CameraRig({
  def,
  autoRotate,
  onInteract,
  model,
  fitKey,
}: {
  def: ModelDef;
  autoRotate: boolean;
  onInteract: (active: boolean) => void;
  model: React.RefObject<THREE.Group>;
  fitKey: string;
}) {
  const ctrl = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const anim = useRef<{ from: THREE.Vector3; to: THREE.Vector3; tf: THREE.Vector3; tt: THREE.Vector3; t: number } | null>(null);
  const pending = useRef(2);

  // enquadra automaticamente o modelo inteiro, mantendo a direção de vista do def
  const fit = () => {
    const c = ctrl.current;
    const g = model.current;
    if (!c || !g) return;
    const box = new THREE.Box3().setFromObject(g);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const cam = camera as THREE.PerspectiveCamera;
    const vfov = THREE.MathUtils.degToRad(cam.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / Math.max(1, size.height)));
    const half = Math.min(vfov, hfov) / 2;
    const dist = (sphere.radius / Math.sin(half)) * 0.86 * (def.fit ?? 1);
    const dir = new THREE.Vector3(...def.camera).sub(new THREE.Vector3(...def.target)).normalize();
    const target = sphere.center.clone().add(new THREE.Vector3(0, sphere.radius * 0.1, 0));
    anim.current = {
      from: camera.position.clone(),
      to: target.clone().addScaledVector(dir, dist),
      tf: c.target.clone(),
      tt: target,
      t: 0,
    };
    c.maxDistance = Math.max(def.dist[1], dist * 1.8);
  };

  useEffect(() => {
    pending.current = 2; // espera 2 frames para a geometria montar
  }, [fitKey]);

  useFrame((_, dt) => {
    if (pending.current > 0) {
      pending.current -= 1;
      if (pending.current === 0) fit();
    }
    const a = anim.current;
    const c = ctrl.current;
    if (!a || !c) return;
    a.t = Math.min(1, a.t + dt / 1.1);
    const k = 1 - Math.pow(1 - a.t, 3);
    camera.position.lerpVectors(a.from, a.to, k);
    c.target.lerpVectors(a.tf, a.tt, k);
    c.update();
    if (a.t >= 1) anim.current = null;
  });

  return (
    <OrbitControls
      ref={ctrl}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      autoRotate={autoRotate}
      autoRotateSpeed={0.55}
      minDistance={def.dist[0]}
      maxDistance={def.dist[1]}
      maxPolarAngle={Math.PI * 0.62}
      onStart={() => {
        anim.current = null;
        onInteract(true);
      }}
      onEnd={() => onInteract(false)}
    />
  );
}

export function TwinScene({
  classe,
  ctx,
  explode,
  autoRotate,
  onInteract,
  resetKey,
}: {
  classe: string;
  ctx: TwinCtxValue;
  explode: boolean;
  autoRotate: boolean;
  onInteract: (active: boolean) => void;
  resetKey: number;
}) {
  const def = MODELS[classe];
  const modelRef = useRef<THREE.Group>(null);
  if (!def) {
    return (
      <div className="center-msg">
        <div className="muted">Não há modelo 3D para a classe “{classe}”.</div>
      </div>
    );
  }
  const Model = def.Component;
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ position: def.camera, fov: 36, near: 0.1, far: 300 }}
      onPointerMissed={() => ctx.onHover(null)}
    >
      <fog attach="fog" args={['#0B2026', 30, 70]} />
      <ambientLight intensity={0.25} />
      <hemisphereLight args={['#cdeff7', '#0b2026', 0.5]} />
      <directionalLight position={[8, 14, 8]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}>
        <orthographicCamera attach="shadow-camera" args={[-14, 14, 14, -14, 0.5, 50]} />
      </directionalLight>
      <directionalLight position={[-10, 6, -6]} intensity={0.6} color="#7fd3e6" />
      <pointLight position={[0, 3, 6]} intensity={8} distance={18} color="#00B4D8" />

      <Suspense fallback={<Html center><div className="spinner" /></Html>}>
        <Environment resolution={256} frames={1}>
          <Lightformer intensity={2.2} position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[14, 14, 1]} color="#dff6ff" />
          <Lightformer intensity={1.4} position={[-9, 2.5, 3]} rotation-y={Math.PI / 2} scale={[12, 3, 1]} color="#8be3f2" />
          <Lightformer intensity={1.1} position={[9, 2.5, -3]} rotation-y={-Math.PI / 2} scale={[12, 3, 1]} color="#ffffff" />
          <Lightformer intensity={0.6} position={[0, 2, -9]} scale={[10, 2, 1]} color="#FE5F45" />
          <Lightformer form="ring" intensity={1.5} position={[4, 6, 8]} scale={3} color="#ffffff" />
        </Environment>
        <TwinCtx.Provider value={ctx}>
          <group key={classe} ref={modelRef}>
            <Model />
          </group>
        </TwinCtx.Provider>
        <ContactShadows position={[0, classe === 'BCS' ? 0.005 : 0.001, 0]} opacity={0.55} scale={30} blur={2.4} far={8} resolution={512} color="#000000" frames={1} />
      </Suspense>
      <Grid
        position={[0, classe === 'BCS' ? -0.002 : -0.13, 0]}
        args={[60, 60]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor="#14424c"
        sectionSize={2.5}
        sectionThickness={1}
        sectionColor="#1d6270"
        fadeDistance={34}
        fadeStrength={1.4}
        infiniteGrid
      />
      <ExplodeDriver target={explode ? 1 : 0} state={ctx.state} />
      <CameraRig def={def} autoRotate={autoRotate} onInteract={onInteract} model={modelRef} fitKey={`${classe}:${resetKey}`} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={0.75} luminanceThreshold={0.82} luminanceSmoothing={0.15} radius={0.6} />
        <Vignette eskil={false} offset={0.3} darkness={0.7} />
      </EffectComposer>
    </Canvas>
  );
}
