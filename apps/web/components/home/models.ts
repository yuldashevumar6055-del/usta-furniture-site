// The furniture of the home-page show, as data: every part of every piece, where it sits when assembled ("home") and where it
// floats before ("from"), plus the self-playing timeline that assembles the pieces one after another, in a loop.
// No rendering here: the scene (assembly-scene.tsx) only copies this state onto meshes every frame.
import gsap from "gsap";

export type V3 = [number, number, number];
export type PartKind = "panel" | "leg" | "drawer" | "door" | "handle" | "cyl";
/** Surface of a part; wood (walnut) unless said otherwise. */
export type MatKey = "walnut" | "oak" | "brass" | "fabric" | "rug" | "shade" | "bookA" | "bookB" | "bookC" | "leaf";

export interface PartDef {
  id: string;
  kind: PartKind;
  /** panel: w, h, d. leg: top radius, length, bottom radius. cyl: top radius, height, bottom radius.
   *  drawer/door: front w, h, thickness. handle: bar length. */
  size: V3;
  mat?: MatKey;
  grain?: 0 | 1 | 2;
  home: V3;
  homeRot?: V3;
  from: V3;
  fromRot: V3;
  /** door: +1 hinged on its left edge, -1 on its right. handle: true = vertical bar. */
  side?: 1 | -1;
  vertical?: boolean;
  /** door: plain flat front instead of the fluted one. */
  flat?: boolean;
}

interface Approach { dx?: number; dy?: number; dz?: number; rx?: number; ry?: number; rz?: number }
/** One move of the assembly: part id, start (s, from the start of the assembly), duration (s), approach, share of the first beat. */
type Step = [id: string, at: number, dur: number, approach?: Approach, split?: number];

export interface ModelDef {
  prefix: string;
  /** Where the piece stands in the room (its parts are already moved there). */
  offset: V3;
  parts: PartDef[];
  /** Overall size for the dimension lines. */
  overall: { width: number; height: number; depth: number };
  /** Finished-piece camera distance and look-at height; fit = how wide the piece frames compared with the sideboard. */
  view: { r: number; ty: number; fit: number };
  steps: Step[];
  /** When the drawing of the finished piece fades out: [start, duration]. */
  ghostOut: [number, number];
  /** Length of the assembly, s. */
  duration: number;
  /** The carcass hovers this high until it gets its legs, and is set down at `at`. */
  lift?: { height: number; at: number };
  /** No dimension lines for this one (a sofa or shelves are not measured for the visitor). */
  noDims?: boolean;
}

export interface PartState { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number; k: number }
export interface ModelState { ghost: number; dims: number; lift: number; built: number }

export interface Stage {
  parts: Record<string, PartState>;
  models: ModelState[];
  /** Orbit around the look-at point (tx, ty, tz). */
  cam: { th: number; ph: number; r: number; tx: number; ty: number; tz: number; fit: number };
  fx: {
    /** Index of the piece being shown. */
    active: number;
    /** 0 = dark workshop, 1 = lit piece. */
    light: number;
    sweep: number;
    /** Time-based entrance of the whole scene. */
    intro: number;
  };
}

type PartInput = Omit<PartDef, "from" | "fromRot"> & Partial<Pick<PartDef, "from" | "fromRot">>;

// Deterministic "random" in -1..1, so the scattered parts land in the same place on every visit.
const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
const scatter = (home: V3, i: number): Pick<PartDef, "from" | "fromRot"> => ({
  from: [home[0] * 1.35 + rnd(i) * 1.2, home[1] + 0.8 + Math.abs(rnd(i + 0.5)) * 1.4, home[2] + 0.5 + rnd(i + 1.3) * 1.3],
  fromRot: [rnd(i + 2.1) * 0.7, rnd(i + 3.7) * 0.9, rnd(i + 5.3) * 0.6],
});
// ---- the room all pieces are assembled in: a back wall, a wall on the left, the floor at y = 0 ----
export const ROOM = { back: -1.62, left: -2.82, right: 3.0, front: 2.8, height: 3.0 };
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/**
 * Gives every part of a piece a unique id and, where none is given, a scattered starting pose, then moves the piece to its
 * place in the room. Floating parts are kept in front of the walls, so none starts hidden behind one.
 */
const finish = (prefix: string, offset: V3, parts: PartInput[]): PartDef[] =>
  parts.map((p, i) => {
    const d: PartDef = { ...scatter(p.home, i * 3.17 + prefix.charCodeAt(0)), ...p, id: `${prefix}-${p.id}` };
    const from = add(d.from, offset);
    return {
      ...d, home: add(d.home, offset),
      from: [Math.max(from[0], ROOM.left + 0.35), Math.max(from[1], 0.25), Math.max(from[2], ROOM.back + 0.45)],
    };
  });

