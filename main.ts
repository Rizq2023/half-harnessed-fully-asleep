// Half-Harnessed, Fully Asleep: Santa's reindeer has clocked out on the
// biggest night of the year. One chest strap is buckled with its bells on,
// the rear strap hangs open in the snow, the reins sag slack to a sleigh
// that is going nowhere, and Santa stands ringing a hand bell at a nose
// that only answers with a breath bubble. No words anywhere in the frame.
// Pure Node stdlib: own supersampling rasterizer + PNG encoder (zlib).
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync, chmodSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const S = 1024, SS = 2, W = S * SS;
const buf = new Uint8ClampedArray(W * W * 4);

// deterministic rng so two runs are byte-identical
let seed = 20261220;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};

type Col = [number, number, number, number];
const C = (hex: string, a = 255): Col => [
  parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16), a,
];
const INK = C("#2b1a12");

function px(x: number, y: number, c: Col) {
  if (x < 0 || y < 0 || x >= W || y >= W) return;
  const i = (y * W + x) * 4, a = c[3] / 255;
  buf[i] = c[0] * a + buf[i] * (1 - a);
  buf[i + 1] = c[1] * a + buf[i + 1] * (1 - a);
  buf[i + 2] = c[2] * a + buf[i + 2] * (1 - a);
  buf[i + 3] = 255;
}

// filled polygon by scanline, points given in 1024-space
function poly(pts: number[][], c: Col) {
  const p = pts.map(([x, y]) => [x * SS, y * SS]);
  let mn = 1e9, mx = -1e9;
  for (const [, y] of p) { mn = Math.min(mn, y); mx = Math.max(mx, y); }
  for (let y = Math.max(0, Math.floor(mn)); y <= Math.min(W - 1, mx); y++) {
    const xs: number[] = [];
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i], [xj, yj] = p[j];
      if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) / (yj - yi)) * (xj - xi));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, xs[k + 1]); x++) px(x, y, c);
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, c: Col) {
  const pts: number[][] = [], cs = Math.cos(rot), sn = Math.sin(rot);
  for (let i = 0; i < 80; i++) {
    const t = (i / 80) * Math.PI * 2, ex = Math.cos(t) * rx, ey = Math.sin(t) * ry;
    pts.push([cx + ex * cs - ey * sn, cy + ex * sn + ey * cs]);
  }
  poly(pts, c);
}
const circ = (cx: number, cy: number, r: number, c: Col) => ellipse(cx, cy, r, r, 0, c);

// thick round-capped stroke along a polyline, by stamping
function stroke(pts: number[][], w: number, c: Col) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 2));
    for (let k = 0; k <= n; k++)
      ellipse(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, w / 2, w / 2, 0, c);
  }
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: Col, ry = r) {
  const pts: number[][] = [];
  for (let i = 0; i <= 44; i++) {
    const t = a0 + ((a1 - a0) * i) / 44;
    pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * ry]);
  }
  stroke(pts, w, c);
}
// cubic bezier, sampled
function bez(p: number[][]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i <= 44; i++) {
    const t = i / 44, u = 1 - t;
    out.push([
      u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
      u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1],
    ]);
  }
  return out;
}
// shape with a dark storybook outline: ink copy slightly larger underneath
function outlined(pts: number[][], fill: Col, grow = 7) {
  let cx = 0, cy = 0;
  for (const [x, y] of pts) { cx += x; cy += y; }
  cx /= pts.length; cy /= pts.length;
  poly(pts.map(([x, y]) => {
    const d = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / d) * grow, y + ((y - cy) / d) * grow];
  }), INK);
  poly(pts, fill);
}
function ellOut(cx: number, cy: number, rx: number, ry: number, rot: number, fill: Col, grow = 7) {
  ellipse(cx, cy, rx + grow, ry + grow, rot, INK);
  ellipse(cx, cy, rx, ry, rot, fill);
}
const rect = (x: number, y: number, w: number, h: number, c: Col) =>
  poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], c);

