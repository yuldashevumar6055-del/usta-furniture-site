// Procedural walnut veneer. No image files: the colour, roughness and bump maps are painted into canvases once,
// from periodic value noise, so the texture tiles without a seam along the grain.
import * as THREE from "three";

type Noise = (x: number, y: number, px: number, py: number) => number;

function makeNoise(seed: number): Noise {
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = base[i]; base[i] = base[j]; base[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];
  const hash = (ix: number, iy: number, px: number, py: number) => {
    const x = ((ix % px) + px) % px, y = ((iy % py) + py) % py;
    return perm[(perm[(x * 31 + 7) & 255] + y * 17) & 511] / 255;
  };
  return (x, y, px, py) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, px, py), b = hash(xi + 1, yi, px, py);
    const c = hash(xi, yi + 1, px, py), d = hash(xi + 1, yi + 1, px, py);
    return a + (b - a) * u + (c - a + (a - b + d - c) * u) * v;
  };
}

export interface WoodMaps { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture | null }

// dark heartwood -> mid -> light sapwood streaks
const STOPS: [number, number, number, number][] = [
  [0.0, 50, 30, 18],
  [0.4, 84, 52, 31],
  [0.75, 112, 73, 45],
  [1.0, 140, 97, 62],
];

function ramp(t: number, out: number[]) {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < STOPS.length; i++) {
    if (x <= STOPS[i][0]) {
      const a = STOPS[i - 1], b = STOPS[i];
      const k = (x - a[0]) / (b[0] - a[0]);
      out[0] = a[1] + (b[1] - a[1]) * k; out[1] = a[2] + (b[2] - a[2]) * k; out[2] = a[3] + (b[3] - a[3]) * k;
      return;
    }
  }
}

/** Lets the browser breathe between slices of work (input, painting), so no single task blocks the page for long. */
export const yieldNow = (): Promise<void> => {
  const sch = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return sch?.yield ? sch.yield() : new Promise((resolve) => setTimeout(resolve, 0));
};

/** Same maps, painted row by row in slices of about `sliceMs`, with the page free to run between them. */
export async function createWoodMapsAsync(width: number, height: number, withBump: boolean, sliceMs = 6): Promise<WoodMaps> {
  const job = paintWood(width, height, withBump);
  let t = performance.now();
  for (;;) {
    const step = job.next();
    if (step.done) return step.value;
    if (performance.now() - t > sliceMs) { await yieldNow(); t = performance.now(); }
  }
}

export function createWoodMaps(width = 2048, height = 1024, withBump = true): WoodMaps {
  const job = paintWood(width, height, withBump);
  for (;;) { const step = job.next(); if (step.done) return step.value; }
}

function* paintWood(width: number, height: number, withBump: boolean): Generator<void, WoodMaps> {
  const n = makeNoise(20261114);
  const mk = () => { const c = document.createElement("canvas"); c.width = width; c.height = height; return c; };
  const cCol = mk(), cRough = mk(), cBump = mk();
  const gCol = cCol.getContext("2d")!, gRough = cRough.getContext("2d")!, gBump = cBump.getContext("2d")!;
  const dCol = gCol.createImageData(width, height), dRough = gRough.createImageData(width, height), dBump = gBump.createImageData(width, height);
  const rgb = [0, 0, 0];
  const TAU = Math.PI * 2;
  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const broad = n(u * 2, v * 7, 2, 7);
      const streak = n(u * 5, v * 46, 5, 46);
      const fibre = n(u * 14, v * 230, 14, 230);
      const wobble = n(u * 2, v * 2, 2, 2);
      let ring = 0.5 + 0.5 * Math.sin(TAU * (v * 13 + wobble * 0.8));
      ring = Math.pow(ring, 1.4);
      let t = 0.42 * broad + 0.26 * streak + 0.18 * fibre + 0.14 * ring;
      t = (t - 0.5) * 1.5 + 0.5;
      const pore = n(u * 110, v * 520, 110, 520) > 0.8 ? 0.1 : 0;
      t -= pore;
      ramp(t, rgb);
      const i = (y * width + x) * 4;
      dCol.data[i] = rgb[0]; dCol.data[i + 1] = rgb[1]; dCol.data[i + 2] = rgb[2]; dCol.data[i + 3] = 255;
      const r = Math.round(255 * Math.min(1, Math.max(0, 0.46 + 0.34 * (1 - t) + pore)));
      dRough.data[i] = r; dRough.data[i + 1] = r; dRough.data[i + 2] = r; dRough.data[i + 3] = 255;
      const b = Math.round(255 * Math.min(1, Math.max(0, 0.25 + t * 0.75)));
      if (withBump) { dBump.data[i] = b; dBump.data[i + 1] = b; dBump.data[i + 2] = b; dBump.data[i + 3] = 255; }
    }
    yield;
  }
  gCol.putImageData(dCol, 0, 0); gRough.putImageData(dRough, 0, 0); gBump.putImageData(dBump, 0, 0);
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(cCol, true), roughnessMap: tex(cRough, false), bumpMap: withBump ? tex(cBump, false) : null };
}

/**
 * Real-scale wood UVs for any geometry: u runs along the grain axis, v across it, in metres.
 * One texture tile is 1.4 m long and 0.7 m wide. Every part gets its own offset so no two panels look cut from the same spot.
 */
export function applyWoodUV(geo: THREE.BufferGeometry, grain: 0 | 1 | 2, seed: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const uv = new THREE.Float32BufferAttribute(pos.count * 2, 2);
  const o = [0, 1, 2].filter((a) => a !== grain);
  const ou = (seed * 0.371) % 1, ov = (seed * 0.613) % 1;
  const p = [0, 0, 0], nn = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i);
    nn[0] = Math.abs(nor.getX(i)); nn[1] = Math.abs(nor.getY(i)); nn[2] = Math.abs(nor.getZ(i));
    let u: number, v: number;
    if (nn[grain] > 0.9) { u = p[o[0]] * 2; v = p[o[1]]; }
    else { u = p[grain]; v = p[o[0]] * (1 - nn[o[0]]) + p[o[1]] * (1 - nn[o[1]]); }
    uv.setXY(i, u / 1.4 + ou, v / 0.7 + ov);
  }
  geo.setAttribute("uv", uv);
  return geo;
}