const SIDEBOARD_AT: V3 = [1.15, 0, ROOM.back + 0.26];
const WARDROBE_AT: V3 = [-1.85, 0, ROOM.back + 0.3];
const DINING_AT: V3 = [-0.25, 0, 0.55];
const SOFA_AT: V3 = [ROOM.left + 0.47, 0, 1.35];
const SHELVES_AT: V3 = [1.15, 0, ROOM.back];

const T = 0.022;   // panel thickness
const F = 0.022;   // front thickness
const G = 0.003;   // gap between fronts

// ---------------------------------------------------------------- 1. sideboard
const SIDEBOARD = ((): ModelDef => {
  const LEG = 0.22, W = 2.0, D = 0.46, H = 0.6, TOP_T = 0.034, IW = W - 2 * T, DIV = 0.018;
  const BAY = (IW - 2 * DIV) / 3, XD = IW / 2 - BAY - DIV / 2, FW = (IW - 4 * G) / 3, DH = (H - 4 * G) / 3;
  const Y0 = LEG, MIDY = Y0 + T + (H - T) / 2;
  const leg = (id: string, sx: 1 | -1, sz: 1 | -1, from: V3, fromRot: V3): PartInput => ({
    id, kind: "leg", size: [0.03, LEG, 0.019], grain: 1, home: [sx * 0.86, LEG / 2, sz * 0.15], homeRot: [-sz * 0.075, 0, sx * 0.075], from, fromRot,
  });
  const parts = finish("sb", SIDEBOARD_AT, [
    { id: "bottom", kind: "panel", size: [IW, T, D - F], grain: 0, home: [0, Y0 + T / 2, -F / 2], from: [0.35, 0.5, 1.5], fromRot: [0.3, 0.55, 0.1] },
    { id: "sideL", kind: "panel", size: [T, H, D], grain: 1, home: [-(W / 2 - T / 2), Y0 + H / 2, 0], from: [-2.7, 1.45, -0.3], fromRot: [0.2, -0.75, 0.38] },
    { id: "sideR", kind: "panel", size: [T, H, D], grain: 1, home: [W / 2 - T / 2, Y0 + H / 2, 0], from: [2.8, 1.1, 0.4], fromRot: [-0.15, 0.85, -0.32] },
    { id: "back", kind: "panel", size: [IW, H - T, 0.012], grain: 0, home: [0, MIDY, -D / 2 + 0.006], from: [0.2, 1.75, -2.4], fromRot: [0.16, 0.28, -0.08] },
    { id: "divL", kind: "panel", size: [DIV, H - T, D - F - 0.012], grain: 1, home: [-XD, MIDY, -F / 2 + 0.006], from: [-1.45, 2.45, -1.1], fromRot: [0.6, 0.3, 0.55] },
    { id: "divR", kind: "panel", size: [DIV, H - T, D - F - 0.012], grain: 1, home: [XD, MIDY, -F / 2 + 0.006], from: [1.6, 2.55, -0.8], fromRot: [-0.5, -0.4, -0.62] },
    { id: "shelfL", kind: "panel", size: [BAY, DIV, D - F - 0.04], grain: 0, home: [-(XD + DIV / 2 + BAY / 2), MIDY, -F / 2 - 0.008], from: [-2.1, 0.55, 1.5], fromRot: [0.32, 0.9, 0.2] },
    { id: "shelfR", kind: "panel", size: [BAY, DIV, D - F - 0.04], grain: 0, home: [XD + DIV / 2 + BAY / 2, MIDY, -F / 2 - 0.008], from: [2.3, 0.5, 1.6], fromRot: [0.22, -0.8, -0.25] },
    { id: "top", kind: "panel", size: [W + 0.04, TOP_T, D + 0.03], grain: 0, home: [0, Y0 + H + TOP_T / 2, 0.005], from: [-0.2, 3.05, 0.1], fromRot: [-0.26, -0.36, 0.12] },
    leg("leg1", -1, 1, [-1.35, 0.3, 2.3], [0.2, 0.4, 1.35]),
    leg("leg2", 1, 1, [1.6, 0.35, 2.2], [0.1, -0.5, -1.25]),
    leg("leg3", -1, -1, [-0.55, 0.22, 2.7], [1.3, 0.2, 0.3]),
    leg("leg4", 1, -1, [0.8, 0.24, 2.6], [-1.2, 0.6, 0.2]),
    ...[0, 1, 2].map((i): PartInput => ({
      id: `drawer${i + 1}`, kind: "drawer", size: [FW, DH, F], grain: 0,
      home: [0, Y0 + G + DH / 2 + i * (DH + G), D / 2 - F / 2],
      from: ([[-2.5, 0.75, 2.0], [-1.9, 2.0, 1.2], [2.0, 2.2, 0.9]] as V3[])[i],
      fromRot: ([[0.25, -0.4, 0.1], [-0.2, 0.7, -0.15], [0.3, -0.75, 0.2]] as V3[])[i],
    })),
    { id: "doorL", kind: "door", side: 1, size: [FW, H - 2 * G, F], grain: 1, home: [-(IW / 2 - G), Y0 + H / 2, D / 2 - F / 2], from: [-3.5, 2.3, 0.5], fromRot: [0.1, -1.15, 0.2] },
    { id: "doorR", kind: "door", side: -1, size: [FW, H - 2 * G, F], grain: 1, home: [IW / 2 - G, Y0 + H / 2, D / 2 - F / 2], from: [3.6, 2.1, -0.5], fromRot: [0, 1.25, -0.16] },
    { id: "handleL", kind: "handle", vertical: true, size: [0.3, 0, 0], home: [-(FW / 2 + G + 0.075), Y0 + H / 2, D / 2 - 0.002], from: [-1.75, 0.34, 2.35], fromRot: [0.6, 0.4, 1.2] },
    { id: "handleR", kind: "handle", vertical: true, size: [0.3, 0, 0], home: [FW / 2 + G + 0.075, Y0 + H / 2, D / 2 - 0.002], from: [1.85, 0.4, 2.3], fromRot: [-0.5, -0.3, -1.1] },
    ...[0, 1, 2].map((i): PartInput => ({
      id: `pull${i + 1}`, kind: "handle", size: [0.2, 0, 0],
      home: [0, Y0 + G + DH / 2 + i * (DH + G), D / 2],
      from: [2.25 + i * 0.2, 0.28 + i * 0.09, 1.95 - i * 0.12], fromRot: [0.4 * (i - 1), 0.5, 0.7 - i * 0.6],
    })),
  ]);
  const steps: Step[] = [
    ["bottom", 0, 0.8, { dy: 0.28 }], ["sideL", 0.4, 0.9, { dx: -0.55 }], ["sideR", 0.55, 0.9, { dx: 0.55 }],
    ["back", 1.1, 0.8, { dz: -0.6 }], ["divL", 1.5, 0.7, { dy: 0.75 }], ["divR", 1.65, 0.7, { dy: 0.75 }],
    ["shelfL", 1.9, 0.65, { dz: 0.7 }], ["shelfR", 2.0, 0.65, { dz: 0.7 }], ["top", 2.2, 0.8, { dy: 0.42 }],
    // legs: offered up from below and turned in like a threaded fitting, then the piece is set down
    ["leg1", 2.9, 0.8, { dy: -0.3, ry: Math.PI * 3 }], ["leg2", 3.02, 0.8, { dy: -0.3, ry: -Math.PI * 3 }],
    ["leg3", 3.14, 0.8, { dy: -0.3, ry: Math.PI * 3 }], ["leg4", 3.26, 0.8, { dy: -0.3, ry: -Math.PI * 3 }],
    ["drawer1", 4.4, 0.8, { dz: 0.72 }, 0.55], ["drawer2", 4.7, 0.8, { dz: 0.72 }, 0.55], ["drawer3", 5.0, 0.8, { dz: 0.72 }, 0.55],
    // doors: hung open on the hinge line, then closed
    ["doorL", 5.7, 1.1, { ry: -1.95 }, 0.5], ["doorR", 5.9, 1.1, { ry: 1.95 }, 0.5],
    ...["pull1", "pull2", "pull3", "handleL", "handleR"].map((id, i): Step => [id, 6.9 + i * 0.07, 0.46, { dz: 0.22 }, 0.62]),
  ];
  return {
    prefix: "sb", offset: SIDEBOARD_AT, parts, steps, duration: 7.5, ghostOut: [5.4, 1.4], lift: { height: 0.26, at: 4.05 },
    overall: { width: W + 0.04, height: LEG + H + TOP_T, depth: D + 0.03 }, view: { r: 4.4, ty: 0.42, fit: 1 },
  };
})();