// ---------------- sky ----------------
for (let y = 0; y < S; y++) {
  const t = y / S;
  const c: Col = [
    Math.round(16 + 34 * t), Math.round(28 + 48 * t), Math.round(66 + 62 * t), 255,
  ];
  rect(0, y, S, 1, c);
}
// aurora ribbons, very soft
for (let i = 0; i < 3; i++) {
  const base = 90 + i * 46;
  const pts: number[][] = [];
  for (let x = -20; x <= 1044; x += 24)
    pts.push([x, base + Math.sin(x / 190 + i * 1.7) * 34]);
  stroke(pts, 20 - i * 4, C("#5eead4", 15 - i * 3));
}
// moon + halo, top left
circ(148, 138, 108, C("#fef9c3", 34));
circ(148, 138, 78, C("#fef9c3", 46));
ellOut(148, 138, 62, 62, 0, C("#fff7d6"), 5);
circ(126, 118, 13, C("#fde68a", 150));
circ(168, 156, 10, C("#fde68a", 130));
circ(158, 104, 8, C("#fde68a", 120));
// stars
for (let i = 0; i < 340; i++) {
  const x = rnd() * S, y = rnd() * 640, r = 1 + rnd() * 2.6;
  circ(x, y, r, C("#ffffff", 90 + Math.floor(rnd() * 150)));
  if (rnd() < 0.08) {
    stroke([[x - r * 4, y], [x + r * 4, y]], 2, C("#ffffff", 120));
    stroke([[x, y - r * 4], [x, y + r * 4]], 2, C("#ffffff", 120));
  }
}
// distant pine silhouettes
function pine(x: number, base: number, h: number, c: Col) {
  rect(x - 7, base - h * 0.16, 14, h * 0.16, C("#3f2a1c"));
  for (let i = 0; i < 4; i++) {
    const wdt = h * (0.42 - i * 0.085), yb = base - h * 0.1 - i * h * 0.2;
    poly([[x - wdt / 2, yb], [x + wdt / 2, yb], [x, yb - h * 0.34]], c);
    poly([[x - wdt / 2, yb], [x + wdt / 2, yb], [x, yb - h * 0.1]], C("#e0f2fe", 70));
  }
}
pine(52, 790, 330, C("#134e4a"));
pine(120, 800, 240, C("#115e59"));
pine(972, 796, 360, C("#134e4a"));
pine(902, 806, 230, C("#115e59"));
pine(846, 792, 170, C("#0f766e"));
// string lights on the two big pines
for (const [tx, ty, th] of [[52, 790, 330], [972, 796, 360]] as const) {
  const cols = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#f472b6"];
  for (let i = 0; i < 26; i++) {
    const t = i / 25, y = ty - th * 0.92 + t * th * 0.72;
    const spread = th * 0.2 * t;
    const x = tx + Math.sin(t * 9.4) * spread;
    circ(x, y, 6, C(cols[i % 5], 70));
    circ(x, y, 3.4, C(cols[i % 5]));
  }
}
// snow ground with a soft drift line
poly([[0, 768], [180, 742], [420, 762], [660, 740], [860, 760], [1024, 744],
      [1024, 1024], [0, 1024]], C("#dbeafe"));
poly([[0, 820], [300, 796], [640, 822], [1024, 800], [1024, 1024], [0, 1024]], C("#eff6ff"));
ellipse(430, 902, 430, 74, 0, C("#bfdbfe", 110)); // shadow pool under the hero

// ---------------- sleigh, waiting at back right ----------------
// runners, raised so the whole sleigh reads above the sleeper's back
stroke(bez([[596, 668], [716, 694], [868, 694], [946, 650]]), 13, INK);
stroke(bez([[596, 668], [716, 694], [868, 694], [946, 650]]), 7, C("#f59e0b"));
stroke([[664, 626], [656, 676]], 10, INK);
stroke([[848, 626], [856, 676]], 10, INK);
// body: curved red hull with gold trim, front curl unmistakable
outlined(bez([[614, 534], [624, 632], [708, 658], [800, 654]])
  .concat(bez([[800, 654], [888, 650], [934, 590], [924, 516]]))
  .concat(bez([[924, 516], [852, 562], [690, 570], [614, 534]])), C("#b91c1c"), 8);
