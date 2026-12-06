"use client";

// The 3D half of the hero. It owns no animation logic: every frame it copies the self-playing Stage (see models.ts)
// onto real meshes, the camera and the lights.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { applyWoodUV, createWoodMapsAsync, yieldNow } from "./wood";
import { ALL_PARTS, MODELS, ROOM, type MatKey, type ModelDef, type PartDef, type Stage } from "./models";


type Materials = Record<MatKey, THREE.MeshStandardMaterial>;

/**
 * Adaptive quality, three tiers of the same room:
 *  - full:     any device with a graphics card and a normal amount of power (phones included) - the original picture:
 *              shadows, clear-coated wood with bump, antialiasing, up to 60 fps.
 *  - light:    a graphics card, but a weak machine (4 cores or fewer, or 4 GB of memory or less) - no shadow map, plain
 *              standard material, 30 fps; still antialiased and full-size veneer maps.
 *  - software: no graphics card at all (the browser draws with the CPU, as in PageSpeed's lab and in some virtual machines).
 *              Everything of "light", and no prefiltered reflection map: building it takes seconds of blocked page on a CPU.
 *              The room is lit by the lamps and a brighter sky light instead.
 */
interface Quality { tier: "full" | "light" | "software"; aa: boolean; shadows: boolean; physical: boolean; bump: boolean; wood: [number, number]; env: number; extraLights: boolean; fps: number; dpr: number | [number, number]; skyBoost: number }

/** True when WebGL runs on the CPU (SwiftShader, llvmpipe, ...). */
function softwareRenderer(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(name);
  } catch { return false; }
}

function pickQuality(): Quality {
  if (typeof window === "undefined") return { tier: "full", aa: true, shadows: true, physical: true, bump: true, wood: [1024, 512], env: 256, extraLights: true, fps: 60, dpr: [1, 1.5], skyBoost: 1 };
  const weak = (navigator.hardwareConcurrency || 8) <= 4
    || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
  const soft = softwareRenderer();
  const forced = new URLSearchParams(window.location.search).get("quality"); // ?quality=full|light|software, for testing
  const tier = forced === "full" || forced === "light" || forced === "software" ? forced : soft ? "software" : weak ? "light" : "full";
  if (tier === "full") return { tier, aa: true, shadows: true, physical: true, bump: true, wood: [1024, 512], env: 256, extraLights: true, fps: 60, dpr: [1, 1.5], skyBoost: 1 };
  if (tier === "light") return { tier, aa: true, shadows: false, physical: false, bump: false, wood: [1024, 512], env: 256, extraLights: false, fps: 30, dpr: [1, 1.5], skyBoost: 1 };
  return { tier, aa: false, shadows: false, physical: false, bump: false, wood: [512, 256], env: 0, extraLights: false, fps: 24, dpr: 1, skyBoost: 2.4 };
}
const Q = pickQuality();