// ---------------------------------------------------------------- 2. wardrobe
const WARDROBE = ((): ModelDef => {
  const W = 1.2, D = 0.56, P = 0.08, HS = 1.98, TOP_T = 0.03, IW = W - 2 * T, DW = (IW - 3 * G) / 2;
  const parts = finish("wr", WARDROBE_AT, [
    { id: "plinth", kind: "panel", size: [W - 0.08, P, D - 0.08], grain: 0, home: [0, P / 2, -0.01] },
    { id: "bottom", kind: "panel", size: [IW, T, D - F], grain: 0, home: [0, P + T / 2, -F / 2] },
    { id: "sideL", kind: "panel", size: [T, HS, D], grain: 1, home: [-(W / 2 - T / 2), P + HS / 2, 0] },
    { id: "sideR", kind: "panel", size: [T, HS, D], grain: 1, home: [W / 2 - T / 2, P + HS / 2, 0] },
    { id: "back", kind: "panel", size: [IW, HS - T, 0.012], grain: 0, home: [0, P + T + (HS - T) / 2, -D / 2 + 0.006] },
    ...[0.55, 1.05, 1.55].map((y, i): PartInput => ({ id: `shelf${i + 1}`, kind: "panel", size: [IW, T, D - F - 0.03], grain: 0, home: [0, P + y, -F / 2 - 0.009] })),
    { id: "top", kind: "panel", size: [W + 0.02, TOP_T, D + 0.02], grain: 0, home: [0, P + HS + TOP_T / 2, 0.005] },
    { id: "doorL", kind: "door", flat: true, side: 1, size: [DW, HS - 2 * G, F], grain: 1, home: [-(IW / 2 - G), P + HS / 2, D / 2 - F / 2] },
    { id: "doorR", kind: "door", flat: true, side: -1, size: [DW, HS - 2 * G, F], grain: 1, home: [IW / 2 - G, P + HS / 2, D / 2 - F / 2] },
    { id: "handleL", kind: "handle", vertical: true, size: [0.5, 0, 0], home: [-0.05, P + HS * 0.52, D / 2 - 0.002] },
    { id: "handleR", kind: "handle", vertical: true, size: [0.5, 0, 0], home: [0.05, P + HS * 0.52, D / 2 - 0.002] },
  ]);
  const steps: Step[] = [
    ["plinth", 0, 0.8, { dy: 0.3 }], ["bottom", 0.5, 0.8, { dy: 0.3 }],
    ["sideL", 0.9, 0.9, { dx: -0.5 }], ["sideR", 1.05, 0.9, { dx: 0.5 }], ["back", 1.6, 0.8, { dz: -0.6 }],
    ["shelf1", 2.1, 0.7, { dz: 0.7 }], ["shelf2", 2.3, 0.7, { dz: 0.7 }], ["shelf3", 2.5, 0.7, { dz: 0.7 }],
    ["top", 2.9, 0.8, { dy: 0.45 }],
    ["doorL", 3.6, 1.2, { ry: -1.9 }, 0.5], ["doorR", 3.8, 1.2, { ry: 1.9 }, 0.5],
    ["handleL", 4.9, 0.5, { dz: 0.22 }, 0.62], ["handleR", 5.0, 0.5, { dz: 0.22 }, 0.62],
  ];
  return {
    prefix: "wr", offset: WARDROBE_AT, parts, steps, duration: 5.5, ghostOut: [3.3, 1.3],
    overall: { width: W + 0.02, height: P + HS + TOP_T, depth: D + 0.02 }, view: { r: 7.8, ty: 0.95, fit: 0.5 },
  };
})();

