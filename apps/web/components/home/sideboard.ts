// The sideboard as data: every part, where it lives when assembled ("home"), where it floats before assembly ("from"),
// and the scroll timeline that moves each part between the two. No rendering here: the scene only reads this state.
import gsap from "gsap";

export type V3 = [number, number, number];
export type PartKind = "panel" | "leg" | "drawer" | "door" | "handle";

export interface PartDef {
  id: string;
  kind: PartKind;
  /** panel: w, h, d. drawer/door: front w, h, thickness. handle: bar length. */
  size: V3;
  grain?: 0 | 1 | 2;
  home: V3;
  homeRot?: V3;
  from: V3;
  fromRot: V3;
  /** door: +1 hinged on its left edge, -1 on its right. handle: true = vertical bar. */
  side?: 1 | -1;
  vertical?: boolean;
}

export interface PartState { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number; k: number }

export interface Stage {
  parts: Record<string, PartState>;
  fx: {
    /** 0..100, position on the assembly timeline (drives the camera path). */
    p: number;
    /** 0 = dark workshop, 1 = lit studio. */
    light: number;
    ghost: number;
    dims: number;
    /** The carcass hovers until it has legs, then is set down. */
    lift: number;
    sweep: number;
    /** Time-based entrance, not scroll. */
    intro: number;
  };
}

// ---- dimensions, metres ----
export const LEG = 0.22;          // leg height
const T = 0.022;                  // panel thickness
const W = 2.0;                    // carcass width
const D = 0.46;                   // carcass depth
const H = 0.6;                    // carcass height
const TOP_T = 0.034;
const F = 0.022;                  // front thickness
const G = 0.003;                  // gap between fronts
const IW = W - 2 * T;             // inner width
const DIV = 0.018;
const BAY = (IW - 2 * DIV) / 3;
const XD = IW / 2 - BAY - DIV / 2;                 // divider centre
const FW = (IW - 4 * G) / 3;                       // front width
const DH = (H - 4 * G) / 3;                        // drawer front height
const Y0 = LEG;
const MIDY = Y0 + T + (H - T) / 2;
export const OVERALL = { width: W + 0.04, height: LEG + H + TOP_T, depth: D + 0.03 };

const leg = (id: string, sx: 1 | -1, sz: 1 | -1, from: V3, fromRot: V3): PartDef => ({
  id, kind: "leg", size: [0.028, LEG, 0.016], grain: 1,
  home: [sx * 0.86, LEG / 2, sz * 0.15], homeRot: [-sz * 0.075, 0, sx * 0.075], from, fromRot,
});