stroke(bez([[626, 554], [732, 592], [852, 588], [916, 536]]), 10, C("#fbbf24"));
stroke(bez([[644, 616], [752, 642], [856, 634], [904, 590]]), 7, C("#7f1d1d", 160));
arc(622, 520, 30, Math.PI * 0.7, Math.PI * 2.05, 16, INK);
arc(622, 520, 30, Math.PI * 0.7, Math.PI * 2.05, 9, C("#f59e0b"));
// gift sack + presents piled in the sleigh
ellOut(788, 502, 96, 82, -0.12, C("#166534"), 8);
ellipse(758, 466, 52, 34, -0.4, C("#22c55e", 120));
outlined([[696, 446], [760, 426], [776, 488], [710, 510]], C("#7c3aed"), 6);
stroke([[728, 436], [742, 500]], 9, C("#fbbf24"));
outlined([[814, 418], [880, 436], [864, 498], [798, 480]], C("#0ea5e9"), 6);
stroke([[848, 426], [830, 490]], 9, C("#f472b6"));
outlined([[748, 378], [808, 366], [822, 428], [760, 440]], C("#dc2626"), 6);
stroke([[780, 372], [790, 434]], 9, C("#fef3c7"));
// lantern on the sleigh front, still lit for a trip not happening
circ(612, 486, 44, C("#fde68a", 60));
ellOut(612, 486, 24, 30, 0, C("#f59e0b"), 6);
circ(612, 486, 13, C("#fff7d6"));
stroke([[612, 456], [612, 432]], 7, INK);
arc(612, 426, 14, Math.PI, Math.PI * 2, 6, INK);

// ---------------- Santa, witness and bell-ringer ----------------
const sx = 884;
// boots + legs, one foot mid-tap
stroke([[sx - 26, 668], [sx - 30, 736]], 30, INK);
stroke([[sx - 26, 668], [sx - 30, 736]], 20, C("#991b1b"));
stroke([[sx + 30, 668], [sx + 52, 724]], 30, INK);
stroke([[sx + 30, 668], [sx + 52, 724]], 20, C("#991b1b"));
ellOut(sx - 36, 744, 30, 14, 0, C("#1f2937"), 5);
ellOut(sx + 66, 730, 30, 14, -0.35, C("#1f2937"), 5);
arc(sx + 74, 706, 30, -0.4, 0.9, 6, C("#ffffff", 200)); // tap motion
arc(sx + 74, 706, 46, -0.3, 0.8, 5, C("#ffffff", 130));
// coat + belt
ellOut(sx, 606, 66, 84, 0, C("#dc2626"), 8);
ellipse(sx, 648, 58, 40, 0, C("#991b1b", 130));
rect(sx - 60, 622, 120, 22, C("#1f2937"));
rect(sx - 16, 620, 32, 26, C("#fbbf24"));
rect(sx - 8, 626, 16, 14, C("#1f2937"));
stroke([[sx, 528], [sx, 618]], 14, C("#fff7ed"));
// arm on hip
stroke(bez([[sx - 52, 566], [sx - 96, 600], [sx - 88, 646], [sx - 52, 652]]), 34, INK);
stroke(bez([[sx - 52, 566], [sx - 96, 600], [sx - 88, 646], [sx - 52, 652]]), 23, C("#dc2626"));
circ(sx - 50, 652, 15, INK); circ(sx - 50, 652, 10, C("#fbbf24"));
// bell arm reaching toward the reindeer
stroke(bez([[sx - 48, 556], [sx - 104, 528], [sx - 138, 500], [sx - 152, 472]]), 34, INK);
stroke(bez([[sx - 48, 556], [sx - 104, 528], [sx - 138, 500], [sx - 152, 472]]), 23, C("#dc2626"));
circ(sx - 154, 468, 16, INK); circ(sx - 154, 468, 11, C("#fcd9b8"));
// the big hand bell, rung at a sleeping nose
const bx = sx - 196, by = 438;
arc(bx, by + 6, 66, Math.PI * 0.95, Math.PI * 1.75, 7, C("#fde68a", 220));
arc(bx, by + 6, 88, Math.PI * 0.98, Math.PI * 1.68, 6, C("#fde68a", 150));
arc(bx, by + 6, 110, Math.PI * 1.0, Math.PI * 1.6, 5, C("#fde68a", 90));
outlined(bez([[bx - 44, by + 44], [bx - 40, by - 26], [bx - 12, by - 52], [bx + 8, by - 54]])
  .concat(bez([[bx + 8, by - 54], [bx + 34, by - 44], [bx + 44, by + 6], [bx + 46, by + 44]]))
  .concat([[bx - 44, by + 44]]), C("#f59e0b"), 7);