// ---------------------------------------------------------------- 3. dining table with two chairs
const DINING = ((): ModelDef => {
  const TW = 1.6, TD = 0.86, TH = 0.75, TOP_T = 0.04, LL = TH - TOP_T, SEAT = 0.46, CL = SEAT - 0.02, CX = 1.08;
  const corners = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
  const chair = (n: number, sx: 1 | -1): PartInput[] => [
    ...corners.map(([a, b], i): PartInput => ({ id: `c${n}leg${i + 1}`, kind: "leg", size: [0.022, CL, 0.015], grain: 1, home: [sx * CX + a * 0.17, CL / 2, b * 0.17] })),
    { id: `c${n}seat`, kind: "panel", size: [0.42, 0.035, 0.42], grain: 0, home: [sx * CX, SEAT, 0] },
    { id: `c${n}back`, kind: "panel", size: [0.022, 0.46, 0.4], grain: 1, home: [sx * (CX + 0.2), SEAT + 0.0175 + 0.23, 0], homeRot: [0, 0, -sx * 0.1] },
  ];
  const parts = finish("dn", DINING_AT, [
    { id: "rug", kind: "panel", mat: "rug", size: [2.5, 0.01, 1.7], home: [0, 0.005, 0] },
    ...corners.map(([a, b], i): PartInput => ({ id: `leg${i + 1}`, kind: "leg", size: [0.032, LL, 0.02], grain: 1, home: [a * 0.7, LL / 2, b * 0.34] })),
    { id: "apronF", kind: "panel", size: [1.28, 0.08, 0.02], grain: 0, home: [0, LL - 0.04, 0.31] },
    { id: "apronB", kind: "panel", size: [1.28, 0.08, 0.02], grain: 0, home: [0, LL - 0.04, -0.31] },
    { id: "apronL", kind: "panel", size: [0.02, 0.08, 0.6], grain: 1, home: [-0.68, LL - 0.04, 0] },
    { id: "apronR", kind: "panel", size: [0.02, 0.08, 0.6], grain: 1, home: [0.68, LL - 0.04, 0] },
    { id: "top", kind: "panel", size: [TW, TOP_T, TD], grain: 0, home: [0, TH - TOP_T / 2, 0] },
    ...chair(1, -1), ...chair(2, 1),
  ]);
  const chairSteps = (n: number, sx: 1 | -1, at: number): Step[] => [
    ...[1, 2, 3, 4].map((i): Step => [`c${n}leg${i}`, at + (i - 1) * 0.08, 0.6, { dy: -0.25 }]),
    [`c${n}seat`, at + 0.45, 0.6, { dy: 0.3 }],
    [`c${n}back`, at + 0.8, 0.6, { dx: sx * 0.4 }],
  ];
  const steps: Step[] = [
    ["rug", 0, 0.7, { dy: 0.4 }],
    ["leg1", 0.2, 0.8, { dy: -0.3, ry: Math.PI * 3 }], ["leg2", 0.32, 0.8, { dy: -0.3, ry: -Math.PI * 3 }],
    ["leg3", 0.44, 0.8, { dy: -0.3, ry: Math.PI * 3 }], ["leg4", 0.56, 0.8, { dy: -0.3, ry: -Math.PI * 3 }],
    ["apronF", 1.1, 0.7, { dz: 0.5 }], ["apronB", 1.2, 0.7, { dz: -0.5 }], ["apronL", 1.3, 0.7, { dx: -0.5 }], ["apronR", 1.4, 0.7, { dx: 0.5 }],
    ["top", 1.9, 0.9, { dy: 0.45 }],
    ...chairSteps(1, -1, 2.9), ...chairSteps(2, 1, 4.0),
  ];
  return {
    prefix: "dn", offset: DINING_AT, parts, steps, duration: 5.5, ghostOut: [3.0, 1.8],
    overall: { width: TW, height: TH, depth: TD }, view: { r: 4.8, ty: 0.45, fit: 1.2 },
  };
})();

