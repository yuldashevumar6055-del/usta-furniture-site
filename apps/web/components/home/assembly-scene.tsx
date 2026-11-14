"use client";

// The 3D half of the hero. It owns no animation logic: every frame it copies the scroll-driven Stage (see sideboard.ts)
// onto real meshes, the camera and the lights.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { applyWoodUV, createWoodMaps } from "./wood";
import { LEG, OVERALL, PARTS, sampleCamera, type PartDef, type Stage } from "./sideboard";

const DARK = new THREE.Color("#161412");
const LIGHT = new THREE.Color("#ebe5da");

interface Materials { walnut: THREE.MeshPhysicalMaterial; oak: THREE.MeshStandardMaterial; brass: THREE.MeshStandardMaterial }

function createMaterials(): Materials {
  const maps = createWoodMaps();
  return {
    walnut: new THREE.MeshPhysicalMaterial({
      map: maps.map, roughnessMap: maps.roughnessMap, roughness: 0.78, bumpMap: maps.bumpMap, bumpScale: 0.9,
      clearcoat: 0.32, clearcoatRoughness: 0.42,
    }),
    oak: new THREE.MeshStandardMaterial({ color: "#c6a779", roughness: 0.72 }),
    brass: new THREE.MeshStandardMaterial({ color: "#c89b56", metalness: 1, roughness: 0.23 }),
  };
}

function shadowed<T extends THREE.Mesh>(mesh: T): T { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }

function flutedDoor(w: number, h: number, side: 1 | -1): THREE.BufferGeometry {
  const ribs = 16, pitch = w / ribs, back = 0.011, crest = 0.011;
  const x0 = side === 1 ? 0 : -w;
  const shape = new THREE.Shape();
  shape.moveTo(x0, -back);
  shape.lineTo(x0, 0);
  for (let i = 0; i < ribs; i++) shape.absellipse(x0 + pitch * (i + 0.5), 0, pitch / 2, crest, Math.PI, 0, true);
  shape.lineTo(x0 + w, -back);
  shape.closePath();
  let geo: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 12, steps: 1 });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, h / 2, 0);
  geo = toCreasedNormals(geo, Math.PI / 5);
  return geo;
}

function buildPart(def: PartDef, m: Materials, seed: number): THREE.Object3D {
  const [a, b, c] = def.size;
  const root = new THREE.Group();
  root.name = def.id;
  if (def.kind === "panel") {
    const geo = applyWoodUV(new RoundedBoxGeometry(a, b, c, 2, Math.min(0.003, Math.min(a, b, c) / 3)), def.grain ?? 0, seed);
    root.add(shadowed(new THREE.Mesh(geo, m.walnut)));
  } else if (def.kind === "leg") {
    const wood = applyWoodUV(new THREE.CylinderGeometry(0.03, 0.019, LEG - 0.05, 28, 1).translate(0, 0.025, 0), 1, seed);
    root.add(shadowed(new THREE.Mesh(wood, m.walnut)));
    const sabot = new THREE.CylinderGeometry(0.0195, 0.016, 0.05, 28, 1).translate(0, -LEG / 2 + 0.025, 0);
    root.add(shadowed(new THREE.Mesh(sabot, m.brass)));
    const collar = new THREE.CylinderGeometry(0.034, 0.034, 0.006, 28, 1).translate(0, LEG / 2 - 0.003, 0);
    root.add(shadowed(new THREE.Mesh(collar, m.brass)));
  } else if (def.kind === "drawer") {
    const front = applyWoodUV(new RoundedBoxGeometry(a, b, c, 2, 0.0025), 0, seed);
    root.add(shadowed(new THREE.Mesh(front, m.walnut)));
    const depth = 0.38, wall = 0.012, bw = a - 0.05, bh = b - 0.05;
    const box = new THREE.Group();
    const sideGeo = new THREE.BoxGeometry(wall, bh, depth);
    for (const sx of [-1, 1]) box.add(shadowed(new THREE.Mesh(sideGeo, m.oak))).children.at(-1)!.position.set(sx * (bw / 2 - wall / 2), 0, 0);
    const rear = shadowed(new THREE.Mesh(new THREE.BoxGeometry(bw - 2 * wall, bh, wall), m.oak));
    rear.position.set(0, 0, -depth / 2 + wall / 2);
    const floor = shadowed(new THREE.Mesh(new THREE.BoxGeometry(bw - 2 * wall, 0.008, depth - wall), m.oak));
    floor.position.set(0, -bh / 2 + 0.012, wall / 2);
    box.add(rear, floor);
    box.position.set(0, 0, -c / 2 - depth / 2);
    root.add(box);
  } else if (def.kind === "door") {
    const geo = applyWoodUV(flutedDoor(a, b, def.side ?? 1), 1, seed);
    root.add(shadowed(new THREE.Mesh(geo, m.walnut)));
  } else {
    const inner = new THREE.Group();
    if (!def.vertical) inner.rotation.z = Math.PI / 2;
    const bar = new THREE.CylinderGeometry(0.0055, 0.0055, a, 20, 1).translate(0, 0, 0.026);
    inner.add(shadowed(new THREE.Mesh(bar, m.brass)));
    const cap = new THREE.SphereGeometry(0.0055, 16, 10);
    for (const s of [-1, 1]) {
      const end = shadowed(new THREE.Mesh(cap, m.brass)); end.position.set(0, s * a / 2, 0.026); inner.add(end);
      const post = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.036, 14, 1).rotateX(Math.PI / 2), m.brass));
      post.position.set(0, s * a * 0.3, 0.008); inner.add(post);
    }
    root.add(inner);
  }
  return root;
}