async function createMaterials(): Promise<Materials> {
  const maps = await createWoodMapsAsync(Q.wood[0], Q.wood[1], Q.bump);
  const grain = { map: maps.map, roughnessMap: maps.roughnessMap, roughness: 0.78, ...(maps.bumpMap ? { bumpMap: maps.bumpMap, bumpScale: 0.9 } : {}) };
  return {
    walnut: Q.physical
      ? new THREE.MeshPhysicalMaterial({ ...grain, clearcoat: 0.32, clearcoatRoughness: 0.42 })
      : new THREE.MeshStandardMaterial(grain),
    oak: new THREE.MeshStandardMaterial({ color: "#c6a779", roughness: 0.72 }),
    // polished brass reflects the room; with no reflection map (software tier) a lower metalness keeps its warm colour
    brass: new THREE.MeshStandardMaterial({ color: "#c89b56", metalness: Q.env > 0 ? 1 : 0.6, roughness: Q.env > 0 ? 0.23 : 0.4 }),
    fabric: new THREE.MeshStandardMaterial({ color: "#c9b99f", roughness: 0.96 }),
    rug: new THREE.MeshStandardMaterial({ color: "#9a5b40", roughness: 1 }),
    // the lampshade glows more as the room lights up (see useFrame)
    shade: new THREE.MeshStandardMaterial({ color: "#f3e6cc", roughness: 0.9, emissive: "#ffc879", emissiveIntensity: 0.4, side: THREE.DoubleSide }),
    bookA: new THREE.MeshStandardMaterial({ color: "#7d3326", roughness: 0.8 }),
    bookB: new THREE.MeshStandardMaterial({ color: "#2f4b5c", roughness: 0.8 }),
    bookC: new THREE.MeshStandardMaterial({ color: "#d4c19a", roughness: 0.8 }),
    leaf: new THREE.MeshStandardMaterial({ color: "#56733d", roughness: 0.7, side: THREE.DoubleSide }),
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
    // upholstery gets soft, rounded edges; wood a crisp small round-over
    const soft = def.mat === "fabric" || def.mat === "rug";
    const radius = soft ? Math.min(0.035, Math.min(a, b, c) / 2.2) : Math.min(0.003, Math.min(a, b, c) / 3);
    const geo = applyWoodUV(new RoundedBoxGeometry(a, b, c, soft ? 4 : 2, radius), def.grain ?? 0, seed);
    root.add(shadowed(new THREE.Mesh(geo, m[def.mat ?? "walnut"])));
  } else if (def.kind === "cyl") {
    // size: top radius, height, bottom radius; a lampshade is open at both ends
    const geo = new THREE.CylinderGeometry(a, c, b, 32, 1, def.mat === "shade");
    root.add(shadowed(new THREE.Mesh(geo, m[def.mat ?? "brass"])));
  } else if (def.kind === "leg") {
    // size: top radius, length, bottom radius
    const wood = applyWoodUV(new THREE.CylinderGeometry(a, c, b - 0.05, 28, 1).translate(0, 0.025, 0), 1, seed);
    root.add(shadowed(new THREE.Mesh(wood, m.walnut)));
    const sabot = new THREE.CylinderGeometry(c + 0.0005, c * 0.84, 0.05, 28, 1).translate(0, -b / 2 + 0.025, 0);
    root.add(shadowed(new THREE.Mesh(sabot, m.brass)));
    const collar = new THREE.CylinderGeometry(a + 0.004, a + 0.004, 0.006, 28, 1).translate(0, b / 2 - 0.003, 0);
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
    const geo = def.flat
      ? applyWoodUV(new RoundedBoxGeometry(a, b, c, 2, 0.0025).translate((def.side ?? 1) * a / 2, 0, 0), 1, seed)
      : applyWoodUV(flutedDoor(a, b, def.side ?? 1), 1, seed);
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
function buildGhost(model: ModelDef): THREE.BufferGeometry {
  const out: number[] = [];
  const mat = new THREE.Matrix4(), e = new THREE.Euler(), v = new THREE.Vector3();
  for (const def of model.parts) {
    if (def.kind === "handle") continue;
    const [a, b, c] = def.size;
    let geo: THREE.BufferGeometry;
    if (def.kind === "leg") geo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(a, c * 0.9, b, 8, 1), 30);
    else if (def.kind === "door") geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(a, b, c).translate((def.side ?? 1) * a / 2, 0, 0));
    else if (def.kind === "cyl") geo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(a, c, b, 12, 1), 30);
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

function buildDims({ overall: OVERALL, offset }: ModelDef): THREE.BufferGeometry {
  const hw = OVERALL.width / 2, z = OVERALL.depth / 2 + 0.3, x = hw + 0.2, zf = OVERALL.depth / 2;
  const t = 0.035, y = 0.004;
  const seg = [
    -hw, y, z, hw, y, z, -hw, y, z - t, -hw, y, z + t, hw, y, z - t, hw, y, z + t,
    x, 0, zf, x, OVERALL.height, zf, x - t, 0, zf, x + t, 0, zf, x - t, OVERALL.height, zf, x + t, OVERALL.height, zf,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  return g.translate(offset[0], offset[1], offset[2]);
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

interface Labels { w: React.RefObject<HTMLSpanElement | null>; h: React.RefObject<HTMLSpanElement | null>; unit: string }
// Where the two dimension labels sit for each piece.
const LABEL_AT = MODELS.map(({ overall: o, offset }) => ({
  w: new THREE.Vector3(0, 0.004, o.depth / 2 + 0.3).add(new THREE.Vector3(...offset)),
  h: new THREE.Vector3(o.width / 2 + 0.2, o.height / 2, o.depth / 2).add(new THREE.Vector3(...offset)),
}));

// The room: floor, back wall and left wall, with a walnut skirting board along both walls.
const ROOM_W = ROOM.right - ROOM.left, ROOM_D = ROOM.front - ROOM.back;
const ROOM_CX = (ROOM.left + ROOM.right) / 2, ROOM_CZ = (ROOM.back + ROOM.front) / 2;
const WIN = { x: -0.55, y: 1.65, w: 1.0, h: 1.2 };
const projected = new THREE.Vector3();

/**
 * Paces the drawing: at most `fps` frames a second, none while the room is off screen or the tab is hidden.
 * Shaders are compiled in parallel before the first frame, so the page stays responsive while the room starts.
 */
function FrameDriver({ fps, active }: { fps: number; active: boolean }) {
  const { gl, scene, camera, invalidate } = useThree();
  const [started, setStarted] = useState(false);
  useEffect(() => {
    let alive = true;
    const go = () => { if (alive) setStarted(true); };
    if (typeof gl.compileAsync === "function") gl.compileAsync(scene, camera).then(go, go); else go();
    return () => { alive = false; };
  }, [gl, scene, camera]);
  useEffect(() => {
    if (!active || !started) return;
    const gap = 1000 / fps - 2;
    let last = 0, id = 0;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      if (document.hidden || now - last < gap) return;
      last = now; invalidate();
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [fps, active, started, invalidate]);
  return null;
}

/** Builds the room's geometry and materials in short slices (about 6 ms each) instead of one long task. */
async function buildScene() {
  const materials = await createMaterials();
  const root = new THREE.Group();
  const objects: THREE.Object3D[] = [];
  let t = performance.now();
  const slice = async () => { if (performance.now() - t > 6) { await yieldNow(); t = performance.now(); } };
  for (let i = 0; i < ALL_PARTS.length; i++) { const o = buildPart(ALL_PARTS[i].def, materials, i * 7.31 + 1.7); root.add(o); objects.push(o); await slice(); }
  const lines = [];
  for (const m of MODELS) {
    lines.push({
      ghost: new THREE.LineSegments(buildGhost(m), new THREE.LineBasicMaterial({ color: "#e3d3b4", transparent: true, opacity: 0, depthWrite: false })),
      dims: new THREE.LineSegments(buildDims(m), new THREE.LineBasicMaterial({ color: "#e3d3b4", transparent: true, opacity: 0, depthWrite: false })),
    });
    await slice();
  }
  for (const l of lines) root.add(l.ghost, l.dims);
  return { materials, root, objects, lines, pool: poolTexture() };
}
type Built = Awaited<ReturnType<typeof buildScene>>;
interface ShowroomProps { stage: Stage; night: string; onReady?: () => void; onBuilt?: () => void; labels: Labels; rtl: boolean }

function Showroom(props: ShowroomProps) {
  const [built, setBuilt] = useState<Built | null>(null);
  useEffect(() => {
    let alive = true;
    buildScene().then((b) => { if (alive) setBuilt(b); });
    return () => { alive = false; };
  }, []);
  return built ? <ShowroomScene {...props} built={built} /> : null;
}

function ShowroomScene({ stage, night, onReady, onBuilt, labels, rtl, built }: ShowroomProps & { built: Built }) {
  const { scene, camera, size } = useThree();
  useEffect(() => { onBuilt?.(); }, [onBuilt]);
  const labelModel = useRef(-1);
  const viewOffset = useRef("");

  const spot = useRef<THREE.SpotLight>(null), sun = useRef<THREE.DirectionalLight>(null), rim = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null), sweep = useRef<THREE.PointLight>(null);
  const poolMat = useRef<THREE.MeshBasicMaterial>(null), windowMat = useRef<THREE.MeshStandardMaterial>(null);
  const cam = useRef({ th: 0, ph: 0.3, r: 14, tx: 0, ty: 1.2, tz: 0 });
  const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const ready = useRef(false);
  const fog = useMemo(() => new THREE.Fog(night, 8, 20), [night]);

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
      for (const l of built.lines) for (const seg of [l.ghost, l.dims]) { seg.geometry.dispose(); (seg.material as THREE.Material).dispose(); }
      built.pool.dispose();
    };
  }, [scene, fog, built]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime, fx = stage.fx, dt = Math.min(delta, 0.05);
    // parts
    for (let i = 0; i < ALL_PARTS.length; i++) {
      const { def, model } = ALL_PARTS[i];
      const st = stage.parts[def.id], o = built.objects[i];
      o.visible = st.s > 0.001;
      if (!o.visible) continue;
      const f = 1 - st.k, ph = i * 1.37;
      o.position.set(
        st.x + Math.sin(t * 0.33 + ph) * 0.06 * f,
        st.y + stage.models[model].lift * st.k + Math.sin(t * 0.47 + ph * 1.7) * 0.08 * f,
        st.z + Math.cos(t * 0.29 + ph) * 0.05 * f,
      );
      o.rotation.set(st.rx + Math.sin(t * 0.24 + ph) * 0.07 * f, st.ry + Math.cos(t * 0.19 + ph) * 0.09 * f, st.rz + Math.sin(t * 0.21 + ph * 0.6) * 0.05 * f);
      o.scale.setScalar(st.s);
    }
    // drawings and dimension lines of each piece
    stage.models.forEach((ms, i) => {
      const { ghost, dims } = built.lines[i];
      (ghost.material as THREE.LineBasicMaterial).opacity = ms.ghost * (0.3 + 0.06 * Math.sin(t * 1.4));
      ghost.position.y = ms.lift; ghost.visible = ms.ghost > 0.002;
      (dims.material as THREE.LineBasicMaterial).opacity = ms.dims * 0.7; dims.visible = ms.dims > 0.002;
    });

    // camera: the timeline's target, damped, plus a little pointer parallax
    const portrait = size.width < size.height;
    const aspect = size.width / size.height;
    // Narrow screens pull the camera back so the whole piece fits.
    const fit = Math.max(1, ((portrait ? 0.84 : 1.08) * stage.cam.fit) / aspect);
    const pc = camera as THREE.PerspectiveCamera;
    const fov = portrait ? 38 : 30;
    if (pc.fov !== fov) { pc.fov = fov; pc.updateProjectionMatrix(); }
    // The heading and buttons sit at the bottom (and on the left on wide screens): move the picture up and to the right of them.
    const key = `${size.width}x${size.height}${rtl ? "r" : ""}`;
    if (viewOffset.current !== key) {
      viewOffset.current = key;
      pc.setViewOffset(size.width, size.height, portrait ? 0 : (rtl ? 1 : -1) * size.width * 0.16, size.height * (portrait ? 0.17 : 0.1), size.width, size.height);
    }
    const tg = stage.cam, c = cam.current, k = 1 - Math.exp(-dt * 4);
    const hold = 1 - fx.intro;
    c.th += (tg.th - hold * 0.35 - c.th) * k; c.ph += (tg.ph - c.ph) * k;
    c.r += (tg.r * fit + hold * 4 - c.r) * k; c.ty += (tg.ty - c.ty) * k;
    c.tx += (tg.tx - c.tx) * k; c.tz += (tg.tz - c.tz) * k;
    const pt = pointer.current;
    pt.sx += (pt.x - pt.sx) * (1 - Math.exp(-dt * 3)); pt.sy += (pt.y - pt.sy) * (1 - Math.exp(-dt * 3));
    const th = c.th + pt.sx * 0.07 + Math.sin(t * 0.22) * 0.025, ph = Math.max(0.02, c.ph - pt.sy * 0.035);
    camera.position.set(c.tx + c.r * Math.sin(th) * Math.cos(ph), c.ty + c.r * Math.sin(ph), c.tz + c.r * Math.cos(th) * Math.cos(ph));
    camera.lookAt(c.tx, c.ty, c.tz);

    // atmosphere: the room starts dark and gets brighter with every finished piece
    const L = fx.light;
    fog.near = c.r + 3; fog.far = c.r + 16;
    scene.environmentIntensity = 0.6 + 0.6 * L;
    built.materials.shade.emissiveIntensity = 0.4 + 1.6 * L;
    if (windowMat.current) windowMat.current.emissiveIntensity = 0.5 + 0.9 * L;
    if (spot.current) spot.current.intensity = 260 - 60 * L;
    if (sun.current) sun.current.intensity = 2.3 * L;
    if (rim.current) rim.current.intensity = 1.5 - 0.6 * L;
    if (hemi.current) hemi.current.intensity = (0.3 + 0.4 * L) * Q.skyBoost;
    if (sweep.current) { sweep.current.position.x = ROOM_CX + fx.sweep * 3.2; sweep.current.intensity = Math.max(0, 1 - fx.sweep * fx.sweep) * 10 * L; }
    if (poolMat.current) poolMat.current.opacity = 0.085 + 0.16 * L;

    // dimension labels of the piece on show
    const active = Math.round(fx.active), ms = stage.models[active], at = LABEL_AT[active];
    if (labelModel.current !== active) {
      labelModel.current = active;
      const o = MODELS[active].overall;
      if (labels.w.current) labels.w.current.textContent = mm(o.width, labels.unit);
      if (labels.h.current) labels.h.current.textContent = mm(o.height, labels.unit);
    }
    for (const [ref, point] of [[labels.w, at.w], [labels.h, at.h]] as const) {
      const node = ref.current;
      if (!node) continue;
      node.style.opacity = String(ms.dims);
      if (ms.dims < 0.002) continue;
      projected.copy(point).project(camera);
      node.style.transform = `translate(${((projected.x + 1) / 2) * size.width}px, ${((1 - projected.y) / 2) * size.height}px) translate(-50%, -50%)`;
    }
    if (!ready.current) { ready.current = true; onReady?.(); }
  });

  return (
    <>
      <primitive object={built.root} />

      {/* the room */}
      <mesh rotation-x={-Math.PI / 2} position={[ROOM_CX, 0, ROOM_CZ]} receiveShadow>
        <planeGeometry args={[ROOM_W, ROOM_D]} />
        <meshStandardMaterial color="#6a4731" roughness={0.6} />
      </mesh>
      <mesh position={[ROOM_CX, ROOM.height / 2, ROOM.back]} receiveShadow>
        <planeGeometry args={[ROOM_W, ROOM.height]} />
        <meshStandardMaterial color="#a8957f" roughness={0.95} />
      </mesh>
      <mesh rotation-y={Math.PI / 2} position={[ROOM.left, ROOM.height / 2, ROOM_CZ]} receiveShadow>
        <planeGeometry args={[ROOM_D, ROOM.height]} />
        <meshStandardMaterial color="#9b8a76" roughness={0.95} />
      </mesh>

      {/* a window on the back wall, between the wardrobe and the shelves: daylight that grows with the room's light */}
      <mesh position={[WIN.x, WIN.y, ROOM.back + 0.004]}>
        <planeGeometry args={[WIN.w, WIN.h]} />
        <meshStandardMaterial ref={windowMat} color="#fff6e4" emissive="#ffe7bf" emissiveIntensity={0.5} roughness={0.3} toneMapped={false} />
      </mesh>
      {([[0, WIN.h / 2, WIN.w + 0.12, 0.06], [0, -WIN.h / 2, WIN.w + 0.12, 0.06], [-WIN.w / 2, 0, 0.06, WIN.h], [WIN.w / 2, 0, 0.06, WIN.h]] as const).map(([dx, dy, w, h], i) => (
        <mesh key={i} position={[WIN.x + dx, WIN.y + dy, ROOM.back + 0.03]} material={built.materials.oak} castShadow receiveShadow>
          <boxGeometry args={[w, h, 0.06]} />
        </mesh>
      ))}
      <mesh position={[WIN.x, WIN.y - WIN.h / 2 - 0.04, ROOM.back + 0.08]} material={built.materials.oak} receiveShadow>
        <boxGeometry args={[WIN.w + 0.24, 0.03, 0.16]} />
      </mesh>

      {/* a framed picture above the sofa */}
      <mesh position={[ROOM.left + 0.015, 1.6, 1.35]} material={built.materials.walnut} castShadow>
        <boxGeometry args={[0.03, 0.62, 0.9]} />
      </mesh>
      <mesh position={[ROOM.left + 0.032, 1.6, 1.35]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[0.78, 0.5]} />
        <meshStandardMaterial color="#c7a978" roughness={0.9} />
      </mesh>
      <mesh position={[ROOM_CX, 0.04, ROOM.back + 0.008]} material={built.materials.walnut} receiveShadow>
        <boxGeometry args={[ROOM_W, 0.08, 0.016]} />
      </mesh>
      <mesh position={[ROOM.left + 0.008, 0.04, ROOM_CZ]} material={built.materials.walnut} receiveShadow>
        <boxGeometry args={[0.016, 0.08, ROOM_D]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[ROOM_CX, 0.003, ROOM_CZ - 0.3]} renderOrder={-2}>
        <planeGeometry args={[9, 9]} />
        <meshBasicMaterial ref={poolMat} map={built.pool} color="#fff3df" transparent opacity={0.08} depthWrite={false} toneMapped={false} fog={false} />
      </mesh>

      <hemisphereLight ref={hemi} args={["#fff4e2", "#3a2c20", 0.1]} />
      <spotLight
        ref={spot} position={[0.6, 6.6, 3.4]} angle={0.85} penumbra={0.95} decay={2} intensity={260} color="#ffe2bd"
        castShadow={Q.shadows} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0003} shadow-normalBias={0.02} shadow-radius={6}
      />
      <directionalLight ref={sun} position={[3.5, 4.5, 4]} intensity={0} color="#fff1dd" />
      <directionalLight ref={rim} position={[-2.5, 3, -5]} intensity={1.5} color="#b9cdf5" />
      {Q.extraLights && <pointLight ref={sweep} position={[0, 1.1, 1.9]} intensity={0} distance={7} decay={2} color="#fff6e8" />}

      {Q.env > 0 && <Environment resolution={Q.env} frames={1}>
        <Lightformer form="rect" intensity={3.2} color="#fff1dc" position={[0, 5, 1.5]} rotation-x={Math.PI / 2} scale={[9, 4, 1]} />
        <Lightformer form="rect" intensity={1.7} color="#ffd7ac" position={[-6, 2, 1]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={1.1} color="#cfdcf7" position={[6, 2.5, -1]} rotation-y={-Math.PI / 2} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[0, 1.4, 7]} rotation-y={Math.PI} scale={[11, 0.7, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#ffe9cf" position={[0, 2.5, -7]} scale={[10, 3, 1]} />
      </Environment>}
    </>
  );
}