// ---------------------------------------------------------------- 4. sofa with a floor lamp, along the left wall
// The sofa faces the room (+x): its length runs along z, its depth along x.
const SOFA = ((): ModelDef => {
  const LEGH = 0.09, BASE = 0.24, SEATY = LEGH + BASE;
  const LAMP: V3 = [-0.1, 0, -1.7];
  const parts = finish("sf", SOFA_AT, [
    ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b], i): PartInput => ({ id: `leg${i + 1}`, kind: "leg", size: [0.022, LEGH, 0.016], grain: 1, home: [a * 0.33, LEGH / 2, b * 0.9] })),
    { id: "base", kind: "panel", mat: "fabric", size: [0.9, BASE, 2.0], home: [0, LEGH + BASE / 2, 0] },
    { id: "armL", kind: "panel", mat: "fabric", size: [0.9, 0.3, 0.15], home: [0, SEATY + 0.15, -0.925] },
    { id: "armR", kind: "panel", mat: "fabric", size: [0.9, 0.3, 0.15], home: [0, SEATY + 0.15, 0.925] },
    { id: "back", kind: "panel", mat: "fabric", size: [0.2, 0.46, 2.0], home: [-0.35, SEATY + 0.23, 0] },
    { id: "seat1", kind: "panel", mat: "fabric", size: [0.62, 0.13, 0.84], home: [0.12, SEATY + 0.065, -0.43] },
    { id: "seat2", kind: "panel", mat: "fabric", size: [0.62, 0.13, 0.84], home: [0.12, SEATY + 0.065, 0.43] },
    { id: "pillow1", kind: "panel", mat: "rug", size: [0.14, 0.34, 0.78], home: [-0.17, SEATY + 0.13 + 0.17, -0.43], homeRot: [0, 0, 0.14] },
    { id: "pillow2", kind: "panel", mat: "rug", size: [0.14, 0.34, 0.78], home: [-0.17, SEATY + 0.13 + 0.17, 0.43], homeRot: [0, 0, 0.14] },
    { id: "lampBase", kind: "cyl", mat: "brass", size: [0.15, 0.025, 0.15], home: [LAMP[0], 0.0125, LAMP[2]] },
    { id: "lampPole", kind: "cyl", mat: "brass", size: [0.012, 1.42, 0.012], home: [LAMP[0], 0.735, LAMP[2]] },
    { id: "lampShade", kind: "cyl", mat: "shade", size: [0.16, 0.28, 0.22], home: [LAMP[0], 1.52, LAMP[2]] },
  ]);
  const steps: Step[] = [
    ["leg1", 0, 0.6, { dy: -0.2 }], ["leg2", 0.08, 0.6, { dy: -0.2 }], ["leg3", 0.16, 0.6, { dy: -0.2 }], ["leg4", 0.24, 0.6, { dy: -0.2 }],
    ["base", 0.4, 0.7, { dy: 0.35 }],
    ["armL", 0.9, 0.6, { dz: -0.4 }], ["armR", 1.0, 0.6, { dz: 0.4 }], ["back", 1.2, 0.7, { dx: -0.4 }],
    ["seat1", 1.6, 0.6, { dy: 0.3 }], ["seat2", 1.75, 0.6, { dy: 0.3 }],
    ["pillow1", 2.1, 0.6, { dx: 0.3 }], ["pillow2", 2.25, 0.6, { dx: 0.3 }],
    ["lampBase", 2.5, 0.5, { dy: 0.2 }], ["lampPole", 2.7, 0.6, { dy: 0.5 }], ["lampShade", 3.0, 0.6, { dy: 0.3 }],
  ];
  return {
    prefix: "sf", offset: SOFA_AT, parts, steps, duration: 3.7, ghostOut: [2.3, 1.2], noDims: true,
    overall: { width: 0.9, height: 0.8, depth: 2.0 }, view: { r: 4.6, ty: 0.55, fit: 0.9 },
  };
})();