export const PARTS: PartDef[] = [
  // carcass
  { id: "bottom", kind: "panel", size: [IW, T, D - F], grain: 0, home: [0, Y0 + T / 2, -F / 2], from: [0.35, 0.5, 1.5], fromRot: [0.3, 0.55, 0.1] },
  { id: "sideL", kind: "panel", size: [T, H, D], grain: 1, home: [-(W / 2 - T / 2), Y0 + H / 2, 0], from: [-2.7, 1.45, -0.3], fromRot: [0.2, -0.75, 0.38] },
  { id: "sideR", kind: "panel", size: [T, H, D], grain: 1, home: [W / 2 - T / 2, Y0 + H / 2, 0], from: [2.8, 1.1, 0.4], fromRot: [-0.15, 0.85, -0.32] },
  { id: "back", kind: "panel", size: [IW, H - T, 0.012], grain: 0, home: [0, MIDY, -D / 2 + 0.006], from: [0.2, 1.75, -2.4], fromRot: [0.16, 0.28, -0.08] },
  { id: "divL", kind: "panel", size: [DIV, H - T, D - F - 0.012], grain: 1, home: [-XD, MIDY, -F / 2 + 0.006], from: [-1.45, 2.45, -1.1], fromRot: [0.6, 0.3, 0.55] },
  { id: "divR", kind: "panel", size: [DIV, H - T, D - F - 0.012], grain: 1, home: [XD, MIDY, -F / 2 + 0.006], from: [1.6, 2.55, -0.8], fromRot: [-0.5, -0.4, -0.62] },
  { id: "shelfL", kind: "panel", size: [BAY, DIV, D - F - 0.04], grain: 0, home: [-(XD + DIV / 2 + BAY / 2), MIDY, -F / 2 - 0.008], from: [-2.1, 0.55, 1.5], fromRot: [0.32, 0.9, 0.2] },
  { id: "shelfR", kind: "panel", size: [BAY, DIV, D - F - 0.04], grain: 0, home: [XD + DIV / 2 + BAY / 2, MIDY, -F / 2 - 0.008], from: [2.3, 0.5, 1.6], fromRot: [0.22, -0.8, -0.25] },
  { id: "top", kind: "panel", size: [W + 0.04, TOP_T, D + 0.03], grain: 0, home: [0, Y0 + H + TOP_T / 2, 0.005], from: [-0.2, 3.05, 0.1], fromRot: [-0.26, -0.36, 0.12] },
  // legs
  leg("leg1", -1, 1, [-1.35, 0.3, 2.3], [0.2, 0.4, 1.35]),
  leg("leg2", 1, 1, [1.6, 0.35, 2.2], [0.1, -0.5, -1.25]),
  leg("leg3", -1, -1, [-0.55, 0.22, 2.7], [1.3, 0.2, 0.3]),
  leg("leg4", 1, -1, [0.8, 0.24, 2.6], [-1.2, 0.6, 0.2]),
  // drawers, bottom to top
  ...[0, 1, 2].map((i): PartDef => ({
    id: `drawer${i + 1}`, kind: "drawer", size: [FW, DH, F], grain: 0,
    home: [0, Y0 + G + DH / 2 + i * (DH + G), D / 2 - F / 2],
    from: ([[-2.5, 0.75, 2.0], [-1.9, 2.0, 1.2], [2.0, 2.2, 0.9]] as V3[])[i],
    fromRot: ([[0.25, -0.4, 0.1], [-0.2, 0.7, -0.15], [0.3, -0.75, 0.2]] as V3[])[i],
  })),
  // fluted doors, hinged on their outer edge
  { id: "doorL", kind: "door", side: 1, size: [FW, H - 2 * G, F], grain: 1, home: [-(IW / 2 - G), Y0 + H / 2, D / 2 - F / 2], from: [-3.5, 2.3, 0.5], fromRot: [0.1, -1.15, 0.2] },
  { id: "doorR", kind: "door", side: -1, size: [FW, H - 2 * G, F], grain: 1, home: [IW / 2 - G, Y0 + H / 2, D / 2 - F / 2], from: [3.6, 2.1, -0.5], fromRot: [0, 1.25, -0.16] },
  // brass
  { id: "handleL", kind: "handle", vertical: true, size: [0.3, 0, 0], home: [-(FW / 2 + G + 0.075), Y0 + H / 2, D / 2 - 0.002], from: [-1.75, 0.34, 2.35], fromRot: [0.6, 0.4, 1.2] },
  { id: "handleR", kind: "handle", vertical: true, size: [0.3, 0, 0], home: [FW / 2 + G + 0.075, Y0 + H / 2, D / 2 - 0.002], from: [1.85, 0.4, 2.3], fromRot: [-0.5, -0.3, -1.1] },
  ...[0, 1, 2].map((i): PartDef => ({
    id: `pull${i + 1}`, kind: "handle", size: [0.2, 0, 0],
    home: [0, Y0 + G + DH / 2 + i * (DH + G), D / 2],
    from: [2.25 + i * 0.2, 0.28 + i * 0.09, 1.95 - i * 0.12], fromRot: [0.4 * (i - 1), 0.5, 0.7 - i * 0.6],
  })),
];

export function createStage(): Stage {
  const parts: Stage["parts"] = {};
  for (const d of PARTS) parts[d.id] = { x: d.from[0], y: d.from[1], z: d.from[2], rx: d.fromRot[0], ry: d.fromRot[1], rz: d.fromRot[2], s: 1, k: 0 };
  return { parts, fx: { p: 0, light: 0, ghost: 0, dims: 0, lift: 0.26, sweep: -1, intro: 0 } };
}

interface Approach { dx?: number; dy?: number; dz?: number; rx?: number; ry?: number; rz?: number }

/**
 * Timeline of exactly 100 units; the hero scroll scrubs it. Each part travels in two beats: it flies to a point lined up with
 * its seat, pauses for an instant, then slides home along one axis, the way a part is offered up and pushed in by hand.
 */