/** rtl: the page text is on the right (Arabic), so the room is moved to the left instead of the right. */
export default function AssemblyScene({ stage, night, unit, rtl = false, onReady }: { stage: Stage; night: string; unit: string; rtl?: boolean; onReady?: () => void }) {
  const w = useRef<HTMLSpanElement>(null), h = useRef<HTMLSpanElement>(null);
  const labels = useMemo(() => ({ w, h, unit }), [unit]);
  // Draw only while the scene is on screen: once the visitor scrolls past the hero, the GPU rests and the rest of the
  // page scrolls smoothly (an always-running canvas costs every frame, also on phones).
  const box = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [built, setBuilt] = useState(false);
  const onBuilt = useCallback(() => setBuilt(true), []);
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
      frameloop="demand"
      shadows={Q.shadows ? "percentage" : false}
      dpr={Q.dpr}
      gl={{ antialias: Q.aa, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 30, near: 0.1, far: 80, position: [-6, 4, 10] }}
      style={{ pointerEvents: "none" }}
      fallback={<div className="px-nogl" />}
    >
      <Showroom stage={stage} night={night} onReady={onReady} onBuilt={onBuilt} labels={labels} rtl={rtl} />
      {built && <FrameDriver fps={Q.fps} active={onScreen} />}
    </Canvas>
    <span ref={w} className="px-dim" />
    <span ref={h} className="px-dim" />
    </div>
  );
}