// ---------------------------------------------------------------- 5. wall shelves with books, above the sideboard
const SHELVES = ((): ModelDef => {
  const Y1 = 1.45, Y2 = 1.85, Z = 0.12, T2 = 0.03;
  const mats: MatKey[] = ["bookA", "bookB", "bookC"];
  const books: PartInput[] = [];
  let x = -0.6;
  for (let i = 0; i < 7; i++) {
    const w = 0.04 + (i % 3) * 0.008, h = 0.19 + ((i * 7) % 4) * 0.02;
    books.push({ id: `book${i + 1}`, kind: "panel", mat: mats[i % 3], size: [w, h, 0.17], home: [x + w / 2, Y1 + T2 / 2 + h / 2, Z] });
    x += w + 0.004;
  }
  x = -0.15;
  for (let i = 7; i < 11; i++) {
    const w = 0.045 - (i % 2) * 0.006, h = 0.2 + (i % 3) * 0.02;
    books.push({ id: `book${i + 1}`, kind: "panel", mat: mats[(i + 1) % 3], size: [w, h, 0.17], home: [x + w / 2, Y2 + T2 / 2 + h / 2, Z] });
    x += w + 0.004;
  }
  const parts = finish("sh", SHELVES_AT, [
    { id: "shelf1", kind: "panel", size: [1.3, T2, 0.24], grain: 0, home: [0, Y1, Z] },
    { id: "shelf2", kind: "panel", size: [0.9, T2, 0.24], grain: 0, home: [0.2, Y2, Z] },
    ...books,
    { id: "vase", kind: "cyl", mat: "brass", size: [0.045, 0.2, 0.035], home: [0.45, Y1 + T2 / 2 + 0.1, Z] },
  ]);
  const steps: Step[] = [
    ["shelf1", 0, 0.7, { dz: 0.4 }], ["shelf2", 0.3, 0.7, { dz: 0.4 }],
    ...books.map((b, i): Step => [b.id, 0.8 + i * 0.1, 0.5, { dy: 0.25 }]),
    ["vase", 0.8 + books.length * 0.1, 0.5, { dy: 0.25 }],
  ];
  return {
    prefix: "sh", offset: SHELVES_AT, parts, steps, duration: 2.5, ghostOut: [1.4, 1], noDims: true,
    overall: { width: 1.3, height: 0.6, depth: 0.24 }, view: { r: 4.0, ty: 1.5, fit: 0.7 },
  };
})();