export function buildAssemblyTimeline(stage: Stage): gsap.core.Timeline {
  const tl = gsap.timeline({ paused: true, defaults: { overwrite: false } });
  const def = (id: string) => PARTS.find((d) => d.id === id)!;
  const fly = (id: string, at: number, dur: number, a: Approach = {}, split = 0.6) => {
    const d = def(id), st = stage.parts[id], r = d.homeRot ?? [0, 0, 0];
    const first = dur * split;
    tl.to(st, {
      x: d.home[0] + (a.dx ?? 0), y: d.home[1] + (a.dy ?? 0), z: d.home[2] + (a.dz ?? 0),
      rx: r[0] + (a.rx ?? 0), ry: r[1] + (a.ry ?? 0), rz: r[2] + (a.rz ?? 0),
      k: 0.9, duration: first, ease: "power2.inOut",
    }, at);
    tl.to(st, { x: d.home[0], y: d.home[1], z: d.home[2], rx: r[0], ry: r[1], rz: r[2], k: 1, duration: dur - first, ease: "power2.out" }, at + first);
  };

  tl.to(stage.fx, { p: 100, duration: 100, ease: "none" }, 0);

  // Scene 1 (0-12): parts drift, the drawing of the finished piece appears.
  tl.to(stage.fx, { ghost: 1, duration: 7, ease: "power1.inOut" }, 4);

  // Carcass (12-41)
  fly("bottom", 12, 8, { dy: 0.28 });
  fly("sideL", 16, 9, { dx: -0.55 });
  fly("sideR", 17.5, 9, { dx: 0.55 });
  fly("back", 23, 8, { dz: -0.6 });
  fly("divL", 27, 7, { dy: 0.75 });
  fly("divR", 28.5, 7, { dy: 0.75 });
  fly("shelfL", 31, 6.5, { dz: 0.7 });
  fly("shelfR", 32, 6.5, { dz: 0.7 });
  fly("top", 34, 8, { dy: 0.42 });

  // Legs (41-55): offered up from below, turned in like a threaded fitting, then the piece is set down.
  fly("leg1", 41, 8, { dy: -0.3, ry: Math.PI * 3 });
  fly("leg2", 42.2, 8, { dy: -0.3, ry: -Math.PI * 3 });
  fly("leg3", 43.4, 8, { dy: -0.3, ry: Math.PI * 3 });
  fly("leg4", 44.6, 8, { dy: -0.3, ry: -Math.PI * 3 });
  tl.to(stage.fx, { lift: 0, duration: 4, ease: "power2.inOut" }, 52.5);

  // Drawers (56-70): line up in front, slide in.
  fly("drawer1", 56, 8, { dz: 0.72 }, 0.55);
  fly("drawer2", 59, 8, { dz: 0.72 }, 0.55);
  fly("drawer3", 62, 8, { dz: 0.72 }, 0.55);

  // Doors (69-82): hung open on the hinge line, then closed.
  fly("doorL", 69, 11, { ry: -1.95 }, 0.5);
  fly("doorR", 71, 11, { ry: 1.95 }, 0.5);
  tl.to(stage.fx, { ghost: 0, duration: 14, ease: "power1.in" }, 66);

  // Brass (81-88)
  for (const [i, id] of ["pull1", "pull2", "pull3", "handleL", "handleR"].entries()) fly(id, 81 + i * 0.7, 4.6, { dz: 0.22 }, 0.62);

  // Final reveal (86-100): the lights come up, a highlight travels across the fluting, the drawing gets its dimensions.
  tl.to(stage.fx, { light: 1, duration: 7, ease: "power2.inOut" }, 85.5);
  tl.to(stage.fx, { sweep: 1, duration: 12, ease: "sine.inOut" }, 88);
  tl.to(stage.fx, { dims: 1, duration: 4, ease: "power2.out" }, 91);
  return tl;
}

// ---- camera path: azimuth, elevation, distance, look-at height, sampled by timeline position ----
const CAM: { p: number; th: number; ph: number; r: number; ty: number }[] = [
  { p: 0, th: -0.62, ph: 0.34, r: 8.6, ty: 1.3 },
  { p: 12, th: -0.42, ph: 0.3, r: 7.4, ty: 1.15 },
  { p: 30, th: 0.2, ph: 0.3, r: 5.6, ty: 0.85 },
  { p: 41, th: 0.52, ph: 0.2, r: 5.0, ty: 0.62 },
  { p: 53, th: 0.64, ph: 0.07, r: 4.5, ty: 0.42 },
  { p: 64, th: 0.2, ph: 0.2, r: 4.2, ty: 0.56 },
  { p: 76, th: -0.46, ph: 0.2, r: 4.3, ty: 0.56 },
  { p: 86, th: -0.3, ph: 0.1, r: 3.2, ty: 0.56 },
  { p: 93, th: 0.1, ph: 0.13, r: 4.3, ty: 0.36 },
  { p: 100, th: 0.56, ph: 0.17, r: 5.0, ty: 0.12 },
];
type CamKey = "th" | "ph" | "r" | "ty";

/** Cubic Hermite through the keys (finite-difference tangents), so the camera never stops dead at a key. */
export function sampleCamera(p: number, out: { th: number; ph: number; r: number; ty: number }) {
  const x = Math.min(100, Math.max(0, p));
  let i = 0;
  while (i < CAM.length - 2 && x > CAM[i + 1].p) i++;
  const a = CAM[i], b = CAM[i + 1], h = b.p - a.p, s = (x - a.p) / h;
  const s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  for (const key of ["th", "ph", "r", "ty"] as CamKey[]) {
    const prev = CAM[Math.max(0, i - 1)], next = CAM[Math.min(CAM.length - 1, i + 2)];
    const m0 = (b[key] - prev[key]) / (b.p - prev.p), m1 = (next[key] - a[key]) / (next.p - a.p);
    out[key] = h00 * a[key] + h10 * h * m0 + h01 * b[key] + h11 * h * m1;
  }
  return out;
}