/** Thin outline of the finished piece: the drawing the parts are assembled against. */
function buildGhost(): THREE.BufferGeometry {
  const out: number[] = [];
  const mat = new THREE.Matrix4(), e = new THREE.Euler(), v = new THREE.Vector3();
  for (const def of PARTS) {
    if (def.kind === "handle") continue;
    const [a, b, c] = def.size;
    let geo: THREE.BufferGeometry;
    if (def.kind === "leg") geo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.03, 0.017, LEG, 8, 1), 30);
    else if (def.kind === "door") geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(a, b, c).translate((def.side ?? 1) * a / 2, 0, 0));
    else geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(a, b, c));
    const r = def.homeRot ?? [0, 0, 0];
    mat.makeRotationFromEuler(e.set(r[0], r[1], r[2])).setPosition(def.home[0], def.home[1], def.home[2]);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mat); out.push(v.x, v.y, v.z); }
    geo.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  return g;
}

function buildDims(): THREE.BufferGeometry {
  const hw = OVERALL.width / 2, z = OVERALL.depth / 2 + 0.3, x = hw + 0.2, zf = OVERALL.depth / 2;
  const t = 0.035, y = 0.004;
  const seg = [
    -hw, y, z, hw, y, z, -hw, y, z - t, -hw, y, z + t, hw, y, z - t, hw, y, z + t,
    x, 0, zf, x, OVERALL.height, zf, x - t, 0, zf, x + t, 0, zf, x - t, OVERALL.height, zf, x + t, OVERALL.height, zf,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  return g;
}

function poolTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.45, "rgba(255,255,255,.42)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

const mm = (m: number, unit: string) => `${Math.round(m * 1000).toLocaleString("ru-RU")} ${unit}`;

interface Labels { w: React.RefObject<HTMLSpanElement | null>; h: React.RefObject<HTMLSpanElement | null> }
const LABEL_W = new THREE.Vector3(0, 0.004, OVERALL.depth / 2 + 0.3);
const LABEL_H = new THREE.Vector3(OVERALL.width / 2 + 0.2, OVERALL.height / 2, OVERALL.depth / 2);
const projected = new THREE.Vector3();

function Sideboard({ stage, onReady, labels }: { stage: Stage; onReady?: () => void; labels: Labels }) {
  const { scene, camera, size } = useThree();
  const built = useMemo(() => {
    const materials = createMaterials();
    const root = new THREE.Group();
    const objects = PARTS.map((def, i) => { const o = buildPart(def, materials, i * 7.31 + 1.7); root.add(o); return o; });
    return { materials, root, objects, ghost: buildGhost(), dims: buildDims(), pool: poolTexture() };
  }, []);

  const ghostMat = useRef<THREE.LineBasicMaterial>(null);
  const ghostRef = useRef<THREE.LineSegments>(null);
  const dimsMat = useRef<THREE.LineBasicMaterial>(null);
  const spot = useRef<THREE.SpotLight>(null), sun = useRef<THREE.DirectionalLight>(null), rim = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null), sweep = useRef<THREE.PointLight>(null);
  const shadowMat = useRef<THREE.ShadowMaterial>(null), poolMat = useRef<THREE.MeshBasicMaterial>(null);
  const cam = useRef({ th: -0.9, ph: 0.34, r: 12, ty: 1.3 });
  const target = useRef({ th: 0, ph: 0, r: 0, ty: 0 });
  const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const ready = useRef(false);
  const fog = useMemo(() => new THREE.Fog(DARK.clone(), 8, 20), []);

  useEffect(() => {
    scene.fog = fog;
    const move = (e: PointerEvent) => { pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1; };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      scene.fog = null;
      built.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      const w = built.materials.walnut;
      w.map?.dispose(); w.roughnessMap?.dispose(); w.bumpMap?.dispose();
      Object.values(built.materials).forEach((mat) => mat.dispose());
      built.ghost.dispose(); built.dims.dispose(); built.pool.dispose();
    };
  }, [scene, fog, built]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime, fx = stage.fx, dt = Math.min(delta, 0.05);
    // parts
    for (let i = 0; i < PARTS.length; i++) {
      const st = stage.parts[PARTS[i].id], o = built.objects[i], f = 1 - st.k, ph = i * 1.37;
      o.position.set(
        st.x + Math.sin(t * 0.33 + ph) * 0.06 * f,
        st.y + fx.lift * st.k + Math.sin(t * 0.47 + ph * 1.7) * 0.08 * f,
        st.z + Math.cos(t * 0.29 + ph) * 0.05 * f,
      );
      o.rotation.set(st.rx + Math.sin(t * 0.24 + ph) * 0.07 * f, st.ry + Math.cos(t * 0.19 + ph) * 0.09 * f, st.rz + Math.sin(t * 0.21 + ph * 0.6) * 0.05 * f);
      o.scale.setScalar(st.s);
    }
    // camera: sampled path, then damped, plus a little pointer parallax
    const portrait = size.width < size.height;
    const aspect = size.width / size.height;
    // Narrow screens pull the camera back so the whole piece fits. The opening cloud of parts does not need to fit, so stay closer there.
    const full = Math.max(1, (portrait ? 0.84 : 1.08) / aspect);
    const fit = 1 + (full - 1) * (0.3 + 0.7 * THREE.MathUtils.smoothstep(fx.p, 4, 34));
    const pc = camera as THREE.PerspectiveCamera;
    const fov = portrait ? 38 : 30;
    if (pc.fov !== fov) { pc.fov = fov; pc.updateProjectionMatrix(); }
    sampleCamera(fx.p, target.current);
    const tg = target.current, c = cam.current, k = 1 - Math.exp(-dt * 5);
    const hold = 1 - fx.intro;
    c.th += (tg.th - hold * 0.35 - c.th) * k; c.ph += (tg.ph - c.ph) * k;
    c.r += (tg.r * fit + hold * 4 - c.r) * k; c.ty += (tg.ty - c.ty) * k;
    const pt = pointer.current;
    pt.sx += (pt.x - pt.sx) * (1 - Math.exp(-dt * 3)); pt.sy += (pt.y - pt.sy) * (1 - Math.exp(-dt * 3));
    const th = c.th + pt.sx * 0.07 + Math.sin(t * 0.22) * 0.025, ph = Math.max(0.02, c.ph - pt.sy * 0.035);
    camera.position.set(c.r * Math.sin(th) * Math.cos(ph), c.ty + c.r * Math.sin(ph), c.r * Math.cos(th) * Math.cos(ph));
    camera.lookAt(0, c.ty, 0);
    // atmosphere
    const L = fx.light;
    fog.color.copy(DARK).lerp(LIGHT, L);
    fog.near = c.r + 1.5; fog.far = c.r + 10;
    scene.environmentIntensity = 0.45 + 0.65 * L;
    if (spot.current) spot.current.intensity = 260 - 120 * L;
    if (sun.current) sun.current.intensity = 2.3 * L;
    if (rim.current) rim.current.intensity = 1.5 - 0.9 * L;
    if (hemi.current) hemi.current.intensity = 0.1 + 0.55 * L;
    if (sweep.current) { sweep.current.position.x = fx.sweep * 2.6; sweep.current.intensity = Math.max(0, 1 - fx.sweep * fx.sweep) * 9 * L; }
    if (shadowMat.current) shadowMat.current.opacity = 0.55 - 0.27 * L;
    if (poolMat.current) poolMat.current.opacity = 0.085 + 0.5 * L;
    if (ghostMat.current) { ghostMat.current.opacity = fx.ghost * (0.3 + 0.06 * Math.sin(t * 1.4)); }
    if (ghostRef.current) { ghostRef.current.position.y = fx.lift; ghostRef.current.visible = fx.ghost > 0.002; }
    if (dimsMat.current) dimsMat.current.opacity = fx.dims * 0.7;
    for (const [ref, at] of [[labels.w, LABEL_W], [labels.h, LABEL_H]] as const) {
      const node = ref.current;
      if (!node) continue;
      node.style.opacity = String(fx.dims);
      if (fx.dims < 0.002) continue;
      projected.copy(at).project(camera);
      node.style.transform = `translate(${((projected.x + 1) / 2) * size.width}px, ${((1 - projected.y) / 2) * size.height}px) translate(-50%, -50%)`;
    }
    if (!ready.current) { ready.current = true; onReady?.(); }
  });

  return (
    <>
      <primitive object={built.root} />
      <lineSegments ref={ghostRef} geometry={built.ghost}>
        <lineBasicMaterial ref={ghostMat} color="#e3d3b4" transparent opacity={0} depthWrite={false} />
      </lineSegments>
      <lineSegments geometry={built.dims}>
        <lineBasicMaterial ref={dimsMat} color="#3a2a1e" transparent opacity={0} depthWrite={false} />
      </lineSegments>

      <mesh rotation-x={-Math.PI / 2} position-y={0.001} renderOrder={-2}>
        <planeGeometry args={[13, 13]} />
        <meshBasicMaterial ref={poolMat} map={built.pool} color="#fff3df" transparent opacity={0.08} depthWrite={false} toneMapped={false} fog={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.002} receiveShadow renderOrder={-1}>
        <planeGeometry args={[40, 40]} />
        <shadowMaterial ref={shadowMat} transparent opacity={0.5} depthWrite={false} />
      </mesh>

      <hemisphereLight ref={hemi} args={["#fff4e2", "#3a2c20", 0.1]} />
      <spotLight
        ref={spot} position={[1.6, 6.2, 3.6]} angle={0.62} penumbra={0.95} decay={2} intensity={260} color="#ffe2bd"
        castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0003} shadow-normalBias={0.02} shadow-radius={6}
      />
      <directionalLight ref={sun} position={[-3.5, 4.5, 4]} intensity={0} color="#fff1dd" />
      <directionalLight ref={rim} position={[-2.5, 3, -5]} intensity={1.5} color="#b9cdf5" />
      <pointLight ref={sweep} position={[0, 0.72, 1.35]} intensity={0} distance={5} decay={2} color="#fff6e8" />

      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3.2} color="#fff1dc" position={[0, 5, 1.5]} rotation-x={Math.PI / 2} scale={[9, 4, 1]} />
        <Lightformer form="rect" intensity={1.7} color="#ffd7ac" position={[-6, 2, 1]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={1.1} color="#cfdcf7" position={[6, 2.5, -1]} rotation-y={-Math.PI / 2} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[0, 1.4, 7]} rotation-y={Math.PI} scale={[11, 0.7, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#ffe9cf" position={[0, 2.5, -7]} scale={[10, 3, 1]} />
      </Environment>
    </>
  );
}

export default function AssemblyScene({ stage, unit, onReady }: { stage: Stage; unit: string; onReady?: () => void }) {
  const w = useRef<HTMLSpanElement>(null), h = useRef<HTMLSpanElement>(null);
  const labels = useMemo(() => ({ w, h }), []);
  // Draw only while the scene is on screen: once the visitor scrolls past the hero, the GPU rests and the rest of the
  // page scrolls smoothly (an always-running canvas costs every frame, also on phones).
  const box = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} style={{ position: "absolute", inset: 0 }}>
    <Canvas
      frameloop={onScreen ? "always" : "never"}
      shadows="percentage"
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 30, near: 0.1, far: 80, position: [-6, 4, 10] }}
      style={{ pointerEvents: "none" }}
      fallback={<div className="px-nogl" />}
    >
      <Sideboard stage={stage} onReady={onReady} labels={labels} />
    </Canvas>
    <span ref={w} className="px-dim">{mm(OVERALL.width, unit)}</span>
    <span ref={h} className="px-dim">{mm(OVERALL.height, unit)}</span>
    </div>
  );
}