// ---------------------------------------------------------------- 6. last touches: a pendant lamp over the table, a plant in the corner
// Placed in room coordinates directly (offset 0).
const DECOR = ((): ModelDef => {
  const LAMP: V3 = [DINING_AT[0], 0, DINING_AT[2]];
  const POT: V3 = [2.6, 0, ROOM.back + 0.45];
  const POT_H = 0.34;
  const leaves = [0, 1, 2, 3, 4, 5].map((i): PartInput => {
    const a = (i / 6) * Math.PI * 2, tilt = 0.28 + (i % 2) * 0.12, len = 0.75 + (i % 3) * 0.12;
    return {
      id: `leaf${i + 1}`, kind: "cyl", mat: "leaf", size: [0.004, len, 0.07],
      home: [POT[0] + Math.cos(a) * 0.07, POT_H + len / 2 - 0.05, POT[2] + Math.sin(a) * 0.07],
      homeRot: [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt],
    };
  });
  const parts = finish("dc", [0, 0, 0], [
    { id: "pot", kind: "cyl", mat: "rug", size: [0.17, POT_H, 0.12], home: [POT[0], POT_H / 2, POT[2]] },
    ...leaves,
    { id: "cord", kind: "cyl", mat: "brass", size: [0.004, 0.95, 0.004], home: [LAMP[0], ROOM.height - 0.475, LAMP[2]] },
    { id: "pendant", kind: "cyl", mat: "shade", size: [0.1, 0.24, 0.3], home: [LAMP[0], ROOM.height - 0.95 - 0.12, LAMP[2]] },
  ]);
  const steps: Step[] = [
    ["pot", 0, 0.5, { dy: 0.3 }],
    ...leaves.map((l, i): Step => [l.id, 0.3 + i * 0.08, 0.5, { dy: 0.3 }]),
    ["cord", 0.5, 0.6, { dy: 0.6 }], ["pendant", 0.8, 0.6, { dy: 0.4 }],
  ];
  return {
    prefix: "dc", offset: [0, 0, 0], parts, steps, duration: 1.5, ghostOut: [0.9, 0.6], noDims: true,
    overall: { width: 0.3, height: 0.3, depth: 0.3 }, view: { r: 7.5, ty: 1.2, fit: 1.1 },
  };
})();

export const MODELS: ModelDef[] = [SIDEBOARD, WARDROBE, DINING, SOFA, SHELVES, DECOR];
export const ALL_PARTS: { def: PartDef; model: number }[] = MODELS.flatMap((m, model) => m.parts.map((def) => ({ def, model })));

/** The whole room, seen from the front right: where the camera rests once everything stands. */
const ROOM_VIEW = { th: 0.36, ph: 0.2, r: 9.2, tx: -0.55, ty: 0.8, tz: 0, fit: 1.3 };

export function createStage(): Stage {
  const parts: Stage["parts"] = {};
  for (const { def: d } of ALL_PARTS) parts[d.id] = { x: d.from[0], y: d.from[1], z: d.from[2], rx: d.fromRot[0], ry: d.fromRot[1], rz: d.fromRot[2], s: 0, k: 0 };
  return {
    parts,
    models: MODELS.map((m) => ({ ghost: 0, dims: 0, lift: m.lift?.height ?? 0, built: 0 })),
    cam: { ...ROOM_VIEW, th: ROOM_VIEW.th - 0.2, r: ROOM_VIEW.r * 1.15 },
    fx: { active: 0, light: 0, sweep: -1, intro: 0 },
  };
}

/** The whole show runs this much faster than the times written in this file. */
// Pace: the whole loop is about 12 s, so a visitor watches it to the end: ~9 s of assembly, ~2.5 s of the finished room.
const SPEED = 2.4;
const ENTER = 1;
/** The next piece starts this long before the previous one is finished, so the room fills up without pauses. */
const OVERLAP = 1.6;
/** How long the finished, lit room stays on screen before everything flies apart and the show starts again (timeline units). */
const HOLD = 6;
const EXIT = 1.1;
/** How bright the room gets after each piece is finished; the last one lights it fully. */
const LIGHT_STEPS = [0.25, 0.4, 0.55, 0.7, 0.85, 1];

export interface ShowMark { start: number; built: number; end: number }

/**
 * The self-playing show: the pieces are assembled one after another, each in its own place in one room, and stay there.
 * Each pops in as a cloud of parts; each part flies to a point lined up with its seat, pauses for an instant, then slides
 * home along one axis, the way a part is offered up and pushed in by hand. When the last piece stands, the room lights
 * up and holds; then everything flies apart and the show starts again.
 */