ellipse(bx - 14, by - 8, 13, 30, 0.25, C("#fde68a", 170));
rect(bx - 50, by + 40, 102, 15, INK);
rect(bx - 46, by + 43, 94, 9, C("#d97706"));
circ(bx + 2, by + 66, 13, INK); circ(bx + 2, by + 66, 8, C("#92400e"));
stroke([[bx + 6, by - 54], [sx - 156, 462]], 11, INK);
stroke([[bx + 6, by - 54], [sx - 156, 462]], 6, C("#92400e"));
// head, beard, hat, unimpressed eyes
ellOut(sx, 486, 46, 50, 0, C("#fcd9b8"), 7);
outlined(bez([[sx - 48, 486], [sx - 44, 560], [sx - 12, 596], [sx + 4, 598]])
  .concat(bez([[sx + 4, 598], [sx + 36, 588], [sx + 50, 540], [sx + 48, 486]]))
  .concat(bez([[sx + 48, 486], [sx + 20, 514], [sx - 22, 514], [sx - 48, 486]])), C("#fff7ed"), 6);
circ(sx - 20, 478, 7, INK); circ(sx + 16, 478, 7, INK);
stroke([[sx - 34, 460], [sx - 8, 468]], 8, C("#fff7ed")); // brows angled down
stroke([[sx + 30, 460], [sx + 4, 468]], 8, C("#fff7ed"));
circ(sx - 2, 496, 11, C("#f59e0b", 0)); circ(sx - 2, 496, 10, C("#fca5a5"));
arc(sx - 2, 522, 16, Math.PI * 1.15, Math.PI * 1.85, 6, C("#9a3412")); // flat mouth
outlined([[sx - 52, 452], [sx + 52, 452], [sx + 34, 392], [sx + 88, 372], [sx + 96, 404],
          [sx + 30, 420]], C("#dc2626"), 7);
rect(sx - 56, 440, 112, 24, INK);
rect(sx - 52, 444, 104, 16, C("#fff7ed"));
circ(sx + 96, 408, 17, INK); circ(sx + 96, 408, 12, C("#fff7ed"));