export function buildShowTimeline(stage: Stage): { tl: gsap.core.Timeline; marks: ShowMark[] } {
  const tl = gsap.timeline({ paused: true, repeat: -1, defaults: { overwrite: false } });
  tl.timeScale(SPEED);
  const marks: ShowMark[] = [];
  let t = 0;

  // a fresh start on every loop: every part hidden in its cloud, the room dark
  for (const { def: d } of ALL_PARTS) {
    tl.set(stage.parts[d.id], { x: d.from[0], y: d.from[1], z: d.from[2], rx: d.fromRot[0], ry: d.fromRot[1], rz: d.fromRot[2], k: 0, s: 0 }, 0);
  }
  MODELS.forEach((m, mi) => tl.set(stage.models[mi], { lift: m.lift?.height ?? 0, built: 0, ghost: 0, dims: 0 }, 0));
  tl.set(stage.fx, { light: 0, sweep: -1 }, 0);

  MODELS.forEach((model, mi) => {
    const ms = stage.models[mi];
    const states = model.parts.map((d) => stage.parts[d.id]);
    const byId = new Map(model.parts.map((d) => [d.id, d]));
    const start = t, a0 = start + ENTER, v = model.view, [ox, , oz] = model.offset;

    // the cloud of parts appears where the piece will stand
    tl.set(stage.fx, { active: mi }, start);
    tl.to(states, { s: 1, duration: 0.9, ease: "back.out(1.6)", stagger: 0.02 }, start);
    tl.to(ms, { ghost: 1, duration: 1, ease: "power1.inOut" }, start + 0.3);

    // camera: turn towards this piece, drift slowly while it is built
    tl.to(stage.cam, { th: 0.15 + 0.12 * mi, ph: 0.24, r: v.r * 1.3, tx: ox * 0.75, ty: v.ty + 0.15, tz: oz * 0.75, fit: v.fit, duration: ENTER + 0.4, ease: "power2.inOut" }, start - 0.2);
    tl.to(stage.cam, { th: 0.45 + 0.08 * mi, ph: 0.17, r: v.r * 1.15, ty: v.ty, duration: model.duration, ease: "sine.inOut" }, a0 + 0.2);

    // assembly
    for (const [id, at, dur, ap = {}, split = 0.6] of model.steps) {
      const full = `${model.prefix}-${id}`;
      const d = byId.get(full)!, st = stage.parts[full], r = d.homeRot ?? [0, 0, 0], first = dur * split;
      tl.to(st, {
        x: d.home[0] + (ap.dx ?? 0), y: d.home[1] + (ap.dy ?? 0), z: d.home[2] + (ap.dz ?? 0),
        rx: r[0] + (ap.rx ?? 0), ry: r[1] + (ap.ry ?? 0), rz: r[2] + (ap.rz ?? 0),
        k: 0.9, duration: first, ease: "power2.inOut",
      }, a0 + at);
      tl.to(st, { x: d.home[0], y: d.home[1], z: d.home[2], rx: r[0], ry: r[1], rz: r[2], k: 1, duration: dur - first, ease: "power2.out" }, a0 + at + first);
    }
    if (model.lift) tl.to(ms, { lift: 0, duration: 0.4, ease: "power2.inOut" }, a0 + model.lift.at);
    tl.to(ms, { built: 1, duration: model.duration, ease: "none" }, a0);
    tl.to(ms, { ghost: 0, duration: model.ghostOut[1], ease: "power1.in" }, a0 + model.ghostOut[0]);

    // finished: the room gets a little brighter, the dimensions are shown for a moment
    const built = a0 + model.duration;
    tl.to(stage.fx, { light: LIGHT_STEPS[mi], duration: 0.8, ease: "power2.inOut" }, built - 0.2);
    if (!model.noDims) {
      tl.to(ms, { dims: 1, duration: 0.4, ease: "power2.out" }, built + 0.1);
      tl.to(ms, { dims: 0, duration: 0.4 }, built + 1.5);
    }

    marks.push({ start, built, end: 0 });
    t = built - OVERLAP;
  });

  // everything stands: the whole room comes into view, fully lit, a highlight travels across it
  const done = marks[marks.length - 1].built + 0.3;
  tl.to(stage.cam, { ...ROOM_VIEW, duration: 2.2, ease: "power2.inOut" }, done - 0.4);
  tl.to(stage.fx, { sweep: 1, duration: 2.4, ease: "sine.inOut" }, done);

  // fly apart, all at once
  const out = done + HOLD;
  tl.to(stage.fx, { light: 0, duration: 0.9, ease: "power2.inOut" }, out);
  ALL_PARTS.forEach(({ def: d }, i) => tl.to(stage.parts[d.id], {
    x: d.from[0] * 1.3, y: d.from[1] + 1.6, z: d.from[2] + 0.4, rx: d.fromRot[0] * 2, ry: d.fromRot[1] * 2, rz: d.fromRot[2] * 2,
    k: 0, s: 0, duration: EXIT, ease: "power2.in",
  }, out + (i % 12) * 0.03));
  tl.to(stage.cam, { th: ROOM_VIEW.th - 0.2, r: ROOM_VIEW.r * 1.15, duration: EXIT + 0.4, ease: "power2.inOut" }, out);

  // each caption stays until the next piece starts; the last one until everything flies apart
  marks.forEach((m, i) => { m.end = marks[i + 1]?.start ?? out + 0.3; });
  return { tl, marks };
}