// ---------------- the reindeer: hero, asleep on the job ----------------
// slack reins from sleigh to the loose strap, sagging into the snow
stroke(bez([[660, 640], [612, 716], [560, 756], [512, 742]]), 11, INK);
stroke(bez([[660, 640], [612, 716], [560, 756], [512, 742]]), 6, C("#92400e"));
stroke(bez([[648, 612], [580, 664], [520, 690], [466, 676]]), 11, INK);
stroke(bez([[648, 612], [580, 664], [520, 690], [466, 676]]), 6, C("#b45309"));
// gift sack used as a pillow, presents poking out
ellOut(196, 806, 150, 84, -0.06, C("#15803d"), 9);
ellipse(150, 772, 84, 40, -0.2, C("#22c55e", 130));
outlined([[84, 700], [150, 682], [164, 748], [96, 768]], C("#dc2626"), 6);
stroke([[118, 690], [130, 758]], 9, C("#fbbf24"));
outlined([[236, 688], [300, 706], [286, 768], [222, 750]], C("#7c3aed"), 6);
stroke([[268, 696], [254, 760]], 9, C("#f472b6"));
stroke(bez([[96, 820], [180, 846], [268, 840], [330, 806]]), 8, C("#14532d", 170));
// tail, flicked up in a dream
stroke(bez([[700, 640], [752, 606], [764, 560], [742, 528]]), 44, INK);
stroke(bez([[700, 640], [752, 606], [764, 560], [742, 528]]), 30, C("#92400e"));
circ(742, 524, 24, INK); circ(742, 524, 17, C("#fef3c7"));
// hind leg stretched out behind, hoof still hooked in the loose strap
stroke(bez([[640, 760], [716, 796], [788, 806], [840, 792]]), 58, INK);
stroke(bez([[640, 760], [716, 796], [788, 806], [840, 792]]), 42, C("#a16207"));
ellOut(856, 788, 34, 22, -0.2, C("#44403c"), 6);
// body: huge, warm brown against the blue night
ellOut(452, 700, 292, 158, -0.07, C("#b45309"), 10);
ellipse(452, 646, 252, 104, -0.07, C("#d97706", 150));
ellipse(470, 772, 238, 82, -0.05, C("#fef3c7", 235)); // cream belly
ellipse(470, 742, 210, 62, -0.05, C("#fff7ed", 200));
// fur texture: short seeded strokes inside the body ellipse
for (let i = 0; i < 1500; i++) {
  const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd());
  const x = 452 + Math.cos(a) * rr * 272, y = 700 + Math.sin(a) * rr * 140;
  const len = 7 + rnd() * 9, ang = 0.5 + rnd() * 0.7;
  stroke([[x, y], [x + Math.cos(ang) * len, y + Math.sin(ang) * len]], 3,
    rnd() < 0.5 ? C("#92400e", 90) : C("#f59e0b", 80));
}
// front legs: one folded under, one kicked up mid-dream
stroke(bez([[268, 782], [300, 838], [366, 856], [430, 848]]), 56, INK);
stroke(bez([[268, 782], [300, 838], [366, 856], [430, 848]]), 40, C("#a16207"));
ellOut(448, 846, 32, 20, 0.1, C("#44403c"), 6);
stroke(bez([[372, 768], [348, 692], [356, 622], [392, 574]]), 54, INK);
stroke(bez([[372, 768], [348, 692], [356, 622], [392, 574]]), 38, C("#b45309"));
ellOut(402, 554, 30, 38, 0.15, C("#44403c"), 6);
arc(348, 522, 34, Math.PI * 0.9, Math.PI * 1.7, 6, C("#ffffff", 190)); // twitch marks
arc(348, 522, 54, Math.PI * 0.95, Math.PI * 1.6, 5, C("#ffffff", 120));
// neck + head resting sideways on the sack
stroke(bez([[300, 660], [252, 640], [222, 646], [206, 676]]), 120, INK);
stroke(bez([[300, 660], [252, 640], [222, 646], [206, 676]]), 102, C("#b45309"));
ellOut(216, 660, 118, 96, -0.32, C("#c2701d"), 9);
ellipse(196, 622, 84, 58, -0.32, C("#d97706", 140));
// antlers: big branching silhouette, one tipped with a stray bauble
function antler(x: number, y: number, dir: number, scale: number) {
  const main = bez([[x, y], [x + dir * 30 * scale, y - 90 * scale],
                    [x + dir * 66 * scale, y - 160 * scale], [x + dir * 118 * scale, y - 206 * scale]]);
  stroke(main, 21 * scale, INK);
  stroke(main, 13 * scale, C("#e7c496"));
  const tines: number[][][] = [
    [[x + dir * 18 * scale, y - 58 * scale], [x + dir * 74 * scale, y - 96 * scale]],
    [[x + dir * 40 * scale, y - 118 * scale], [x + dir * 104 * scale, y - 140 * scale]],
    [[x + dir * 72 * scale, y - 168 * scale], [x + dir * 128 * scale, y - 172 * scale]],
    [[x + dir * 24 * scale, y - 84 * scale], [x - dir * 26 * scale, y - 128 * scale]],
  ];
  for (const t of tines) {
    stroke(t, 15 * scale, INK);
    stroke(t, 9 * scale, C("#e7c496"));
  }
}
antler(268, 588, 1, 1.0);
antler(196, 576, -1, 0.92);
circ(140, 470, 15, INK); circ(140, 470, 10, C("#dc2626")); // bauble snagged on a tine
circ(136, 466, 3.4, C("#ffffff"));
// ear flopped over the eye like a sleep mask
ellOut(252, 636, 62, 30, 0.5, C("#92400e"), 7);
ellipse(252, 636, 42, 18, 0.5, C("#fca5a5", 200));
// far ear, limp
ellOut(322, 604, 44, 20, -0.7, C("#92400e"), 6);
// muzzle, red nose glowing dim, tongue, drool, breath bubble
ellOut(128, 706, 66, 50, -0.25, C("#e7c496"), 8);
circ(76, 688, 34, C("#ef4444", 70));
ellOut(76, 688, 25, 25, 0, C("#dc2626"), 6);
circ(67, 679, 8, C("#fecaca"));
arc(140, 730, 30, Math.PI * 0.08, Math.PI * 0.62, 7, INK); // slack mouth
ellOut(150, 758, 17, 26, 0.35, C("#f472b6"), 5); // tongue tip out
stroke(bez([[112, 744], [104, 786], [108, 820], [118, 844]]), 7, C("#bae6fd", 220)); // drool
ellipse(124, 856, 44, 11, 0, C("#bae6fd", 170));
circ(38, 648, 17, C("#e0f2fe", 90));
arc(38, 648, 17, 0, Math.PI * 2, 4, C("#e0f2fe", 230)); // breath bubble
circ(16, 618, 10, C("#e0f2fe", 70));
arc(16, 618, 10, 0, Math.PI * 2, 3, C("#e0f2fe", 200));
// closed eye under the ear-mask edge, cheek blush
arc(216, 668, 26, Math.PI * 0.12, Math.PI * 0.88, 8, INK);
ellipse(238, 706, 30, 17, -0.2, C("#f87171", 110));
// dream bubble: carrots, because of course
circ(392, 420, 20, C("#ffffff", 60));
arc(392, 420, 20, 0, Math.PI * 2, 4, C("#ffffff", 170));
circ(438, 372, 30, C("#ffffff", 60));
arc(438, 372, 30, 0, Math.PI * 2, 4, C("#ffffff", 170));
ellOut(516, 292, 104, 78, -0.08, C("#fff7ed", 238), 6);
for (const [cx2, cy2, rot] of [[478, 300, 0.7], [540, 282, 1.0], [516, 326, 0.45]] as const) {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const tip: number[] = [cx2 + cs * 44, cy2 + sn * 44];
  const b1: number[] = [cx2 - sn * 15, cy2 + cs * 15];
  const b2: number[] = [cx2 + sn * 15, cy2 - cs * 15];
  outlined([b1, b2, tip], C("#f97316"), 5);
  stroke([[cx2, cy2], [cx2 - cs * 26, cy2 - sn * 26 - 12]], 8, C("#16a34a"));
  stroke([[cx2, cy2], [cx2 - cs * 30 + 10, cy2 - sn * 30 - 16]], 7, C("#22c55e"));
}
// ---------------- harness: half on, half in the snow ----------------
// buckled chest strap with bells (the half that made it)
arc(318, 700, 148, Math.PI * 0.62, Math.PI * 1.72, 34, INK, 158);
arc(318, 700, 148, Math.PI * 0.62, Math.PI * 1.72, 24, C("#7f1d1d"), 158);
arc(318, 700, 148, Math.PI * 0.7, Math.PI * 1.64, 7, C("#fbbf24"), 158);
for (const t of [0.86, 1.06, 1.26, 1.46]) {
  const x = 318 + Math.cos(Math.PI * t) * 148, y = 700 + Math.sin(Math.PI * t) * 158;
  circ(x, y + 16, 17, INK); circ(x, y + 16, 12, C("#f59e0b"));
  circ(x - 4, y + 11, 4, C("#fde68a"));
  stroke([[x - 8, y + 24], [x + 8, y + 24]], 4, C("#92400e"));
}
// rear strap: slipped off the back, hanging clear of the belly, end in snow
stroke(bez([[604, 566], [676, 620], [692, 716], [664, 806]]), 30, INK);
stroke(bez([[604, 566], [676, 620], [692, 716], [664, 806]]), 20, C("#7f1d1d"));
stroke(bez([[664, 806], [640, 852], [592, 874], [548, 866]]), 26, INK);
stroke(bez([[664, 806], [640, 852], [592, 874], [548, 866]]), 17, C("#991b1b"));
// open buckle frame + loose tongue on the snow, unmistakably undone
outlined([[486, 842], [546, 834], [552, 884], [492, 892]], C("#f59e0b"), 6);
poly([[502, 854], [534, 850], [537, 874], [505, 878]], C("#eff6ff"));
stroke([[520, 864], [472, 834]], 9, INK);
stroke([[520, 864], [472, 834]], 5, C("#d97706"));
for (const hx of [576, 600, 624]) circ(hx, 868 - (hx - 576) * 0.3, 5, C("#450a0a")); // strap holes
// one bell from the loose strap, half-buried and silent
circ(676, 838, 19, INK); circ(676, 838, 14, C("#f59e0b"));
ellipse(676, 854, 26, 9, 0, C("#eff6ff"));
// slack rein in front of everything: sleigh to nowhere, sagging to the snow
stroke(bez([[622, 560], [586, 688], [596, 800], [664, 862]]), 11, INK);
stroke(bez([[622, 560], [586, 688], [596, 800], [664, 862]]), 6, C("#92400e"));
// snow settling on the sleeper: he has been out a while
for (let i = 0; i < 46; i++) {
  const a = Math.PI * (1.08 + rnd() * 0.8);
  const x = 452 + Math.cos(a) * 286, y = 700 + Math.sin(a) * 152;
  ellipse(x, y - 4, 12 + rnd() * 22, 6 + rnd() * 6, 0, C("#ffffff", 190));
}
ellipse(240, 566, 52, 13, -0.2, C("#ffffff", 200)); // snow cap between antlers
// falling snow, layered sizes
for (let i = 0; i < 900; i++) {
  const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 3.4;
  circ(x, y, r, C("#ffffff", 60 + Math.floor(rnd() * 160)));
}
// sparkle on the ground snow
for (let i = 0; i < 260; i++) {
  const x = rnd() * S, y = 770 + rnd() * 240;
  circ(x, y, 1.6, C("#ffffff", 200));
}

// ---------------- downscale + PNG encode ----------------
const out = new Uint8ClampedArray(S * S * 4);
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  let r = 0, g = 0, b = 0;
  for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
    const i = ((y * SS + dy) * W + x * SS + dx) * 4;
    r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
  }
  const o = (y * S + x) * 4, n = SS * SS;
  out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
}
const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0;
  Buffer.from(out.buffer, y * S * 4, S * 4).copy(raw, y * (S * 4 + 1) + 1);
}
const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = -1;
  for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  const tail = Buffer.alloc(4); tail.writeUInt32BE((crc ^ -1) >>> 0);
  return Buffer.concat([len, body, tail]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
]);
const dir = process.env.MAKEFUN_OUTPUT_DIR || process.env.ENTRY_OUT || process.cwd();
mkdirSync(dir, { recursive: true });
const file = join(dir, "entry.png");
writeFileSync(file, png);
chmodSync(file, 0o644);
// read-back verification: whole PNG, gate size, gate dimensions
const back = readFileSync(file);
const sig = [137, 80, 78, 71, 13, 10, 26, 10];
if (!sig.every((b, i) => back[i] === b)) throw new Error("entry.png: bad PNG signature");
if (back.readUInt32BE(16) !== S || back.readUInt32BE(20) !== S)
  throw new Error("entry.png: unexpected dimensions");
if (statSync(file).size > 1048576) throw new Error("entry.png: over 1 MiB gate");
if (back.length !== png.length) throw new Error("entry.png: short write");
console.log(`wrote ${file} ${png.length} bytes ${S}x${S} verified`);
