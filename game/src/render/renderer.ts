// Canvas renderer: camera (pan/zoom), procedural terrain tiles,
// resource nodes, units, fog-of-war overlay. All art is generated
// at runtime — zero external assets (BUILD_PLAN §4).
// Drawing: outlined sprites, shorelines, depth-sorted scene, soft fog
// edges, warm lights, and a high-DPI backing store.

import { TILE, type World } from '../sim/world';
import type { Unit } from '../sim/unit';
import type { Building } from '../sim/building';
import { buildingCenter, buildingSize } from '../sim/building';
import { FOG_HIDDEN, FOG_EXPLORED, FOG_VISIBLE, type Job, type Terrain } from '../core/types';
import type { Particle, Zone } from '../sim/magic';

export class Camera {
  x = 0; y = 0;          // world px at screen center
  zoom = 1;              // screen px per world px
  viewW: number;
  viewH: number;
  constructor(viewW: number, viewH: number) { this.viewW = viewW; this.viewH = viewH; }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: this.x + (sx - this.viewW / 2) / this.zoom, y: this.y + (sy - this.viewH / 2) / this.zoom };
  }
  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return { x: (wx - this.x) * this.zoom + this.viewW / 2, y: (wy - this.y) * this.zoom + this.viewH / 2 };
  }
  pan(dxPx: number, dyPx: number): void { this.x -= dxPx / this.zoom; this.y -= dyPx / this.zoom; }
  zoomAt(factor: number, screenX: number, screenY: number, world: World): void {
    const before = this.screenToWorld(screenX, screenY);
    this.zoom = Math.min(4, Math.max(0.25, this.zoom * factor));
    const after = this.screenToWorld(screenX, screenY);
    this.x += before.x - after.x; this.y += before.y - after.y;
    this.clamp(world);
  }
  clamp(world: World): void {
    const hw = world.width * TILE / 2, hh = world.height * TILE / 2;
    const vw = this.viewW / this.zoom / 2, vh = this.viewH / this.zoom / 2;
    this.x = Math.min(hw - vw + TILE, Math.max(-hw + vw - TILE, this.x));
    this.y = Math.min(hh - vh + TILE, Math.max(-hh + vh - TILE, this.y));
  }
}

// ---------- drawing helpers ----------

const INK = '#1a120a';
const MAX_PIXEL_RATIO = 2;

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/** Fill the current path, then outline it in dark ink. */
function inked(g: CanvasRenderingContext2D, fill: string | CanvasGradient, lineWidth: number): void {
  g.fillStyle = fill; g.fill();
  g.strokeStyle = INK; g.lineWidth = lineWidth; g.lineJoin = 'round'; g.stroke();
}
function ellipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
}
function poly(g: CanvasRenderingContext2D, pts: readonly number[]): void {
  g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
}
function groundShadow(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.3): void {
  g.fillStyle = `rgba(0,0,0,${a})`; ellipse(g, x, y, rx, ry); g.fill();
}
/** Soft radial light; additive so it brightens what is under it. */
function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number): void {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
}
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
function healthBar(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number): void {
  g.fillStyle = 'rgba(10,8,6,0.75)'; g.fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle = frac > 0.5 ? '#7ed957' : frac > 0.25 ? '#f0c040' : '#e5483a';
  g.fillRect(x, y, w * Math.max(0, frac), h);
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x, y, w * Math.max(0, frac), h * 0.4);
}

// ---------- procedural tile sprites ----------

const TERRAIN_COLORS: Record<Terrain, [string, string, string]> = {
  water:  ['#2a6a9e', '#21578a', '#1a4672'],
  sand:   ['#e3cf95', '#d6bf82', '#c4aa6c'],
  grass:  ['#6fae4a', '#62a042', '#558f3a'],
  dirt:   ['#a8865a', '#9a784f', '#8a6a44'],
  forest: ['#4e8a3c', '#437c34', '#386c2c'],
  rock:   ['#8d8b8a', '#807e7d', '#71706f'],
  snow:   ['#f2f6fa', '#e6edf4', '#d8e2ec'],
  swamp:  ['#5f7448', '#55683f', '#4a5c37'],
};

/**
 * Pre-render the texture detail for one terrain type and variant on a
 * transparent tile; the blended colour map underneath gives the base colour.
 */
function makeTileSprite(terrain: Terrain, variant: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TILE; c.height = TILE;
  const g = c.getContext('2d')!;
  const rng = (i: number) => hash2(i, variant * 31 + 7, terrain.length * 131);
  // soft mottling
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    ellipse(g, rng(i + 300) * TILE, rng(i + 350) * TILE, 6 + rng(i) * 9, 4 + rng(i + 1) * 6); g.fill();
  }
  if (terrain === 'grass' || terrain === 'forest') {
    for (let i = 0; i < 14; i++) {
      const px = rng(i + 400) * TILE, py = rng(i + 450) * TILE;
      g.strokeStyle = i % 3 ? 'rgba(40,90,30,0.55)' : 'rgba(170,220,120,0.5)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + (rng(i) - 0.5) * 3, py - 3 - rng(i + 1) * 3); g.stroke();
    }
    if (terrain === 'grass' && variant % 3 === 0) {
      const fx = 4 + rng(500) * (TILE - 8), fy = 4 + rng(550) * (TILE - 8);
      g.fillStyle = variant % 2 ? '#f4e27a' : '#f2a6c8';
      for (let k = 0; k < 4; k++) { ellipse(g, fx + Math.cos(k * 1.57) * 1.6, fy + Math.sin(k * 1.57) * 1.6, 1.3, 1.3); g.fill(); }
      g.fillStyle = '#fff6d0'; ellipse(g, fx, fy, 0.9, 0.9); g.fill();
    }
    if (terrain === 'forest') {
      g.fillStyle = 'rgba(20,50,18,0.35)';
      for (let i = 0; i < 3; i++) { ellipse(g, 4 + i * 11 + rng(i) * 4, 6 + rng(i + 9) * 18, 5, 4); g.fill(); }
    }
  }
  if (terrain === 'water') {
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const y = 6 + i * 9 + rng(i) * 4;
      g.beginPath(); g.moveTo(3, y); g.quadraticCurveTo(TILE / 2, y - 3, TILE - 3, y); g.stroke();
    }
  }
  if (terrain === 'sand' || terrain === 'dirt') {
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(60,40,20,0.2)';
      g.fillRect(rng(i + 600) * TILE, rng(i + 650) * TILE, 1.5, 1.5);
    }
    if (terrain === 'dirt' && variant % 2) {
      g.fillStyle = '#8a7a6a'; ellipse(g, rng(700) * TILE, rng(710) * TILE, 2.2, 1.6); g.fill();
    }
  }
  if (terrain === 'rock') {
    for (let i = 0; i < 3; i++) {
      const px = rng(i + 200) * TILE, py = rng(i + 250) * TILE, r = 2.5 + rng(i) * 3;
      g.fillStyle = 'rgba(0,0,0,0.22)'; ellipse(g, px + 1, py + 1, r, r * 0.8); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.18)'; ellipse(g, px - 0.6, py - 0.6, r * 0.7, r * 0.5); g.fill();
    }
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 1;
    const px = rng(700) * TILE, py = rng(750) * TILE;
    g.beginPath(); g.moveTo(px, py); g.lineTo(px + 6, py + 5); g.lineTo(px + 4, py + 11); g.stroke();
  }
  if (terrain === 'snow') {
    g.fillStyle = 'rgba(140,170,210,0.25)';
    for (let i = 0; i < 3; i++) { ellipse(g, rng(i + 800) * TILE, rng(i + 820) * TILE, 6, 2); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 8; i++) g.fillRect(rng(i + 840) * TILE, rng(i + 860) * TILE, 1.2, 1.2);
  }
  if (terrain === 'swamp') {
    g.fillStyle = 'rgba(40,70,60,0.55)';
    ellipse(g, 8 + rng(900) * 16, 8 + rng(910) * 16, 6, 3.5); g.fill();
    g.strokeStyle = 'rgba(160,200,120,0.6)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const rx = rng(i + 920) * TILE, ry = rng(i + 940) * TILE;
      g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx - 1, ry - 5); g.stroke();
    }
  }
  return c;
}

const tileCache = new Map<string, HTMLCanvasElement>();
function tileSprite(t: Terrain, variant: number): HTMLCanvasElement {
  const key = `${t}:${variant}`;
  let s = tileCache.get(key);
  if (!s) { s = makeTileSprite(t, variant); tileCache.set(key, s); }
  return s;
}

/** Colour-map pixels per tile edge; more pixels give crisper terrain borders. */
const COLOR_MAP_RES = 4;
/** How far, in tiles, a terrain border may wander either way. */
const BORDER_JITTER = 0.45;

/**
 * For every colour-map pixel, picks the tile whose colour it shows: the tile
 * under it, nudged by a small random offset so terrain borders come out
 * ragged and natural instead of square. Depends only on world size and seed,
 * so it is computed once per world.
 */
function makePickMap(world: World): Int32Array {
  const W = world.width * COLOR_MAP_RES, H = world.height * COLOR_MAP_RES;
  const pick = new Int32Array(W * H);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const jx = (hash2(px, py, world.seed + 3) - 0.5) * 2 * BORDER_JITTER;
      const jy = (hash2(py, px, world.seed + 5) - 0.5) * 2 * BORDER_JITTER;
      const tx = Math.min(world.width - 1, Math.max(0, Math.floor((px + 0.5) / COLOR_MAP_RES + jx)));
      const ty = Math.min(world.height - 1, Math.max(0, Math.floor((py + 0.5) / COLOR_MAP_RES + jy)));
      pick[py * W + px] = world.idx(tx, ty);
    }
  }
  return pick;
}

/**
 * Paints the colour map (COLOR_MAP_RES pixels per tile) from the current
 * terrain. Drawn scaled up with smoothing, the ragged borders soften into
 * blended transitions.
 */
function buildColorMap(world: World, out: HTMLCanvasElement, pick: Int32Array): void {
  const W = world.width * COLOR_MAP_RES, H = world.height * COLOR_MAP_RES;
  if (out.width !== W || out.height !== H) { out.width = W; out.height = H; }
  const tileColor = new Uint32Array(world.width * world.height);
  for (let ty = 0; ty < world.height; ty++) {
    for (let tx = 0; tx < world.width; tx++) {
      const i = world.idx(tx, ty);
      const cols = TERRAIN_COLORS[world.terrain[i]];
      const n = parseInt(cols[Math.floor(hash2(tx, ty, world.seed + 1) * 3)].slice(1), 16);
      // ImageData is RGBA bytes; as a little-endian Uint32 that reads ABGR
      tileColor[i] = (255 << 24 | (n & 255) << 16 | ((n >> 8) & 255) << 8 | (n >> 16) & 255) >>> 0;
    }
  }
  const g = out.getContext('2d')!;
  const img = g.createImageData(W, H);
  const px32 = new Uint32Array(img.data.buffer);
  for (let k = 0; k < pick.length; k++) px32[k] = tileColor[pick[k]];
  g.putImageData(img, 0, 0);
}

/** Opacity of per-tile texture detail over the blended colour map. */
const TEXTURE_ALPHA = 0.65;
/** Seconds between checks for terrain changes (spells turn tiles to sand or rock). */
const COLOR_MAP_REFRESH_S = 1;

// ---------- resource nodes ----------

function drawNodeIcon(g: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, time: number, seed: number): void {
  g.save(); g.translate(x, y);
  if (kind === 'tree') {
    const sway = Math.sin(time * 1.2 + seed) * 0.9 * s;
    const pine = seed % 3 === 0;
    groundShadow(g, 2 * s, 9 * s, 10 * s, 3.5 * s);
    g.beginPath(); g.rect(-1.8 * s, -2 * s, 3.6 * s, 11 * s); inked(g, '#6b4527', 1);
    if (pine) {
      for (let i = 0; i < 3; i++) {
        const yy = -2 * s - i * 6 * s, ww = (10 - i * 2.6) * s;
        poly(g, [-ww + sway * (i / 2), yy + 2 * s, sway * (i / 2 + 0.5), yy - 9 * s, ww + sway * (i / 2), yy + 2 * s]);
        inked(g, i === 2 ? '#3f8a4a' : i === 1 ? '#357a40' : '#2c6a36', 1.2);
      }
      g.fillStyle = 'rgba(255,255,255,0.18)';
      poly(g, [-3 * s + sway, -10 * s, sway, -19 * s, 1 * s + sway, -10 * s]); g.fill();
    } else {
      const blobs: [number, number, number, string][] = [[-4.5, -7, 6.5, '#3f8a3a'], [4.5, -7, 6.5, '#3a7f35'], [0, -12, 7.5, '#4f9c44']];
      for (const [bx, by, br, col] of blobs) { ellipse(g, bx * s + sway, by * s, br * s, br * s * 0.92); inked(g, col, 1.2); }
      g.fillStyle = 'rgba(255,255,255,0.22)'; ellipse(g, -2 * s + sway, -15 * s, 3.2 * s, 2.2 * s); g.fill();
      g.fillStyle = 'rgba(0,30,0,0.18)'; ellipse(g, 2 * s + sway, -4 * s, 6 * s, 2.4 * s); g.fill();
    }
  } else if (kind === 'rock') {
    groundShadow(g, 1 * s, 6 * s, 10 * s, 3 * s);
    poly(g, [-9 * s, 5 * s, -6 * s, -5 * s, 1 * s, -9 * s, 8 * s, -3 * s, 9 * s, 5 * s]); inked(g, '#8e8c8a', 1.3);
    g.fillStyle = '#b4b2ae'; poly(g, [-6 * s, -5 * s, 1 * s, -9 * s, 3 * s, -2 * s, -4 * s, 0]); g.fill();
    g.fillStyle = '#6a6866'; poly(g, [1 * s, -9 * s, 8 * s, -3 * s, 9 * s, 5 * s, 3 * s, -2 * s]); g.fill();
    g.strokeStyle = INK; g.lineWidth = 1.3;
    poly(g, [-9 * s, 5 * s, -6 * s, -5 * s, 1 * s, -9 * s, 8 * s, -3 * s, 9 * s, 5 * s]); g.stroke();
  } else if (kind === 'gold' || kind === 'silver') {
    const [hi, mid, lo] = kind === 'gold' ? ['#fff0a0', '#f0c040', '#b8862a'] : ['#ffffff', '#ccd2dc', '#8a92a0'];
    groundShadow(g, 0, 6 * s, 9 * s, 2.6 * s);
    poly(g, [-8 * s, 5 * s, -5 * s, -2 * s, 2 * s, -3 * s, 8 * s, 5 * s]); inked(g, '#7c7670', 1.2);
    for (const [cx, cy, r] of [[-3, -3, 4], [2.5, -4, 3.4], [0, 0, 3]] as const) {
      poly(g, [cx * s, (cy - r) * s, (cx + r * 0.7) * s, cy * s, cx * s, (cy + r * 0.7) * s, (cx - r * 0.7) * s, cy * s]);
      inked(g, mid, 1);
      g.fillStyle = hi; poly(g, [cx * s, (cy - r) * s, (cx + r * 0.35) * s, (cy - r * 0.2) * s, cx * s, cy * s]); g.fill();
      g.fillStyle = lo; poly(g, [(cx + r * 0.7) * s, cy * s, cx * s, (cy + r * 0.7) * s, cx * s, cy * s]); g.fill();
    }
    const tw = (Math.sin(time * 3 + seed) + 1) / 2;
    g.fillStyle = `rgba(255,255,255,${0.4 + tw * 0.6})`;
    g.fillRect(-3.5 * s, -8 * s - tw * 2 * s, 1 * s, 3 * s); g.fillRect(-4.5 * s, -7 * s - tw * 2 * s, 3 * s, 1 * s);
  } else if (kind === 'bone') {
    groundShadow(g, 0, 5 * s, 8 * s, 2 * s);
    g.save(); g.rotate(-0.5);
    g.beginPath(); g.rect(-6 * s, -1.2 * s, 12 * s, 2.4 * s); inked(g, '#efe6cc', 1);
    for (const ex of [-6, 6]) for (const ey of [-1.6, 1.6]) { ellipse(g, ex * s, ey * s, 2 * s, 2 * s); inked(g, '#efe6cc', 1); }
    g.restore();
    g.save(); g.rotate(0.9); g.translate(2 * s, 2 * s);
    g.beginPath(); g.rect(-4 * s, -1 * s, 8 * s, 2 * s); inked(g, '#e0d6b8', 0.9);
    g.restore();
  } else if (kind === 'egg') {
    groundShadow(g, 0, 6 * s, 7 * s, 2.2 * s);
    poly(g, [-7 * s, 5 * s, -6 * s, 1 * s, 6 * s, 1 * s, 7 * s, 5 * s]); inked(g, '#8a6a3a', 1);
    for (const [ex, ey] of [[-2.5, -1], [2.5, -0.5], [0, -3]] as const) {
      ellipse(g, ex * s, ey * s, 3 * s, 4 * s); inked(g, '#f2ead2', 1);
      g.fillStyle = 'rgba(120,150,90,0.6)'; ellipse(g, (ex + 0.8) * s, (ey + 0.6) * s, 0.8 * s, 0.8 * s); g.fill();
    }
  } else {
    // food: berry bush
    groundShadow(g, 0, 6 * s, 9 * s, 2.6 * s);
    for (const [bx, by, br] of [[-4, -1, 5], [4, -1, 5], [0, -5, 5.5]] as const) { ellipse(g, bx * s, by * s, br * s, br * s * 0.9); inked(g, '#3f7f3a', 1.1); }
    const berry = kind === 'food' ? '#d8344a' : '#c04060';
    for (const [bx, by] of [[-4, -2], [3, -3], [0, -6], [5, 0], [-1, 0]] as const) {
      ellipse(g, bx * s, by * s, 1.5 * s, 1.5 * s); inked(g, berry, 0.6);
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect((bx - 0.6) * s, (by - 0.7) * s, 0.6 * s, 0.6 * s);
    }
  }
  g.restore();
}

// ---------- units ----------

function unitRadius(u: Unit): number {
  if (u.kind.includes('rex') || u.kind.includes('dino') || u.kind.includes('raptor')) return 1.5;
  if (u.kind.includes('shaman') || u.kind.includes('hero')) return 1.2;
  return 1;
}

const FACTION_COLORS: Record<string, { skin: string; cloth: string; hair: string }> = {
  cromagnon: { skin: '#e2b48a', cloth: '#9a6a3e', hair: '#4a2c18' },
  neanderthal: { skin: '#a48a6c', cloth: '#6c5238', hair: '#2e2016' },
  saurian: { skin: '#7aa04a', cloth: '#4a6a2e', hair: '#d8c040' },
  wildlife: { skin: '#7a8aa4', cloth: '#4a5a6a', hair: '#2a2a2a' },
};

/** Job indicator colors (sash and tool accents). */
const JOB_COLORS: Partial<Record<Job, string>> = {
  gatherer: '#e8b83a', builder: '#d07a3a', warrior: '#d04040',
  guard: '#b05454', sentry: '#9a5050', thinker: '#4f8ad8',
  worshipper: '#9a5ad0', parent: '#e06a90', hero: '#f0d060',
  shaman: '#4fc8a8', zombie: '#6a8a5a',
};

/** Hand-held tool per job, drawn at the right hand. */
function drawTool(g: CanvasRenderingContext2D, job: Job, s: number, swing: number): void {
  g.save(); g.translate(5.5 * s, -2 * s); g.rotate(swing);
  g.lineCap = 'round';
  const stick = (len: number, col: string) => {
    g.strokeStyle = INK; g.lineWidth = 2.6 * s; g.beginPath(); g.moveTo(0, 3 * s); g.lineTo(0, -len * s); g.stroke();
    g.strokeStyle = col; g.lineWidth = 1.4 * s; g.stroke();
  };
  if (job === 'warrior' || job === 'guard' || job === 'sentry') {
    stick(13, '#8a5a30');
    poly(g, [-2 * s, -12 * s, 0, -17 * s, 2 * s, -12 * s]); inked(g, '#d8d4c8', 0.8);
  } else if (job === 'builder') {
    stick(8, '#8a5a30');
    g.beginPath(); g.rect(-3.2 * s, -10 * s, 6.4 * s, 3.2 * s); inked(g, '#8e8c88', 0.8);
  } else if (job === 'gatherer') {
    g.beginPath(); g.moveTo(-3 * s, 0); g.lineTo(3 * s, 0); g.lineTo(2.2 * s, 4.5 * s); g.lineTo(-2.2 * s, 4.5 * s); g.closePath();
    inked(g, '#c89a4a', 0.8);
    g.strokeStyle = 'rgba(90,60,20,0.7)'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(-2.6 * s, 1.5 * s); g.lineTo(2.6 * s, 1.5 * s); g.moveTo(-2.4 * s, 3 * s); g.lineTo(2.4 * s, 3 * s); g.stroke();
  } else if (job === 'thinker') {
    g.beginPath(); g.rect(-2.5 * s, -2 * s, 5 * s, 6 * s); inked(g, '#f0e4c0', 0.8);
    g.strokeStyle = 'rgba(80,60,40,0.7)'; g.lineWidth = 0.5;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-1.6 * s, (-0.5 + i * 1.6) * s); g.lineTo(1.6 * s, (-0.5 + i * 1.6) * s); g.stroke(); }
  } else if (job === 'shaman' || job === 'worshipper' || job === 'hero') {
    stick(14, job === 'hero' ? '#c8a040' : '#6a4a8a');
    ellipse(g, 0, -15 * s, 2.4 * s, 2.4 * s); inked(g, job === 'shaman' ? '#7ff0d0' : job === 'hero' ? '#ffe070' : '#d0a0ff', 0.8);
  }
  g.restore();
}

function drawDino(g: CanvasRenderingContext2D, u: Unit, s: number, step: number, facing: number): void {
  const col = u.kind === 'trex' ? '#6a8a3a' : u.kind === 'pterodactyl' ? '#a8784a' : '#8a7a3a';
  g.save(); g.scale(facing, 1);
  if (u.kind === 'pterodactyl') {
    const flap = Math.sin(step * 1.5) * 0.6;
    groundShadow(g, 0, 12 * s, 9 * s, 2.5 * s, 0.22);
    for (const side of [-1, 1]) {
      poly(g, [0, -6 * s, side * 13 * s, (-10 - flap * 6 * side * side) * s, side * 9 * s, -2 * s]);
      inked(g, shade(col, 0.85), 1);
    }
    ellipse(g, 0, -5 * s, 3 * s, 5 * s); inked(g, col, 1);
    poly(g, [0, -10 * s, 7 * s, -11 * s, 0, -8 * s]); inked(g, '#e8c870', 0.8);
    poly(g, [-1 * s, -11 * s, -5 * s, -14 * s, -1 * s, -9 * s]); inked(g, '#c05040', 0.8);
  } else {
    const big = u.kind === 'trex';
    const k = big ? 1.15 : 0.9;
    groundShadow(g, 0, 10 * s, 12 * s * k, 3 * s);
    // tail
    poly(g, [-4 * s * k, -4 * s * k, -15 * s * k, -2 * s * k + Math.sin(step) * s, -4 * s * k, 1 * s * k]); inked(g, col, 1.1);
    // legs
    for (const [lx, ph] of [[-2, 0], [2, Math.PI]] as const) {
      const lift = Math.max(0, Math.sin(step + ph)) * 2 * s;
      g.beginPath(); g.rect((lx - 1.4) * s * k, 0, 2.8 * s * k, 9 * s - lift); inked(g, shade(col, 0.8), 1);
      poly(g, [(lx - 1.6) * s * k, 9 * s - lift, (lx + 3) * s * k, 9 * s - lift, (lx + 1.4) * s * k, 7 * s - lift]); inked(g, shade(col, 0.7), 0.8);
    }
    ellipse(g, 0, -3 * s * k, 7 * s * k, 5 * s * k); inked(g, col, 1.2);
    g.fillStyle = shade(col, 1.25); ellipse(g, 1 * s * k, -1 * s * k, 4.5 * s * k, 2.6 * s * k); g.fill();
    // stripes
    g.strokeStyle = shade(col, 0.6); g.lineWidth = 1;
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(i * 2.6 * s * k, -7.5 * s * k); g.lineTo(i * 2.6 * s * k + 1, -4 * s * k); g.stroke(); }
    // neck + head
    poly(g, [3 * s * k, -6 * s * k, 7 * s * k, -11 * s * k, 9 * s * k, -8 * s * k, 6 * s * k, -2 * s * k]); inked(g, col, 1);
    g.beginPath(); g.roundRect(5 * s * k, -14 * s * k, (big ? 9 : 7.5) * s * k, 5.5 * s * k, 2 * s); inked(g, col, 1.1);
    g.fillStyle = '#fff'; for (let i = 0; i < 3; i++) g.fillRect((7.5 + i * 2) * s * k, -9.2 * s * k, 0.9 * s, 1.1 * s);
    ellipse(g, 8.5 * s * k, -12.4 * s * k, 0.9 * s, 0.9 * s); g.fillStyle = '#ffd040'; g.fill();
    if (big) { g.beginPath(); g.rect(5 * s * k, -3 * s * k, 2.5 * s * k, 1.6 * s * k); inked(g, col, 0.7); }
  }
  g.restore();
}

function drawUnit(g: CanvasRenderingContext2D, u: Unit, cam: Camera, selected: boolean, time: number): void {
  const p = cam.worldToScreen(u.pos.x, u.pos.y);
  const s = cam.zoom * unitRadius(u);
  const moving = u.target !== null;
  const step = moving ? time * 11 + u.id : 0;
  const bob = moving ? Math.abs(Math.sin(step)) * -1.2 * s : Math.sin(time * 2 + u.id) * 0.4 * s;
  const facing = moving && u.target && u.target.x < u.pos.x ? -1 : 1;
  const pal = FACTION_COLORS[u.faction] ?? FACTION_COLORS.cromagnon;
  const job = u.state.job;
  const isDino = u.kind === 'raptor' || u.kind === 'trex' || u.kind === 'pterodactyl';

  g.save(); g.translate(p.x, p.y);
  if (selected) {
    const pulse = 1 + Math.sin(time * 4) * 0.06;
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3.5;
    ellipse(g, 0, 9 * s, 11 * s * pulse, 4.4 * s * pulse); g.stroke();
    g.strokeStyle = '#7fe0ff'; g.lineWidth = 2;
    ellipse(g, 0, 9 * s, 11 * s * pulse, 4.4 * s * pulse); g.stroke();
  }
  g.translate(0, bob);
  if (isDino) {
    drawDino(g, u, s, step, facing);
  } else {
    const zombie = job === 'zombie' || u.kind === 'zombie';
    const skin = zombie ? '#8aa47a' : pal.skin;
    const saurian = u.faction === 'saurian';
    const heavy = u.faction === 'neanderthal';
    const sash = JOB_COLORS[job] ?? pal.cloth;
    groundShadow(g, 0, 9.5 * s - bob, 7.5 * s, 2.6 * s);
    g.save(); g.scale(facing, 1);
    if (saurian) { poly(g, [-3 * s, 2 * s, -10 * s, 7 * s + Math.sin(step) * s, -3 * s, 5 * s]); inked(g, skin, 0.9); }
    // legs
    for (const [lx, ph] of [[-2, 0], [2, Math.PI]] as const) {
      const sw = moving ? Math.sin(step + ph) * 2.2 * s : 0;
      g.beginPath(); g.moveTo(lx * s, 3 * s); g.lineTo(lx * s + sw, 9 * s);
      g.strokeStyle = INK; g.lineWidth = 3.2 * s; g.lineCap = 'round'; g.stroke();
      g.strokeStyle = shade(skin, 0.85); g.lineWidth = 2 * s; g.stroke();
    }
    // torso: fur tunic
    const tw = heavy ? 6.2 : 5.2;
    g.beginPath(); g.moveTo(-tw * s, -5 * s); g.lineTo(tw * s, -5 * s); g.lineTo((tw + 0.8) * s, 5 * s);
    g.lineTo(2 * s, 6 * s); g.lineTo(0, 4.6 * s); g.lineTo(-2 * s, 6 * s); g.lineTo(-(tw + 0.8) * s, 5 * s); g.closePath();
    inked(g, zombie ? '#5a6a4a' : pal.cloth, 1.1);
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(-tw * s, -5 * s, tw * s, 3 * s);
    // job sash
    g.strokeStyle = sash; g.lineWidth = 1.8 * s; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(-tw * s + 1, -4.5 * s); g.lineTo(tw * s - 1, 3 * s); g.stroke();
    // arms
    const armSwing = moving ? Math.sin(step + Math.PI) * 0.5 : 0;
    const raise = job === 'worshipper' ? -2.2 : 0;
    for (const side of [-1, 1]) {
      g.save(); g.translate(side * tw * s, -3.5 * s); g.rotate(side * armSwing + raise * side * 0.5);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(side * 0.8 * s, 6 * s);
      g.strokeStyle = INK; g.lineWidth = 3 * s; g.lineCap = 'round'; g.stroke();
      g.strokeStyle = skin; g.lineWidth = 1.8 * s; g.stroke();
      g.restore();
    }
    // head
    const hy = heavy ? -9.5 : -10;
    ellipse(g, 0.6 * s, hy * s, 4.6 * s, 4.4 * s); inked(g, skin, 1.1);
    if (saurian) {
      poly(g, [-3 * s, (hy - 3.5) * s, 0, (hy - 7) * s, 1 * s, (hy - 3.8) * s, 3 * s, (hy - 6.5) * s, 3.6 * s, (hy - 3.2) * s]); inked(g, pal.hair, 0.8);
      g.fillStyle = 'rgba(40,70,20,0.45)'; for (const [dx, dy] of [[-2, 1], [1, 2], [-1, -2]] as const) g.fillRect((0.6 + dx) * s, (hy + dy) * s, 1 * s, 1 * s);
    } else if (job === 'hero') {
      poly(g, [-3.6 * s, (hy - 2.6) * s, -2.6 * s, (hy - 6.6) * s, -0.6 * s, (hy - 4) * s, 0.8 * s, (hy - 7) * s, 2.4 * s, (hy - 4) * s, 4.2 * s, (hy - 6.6) * s, 4.6 * s, (hy - 2.6) * s]);
      inked(g, '#f0c840', 0.9);
    } else if (u.kind.includes('shaman') || job === 'shaman') {
      poly(g, [-4.5 * s, (hy - 1.5) * s, -1 * s, (hy - 8) * s, 1 * s, (hy - 5.5) * s, 3 * s, (hy - 9) * s, 5.5 * s, (hy - 1.5) * s]); inked(g, '#e8d070', 0.9);
      g.fillStyle = '#d04848'; ellipse(g, 0.6 * s, (hy - 3) * s, 1 * s, 1 * s); g.fill();
    } else {
      g.beginPath(); g.ellipse(0.2 * s, (hy - 1.4) * s, 4.8 * s, 3.6 * s, 0, Math.PI * 1.02, Math.PI * 1.98); g.closePath();
      inked(g, zombie ? '#3a4a30' : pal.hair, 0.9);
      if (u.kind.includes('female')) { g.beginPath(); g.rect(-4.6 * s, (hy - 1.4) * s, 2 * s, 6 * s); inked(g, pal.hair, 0.8); }
    }
    if (heavy) { g.fillStyle = shade(skin, 0.7); g.fillRect(-0.4 * s, (hy - 1.4) * s, 4.6 * s, 1.2 * s); }
    // eye + nose (faces walking direction)
    g.fillStyle = zombie ? '#d0f080' : INK; g.fillRect(2.2 * s, (hy - 0.6) * s, 1.2 * s, 1.3 * s);
    g.fillStyle = shade(skin, 0.75); g.fillRect(4.6 * s, (hy + 0.3) * s, 0.9 * s, 1.2 * s);
    drawTool(g, job, s, moving ? Math.sin(step) * 0.25 : u.state.workTimer > 0 ? Math.sin(time * 9) * 0.6 : 0);
    g.restore();
    // carried load
    if (u.state.carryAmount > 0) {
      const ck = u.state.carryKind;
      const col = ck === 'wood' ? '#9a6a3a' : ck === 'stone' ? '#9a9894' : ck === 'gold' ? '#f0c040' : ck === 'silver' ? '#d0d6e0' : ck === 'bone' ? '#f0e8d0' : '#d8a040';
      g.beginPath(); g.roundRect(-3.2 * s, -19.5 * s, 6.4 * s, 4.2 * s, 1.4 * s); inked(g, col, 0.9);
    }
  }
  // attack flash
  if (u.attackCd > 0.15 && u.state.attackTargetId != null) {
    g.strokeStyle = 'rgba(255,230,140,0.85)'; g.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + i * 2.1;
      g.beginPath(); g.moveTo(Math.cos(a) * 8 * s, -4 * s + Math.sin(a) * 8 * s); g.lineTo(Math.cos(a) * 12 * s, -4 * s + Math.sin(a) * 12 * s); g.stroke();
    }
  }
  if (u.hp < u.maxHp) healthBar(g, -8 * s, -24 * s, 16 * s, Math.max(2, 2.2 * s), u.hp / u.maxHp);
  g.restore();
  if (!selected && u.target && moving) {
    const tp = cam.worldToScreen(u.target.x, u.target.y);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    ellipse(g, tp.x, tp.y, 4 * cam.zoom, 2 * cam.zoom); g.stroke();
  }
}

// ---------- buildings ----------

/** Footprint ground: packed earth with a worn edge. */
function footprint(g: CanvasRenderingContext2D, wPx: number, hPx: number, col: string): void {
  g.beginPath(); g.roundRect(-wPx / 2 + 1, -hPx / 2 + 1, wPx - 2, hPx - 2, Math.min(wPx, hPx) * 0.18);
  g.fillStyle = col; g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1; g.stroke();
}

/** Building drawn in a three-quarter view inside its footprint, centred on (0, 0). */
function drawBuildingArt(g: CanvasRenderingContext2D, b: Building, wPx: number, hPx: number, s: number, time: number): void {
  const kind = b.kind;
  const pal = FACTION_COLORS[b.faction] ?? FACTION_COLORS.cromagnon;
  const earth = 'rgba(120,90,55,0.55)';
  if (kind.includes('hut')) {
    footprint(g, wPx, hPx, earth);
    const r = wPx * 0.36, base = hPx * 0.28;
    groundShadow(g, 3 * s, base, r * 1.05, r * 0.35);
    g.beginPath(); g.rect(-r, base - hPx * 0.3, r * 2, hPx * 0.3); inked(g, kind.includes('neanderthal') ? '#8a6e4e' : '#b08a5a', 1.2);
    g.strokeStyle = 'rgba(60,40,20,0.35)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(-r, base - hPx * 0.3 + i * hPx * 0.075); g.lineTo(r, base - hPx * 0.3 + i * hPx * 0.075); g.stroke(); }
    poly(g, [-r * 1.18, base - hPx * 0.26, 0, -hPx * 0.48, r * 1.18, base - hPx * 0.26]);
    const thatch = g.createLinearGradient(-r, 0, r, 0); thatch.addColorStop(0, '#e2c070'); thatch.addColorStop(1, '#a8823a');
    inked(g, thatch, 1.4);
    g.strokeStyle = 'rgba(110,70,20,0.45)'; g.lineWidth = 1;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * r * 0.3, base - hPx * 0.26); g.lineTo(i * r * 0.06, -hPx * 0.42); g.stroke(); }
    g.beginPath(); g.ellipse(0, base, wPx * 0.08, hPx * 0.16, 0, Math.PI, 0); g.closePath(); inked(g, '#3a2414', 1);
  } else if (kind.includes('temple') || kind.includes('altar')) {
    footprint(g, wPx, hPx, 'rgba(150,140,130,0.55)');
    const tiers = kind.includes('temple') ? 3 : 2;
    const stone = kind.includes('death') ? '#7a6a7a' : kind.includes('sky') ? '#8a9ab0' : '#9a8a6a';
    for (let i = 0; i < tiers; i++) {
      const tw = wPx * (0.8 - i * 0.2), th = hPx * 0.16, ty = hPx * 0.3 - i * th;
      g.beginPath(); g.rect(-tw / 2, ty - th, tw, th); inked(g, shade(stone, 1 - i * 0.08), 1.2);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-tw / 2, ty - th, tw, th * 0.3);
    }
    const topY = hPx * 0.3 - tiers * hPx * 0.16;
    const orb = kind.includes('death') ? '170,90,220' : kind.includes('sky') ? '120,200,255' : '255,190,90';
    glow(g, 0, topY - 6 * s, wPx * 0.4, orb, 0.35 + Math.sin(time * 2) * 0.1);
    ellipse(g, 0, topY - 5 * s, 3.4 * s, 3.4 * s); inked(g, `rgb(${orb})`, 1);
  } else if (kind.includes('totem') || kind.includes('shrine') || kind.includes('idol')) {
    footprint(g, wPx, hPx, earth);
    groundShadow(g, 2 * s, hPx * 0.32, wPx * 0.2, hPx * 0.08);
    const pw = Math.min(wPx * 0.28, 12 * s), ph = hPx * 0.82;
    const wood = kind.includes('rock') ? '#8e8a84' : '#9a6a3e';
    g.beginPath(); g.rect(-pw / 2, hPx * 0.34 - ph, pw, ph); inked(g, wood, 1.2);
    for (let i = 0; i < 3; i++) {
      const fy = hPx * 0.34 - ph + ph * (0.12 + i * 0.3);
      g.fillStyle = i === 0 ? '#d04848' : i === 1 ? '#3a7ad0' : '#e8c040';
      g.fillRect(-pw / 2 + 1, fy, pw - 2, 2.2 * s);
      g.fillStyle = INK; g.fillRect(-pw * 0.25, fy + 3.5 * s, 1.6 * s, 1.6 * s); g.fillRect(pw * 0.12, fy + 3.5 * s, 1.6 * s, 1.6 * s);
      g.fillRect(-pw * 0.2, fy + 7 * s, pw * 0.4, 1 * s);
    }
    if (!kind.includes('rock')) {
      poly(g, [-pw / 2, hPx * 0.34 - ph + 3 * s, -pw * 1.4, hPx * 0.34 - ph - 2 * s, -pw / 2, hPx * 0.34 - ph + 7 * s]); inked(g, '#e0e0d8', 0.9);
      poly(g, [pw / 2, hPx * 0.34 - ph + 3 * s, pw * 1.4, hPx * 0.34 - ph - 2 * s, pw / 2, hPx * 0.34 - ph + 7 * s]); inked(g, '#e0e0d8', 0.9);
    }
  } else if (kind === 'campfire') {
    const fl = Math.sin(time * 9) * 1.6 * s, fl2 = Math.cos(time * 7) * 1.2 * s;
    glow(g, 0, 0, Math.max(wPx, hPx) * 1.2, '255,150,60', 0.32 + Math.sin(time * 5) * 0.05);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      ellipse(g, Math.cos(a) * 8 * s, 3 * s + Math.sin(a) * 4 * s, 2.6 * s, 2 * s); inked(g, '#8a8884', 0.8);
    }
    g.strokeStyle = INK; g.lineWidth = 3 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-5 * s, 5 * s); g.lineTo(5 * s, 1 * s); g.moveTo(5 * s, 5 * s); g.lineTo(-5 * s, 1 * s); g.stroke();
    g.strokeStyle = '#7a4a22'; g.lineWidth = 1.8 * s; g.stroke();
    g.beginPath(); g.moveTo(-5 * s, 3 * s);
    g.quadraticCurveTo(-5 * s, -7 * s - fl, 0, -13 * s - fl); g.quadraticCurveTo(5 * s, -7 * s + fl2, 5 * s, 3 * s); g.closePath();
    g.fillStyle = '#ff7a2a'; g.fill();
    g.beginPath(); g.moveTo(-2.6 * s, 3 * s);
    g.quadraticCurveTo(-2 * s, -4 * s - fl, 0, -8 * s - fl); g.quadraticCurveTo(2 * s, -3 * s, 2.6 * s, 3 * s); g.closePath();
    g.fillStyle = '#ffe070'; g.fill();
    for (let i = 0; i < 3; i++) {
      const t = (time * 0.7 + i / 3) % 1;
      g.fillStyle = `rgba(200,200,200,${0.35 * (1 - t)})`;
      ellipse(g, Math.sin(time + i * 2) * 3 * s, -14 * s - t * 14 * s, (2 + t * 3) * s, (2 + t * 3) * s); g.fill();
    }
  } else if (kind.includes('field')) {
    footprint(g, wPx, hPx, '#7a5a34');
    const wood = kind === 'wood_field';
    for (let i = -2; i <= 2; i++) {
      g.strokeStyle = 'rgba(60,40,20,0.5)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(i * wPx * 0.17, -hPx * 0.4); g.lineTo(i * wPx * 0.17, hPx * 0.4); g.stroke();
      for (let j = -1; j <= 1; j++) {
        const sway = Math.sin(time * 2 + i + j) * 1.2 * s;
        const x = i * wPx * 0.17, y = j * hPx * 0.26;
        if (wood) { ellipse(g, x + sway * 0.3, y - 3 * s, 2.6 * s, 3 * s); inked(g, '#4f9c44', 0.7); }
        else {
          g.strokeStyle = '#d8b84a'; g.lineWidth = 1.2;
          g.beginPath(); g.moveTo(x, y + 2 * s); g.lineTo(x + sway, y - 5 * s); g.stroke();
          ellipse(g, x + sway, y - 5.5 * s, 1 * s, 2 * s); g.fillStyle = '#f0d060'; g.fill();
        }
      }
    }
  } else if (kind.includes('cistern')) {
    const water = kind === 'poison_cistern' ? '#5aa03a' : kind === 'tar_cistern' ? '#2a2420' : kind === 'medicine_cistern' ? '#d05a80' : '#3a8ad0';
    groundShadow(g, 2 * s, 3 * s, wPx * 0.42, hPx * 0.34);
    ellipse(g, 0, 0, wPx * 0.42, hPx * 0.34); inked(g, '#9a9690', 1.3);
    ellipse(g, 0, -1, wPx * 0.31, hPx * 0.24); inked(g, water, 1);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    const ripple = (time * 0.6) % 1;
    ellipse(g, 0, -1, wPx * 0.3 * ripple, hPx * 0.22 * ripple); g.stroke();
  } else if (kind.includes('armory')) {
    footprint(g, wPx, hPx, earth);
    const bw = wPx * 0.7, bh = hPx * 0.4, by = hPx * 0.3;
    groundShadow(g, 4 * s, by, bw * 0.6, hPx * 0.08);
    g.beginPath(); g.rect(-bw / 2, by - bh, bw, bh); inked(g, '#8a5a34', 1.3);
    g.strokeStyle = 'rgba(40,20,10,0.5)'; g.lineWidth = 1;
    for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(-bw / 2, by - bh + i * bh / 5); g.lineTo(bw / 2, by - bh + i * bh / 5); g.stroke(); }
    poly(g, [-bw * 0.6, by - bh, 0, by - bh - hPx * 0.3, bw * 0.6, by - bh]); inked(g, '#6a4a2a', 1.3);
    g.beginPath(); g.rect(-bw * 0.12, by - bh * 0.6, bw * 0.24, bh * 0.6); inked(g, '#3a2414', 1);
    for (const sx of [-1, 1]) {
      g.save(); g.translate(sx * bw * 0.36, by - bh * 0.5); g.rotate(sx * 0.3);
      g.strokeStyle = INK; g.lineWidth = 2.4 * s; g.beginPath(); g.moveTo(0, bh * 0.5); g.lineTo(0, -bh * 0.8); g.stroke();
      poly(g, [-1.6 * s, -bh * 0.8, 0, -bh * 0.8 - 4 * s, 1.6 * s, -bh * 0.8]); inked(g, '#d8d4c8', 0.7);
      g.restore();
    }
    ellipse(g, 0, by - bh - hPx * 0.1, 4.5 * s, 4.5 * s); inked(g, pal.cloth === '#4a6a2e' ? '#5a9a3a' : '#c04040', 1);
  } else if (kind.includes('carver')) {
    footprint(g, wPx, hPx, earth);
    g.beginPath(); g.rect(-wPx * 0.36, -hPx * 0.05, wPx * 0.3, hPx * 0.3); inked(g, '#9a6a3e', 1);
    ellipse(g, wPx * 0.14, -hPx * 0.05, wPx * 0.16, hPx * 0.2); inked(g, '#b0aca4', 1.2);
    g.fillStyle = INK; g.fillRect(wPx * 0.08, -hPx * 0.1, 2 * s, 2 * s); g.fillRect(wPx * 0.17, -hPx * 0.1, 2 * s, 2 * s);
    g.fillStyle = 'rgba(240,230,200,0.6)';
    for (let i = 0; i < 4; i++) g.fillRect(wPx * (0.02 + hash2(i, 1, 3) * 0.3), hPx * 0.2 + hash2(i, 2, 3) * 4 * s, 1.4 * s, 1 * s);
  } else if (kind.includes('corral')) {
    footprint(g, wPx, hPx, '#8a9a4a');
    g.strokeStyle = INK; g.lineWidth = 2.6;
    const rx = wPx * 0.42, ry = hPx * 0.36;
    g.beginPath(); g.rect(-rx, -ry, rx * 2, ry * 2); g.stroke();
    g.strokeStyle = '#8a5a30'; g.lineWidth = 1.5; g.stroke();
    for (let i = 0; i <= 4; i++) for (const yy of [-ry, ry]) { g.beginPath(); g.rect(-rx + i * rx / 2 - 1.2, yy - 4 * s, 2.4, 5 * s); inked(g, '#7a4a28', 0.7); }
    ellipse(g, 0, 0, 5 * s, 3.4 * s); inked(g, '#6a4a30', 1);
    ellipse(g, 4.5 * s, -1.6 * s, 2.2 * s, 2 * s); inked(g, '#6a4a30', 0.9);
  } else if (kind.includes('hive')) {
    footprint(g, wPx, hPx, earth);
    for (let i = 0; i < 4; i++) {
      const yy = hPx * 0.2 - i * 4.2 * s, ww = (9 - i * 1.8) * s;
      ellipse(g, 0, yy, ww, 3 * s); inked(g, i % 2 ? '#d8a840' : '#c49030', 1);
    }
    g.fillStyle = INK; ellipse(g, 0, hPx * 0.2, 1.6 * s, 1.2 * s); g.fill();
    for (let i = 0; i < 4; i++) {
      const bx = Math.sin(time * 3 + i * 2) * 12 * s, by = -4 * s + Math.cos(time * 4 + i) * 7 * s;
      g.fillStyle = '#f0c030'; ellipse(g, bx, by, 1.5 * s, 1.1 * s); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)'; ellipse(g, bx, by - 1 * s, 1.2 * s, 0.7 * s); g.fill();
    }
  } else if (kind === 'road') {
    g.fillStyle = '#b8a27a'; g.fillRect(-wPx / 2, -hPx / 2, wPx, hPx);
    for (let i = 0; i < 6; i++) {
      ellipse(g, (hash2(i, 4, 9) - 0.5) * wPx * 0.8, (hash2(i, 5, 9) - 0.5) * hPx * 0.8, 3 * s, 2.2 * s);
      inked(g, '#cfc0a0', 0.6);
    }
  } else if (kind === 'trench') {
    g.fillStyle = '#5a4630'; g.fillRect(-wPx / 2, -hPx * 0.34, wPx, hPx * 0.68);
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-wPx / 2, -hPx * 0.2, wPx, hPx * 0.4);
    g.strokeStyle = '#7a5a3a'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) { const x = -wPx / 2 + (i + 0.5) * wPx / 5; poly(g, [x - 2 * s, -hPx * 0.34, x, -hPx * 0.5, x + 2 * s, -hPx * 0.34]); inked(g, '#c8b88a', 0.7); }
  } else if (kind === 'nest' || kind === 'dinosaur_nest') {
    footprint(g, wPx, hPx, earth);
    ellipse(g, 0, 0, wPx * 0.36, hPx * 0.28); inked(g, '#7a5a30', 1.3);
    g.strokeStyle = '#a8804a'; g.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(0, 0, wPx * (0.12 + i * 0.04), 0.3 + i, 1.8 + i); g.stroke(); }
    for (const [ex, ey] of [[-4, -1], [3, -2], [0, 2]] as const) { ellipse(g, ex * s, ey * s, 3 * s, 3.8 * s); inked(g, '#eae0c4', 0.9); }
  } else if (kind === 'ruins') {
    footprint(g, wPx, hPx, 'rgba(130,130,130,0.4)');
    for (const [cx, hgt] of [[-0.28, 0.5], [0.05, 0.3], [0.3, 0.42]] as const) {
      g.beginPath(); g.rect(cx * wPx - 3.5 * s, hPx * 0.3 - hPx * hgt, 7 * s, hPx * hgt); inked(g, '#a8a6a0', 1.1);
      g.fillStyle = 'rgba(80,120,60,0.6)'; g.fillRect(cx * wPx - 3.5 * s, hPx * 0.3 - 3 * s, 7 * s, 3 * s);
    }
  } else if (kind === 'marker_post') {
    g.strokeStyle = INK; g.lineWidth = 3 * s; g.beginPath(); g.moveTo(0, hPx * 0.3); g.lineTo(0, -hPx * 0.3); g.stroke();
    g.strokeStyle = '#c8a070'; g.lineWidth = 1.8 * s; g.stroke();
  } else {
    footprint(g, wPx, hPx, earth);
    g.beginPath(); g.rect(-wPx * 0.3, -hPx * 0.2, wPx * 0.6, hPx * 0.45); inked(g, '#a08060', 1.2);
  }
}

function drawBuilding(g: CanvasRenderingContext2D, b: Building, cam: Camera, time: number): void {
  const c = buildingCenter(b);
  const p = cam.worldToScreen(c.x, c.y);
  const s = cam.zoom;
  // signpost awaiting construction: pole + flag
  if (b.pendingKind) {
    groundShadow(g, p.x + 2 * s, p.y + 8 * s, 4 * s, 1.5 * s);
    g.strokeStyle = INK; g.lineWidth = 3 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(p.x, p.y + 8 * s); g.lineTo(p.x, p.y - 12 * s); g.stroke();
    g.strokeStyle = '#c8a070'; g.lineWidth = 1.8 * s; g.stroke();
    const wave = Math.sin(time * 4) * 1.5 * s;
    poly(g, [p.x, p.y - 12 * s, p.x + 11 * s, p.y - 9 * s + wave, p.x, p.y - 5 * s]); inked(g, '#f0c040', 1);
    return;
  }
  const wPx = b.w * TILE * s, hPx = b.h * TILE * s;
  g.save(); g.translate(p.x, p.y);
  if (!b.complete) g.globalAlpha = 0.55;
  drawBuildingArt(g, b, wPx, hPx, s, time);
  g.globalAlpha = 1;
  if (!b.complete) {
    // scaffold poles over the unfinished building
    g.strokeStyle = 'rgba(200,160,90,0.9)'; g.lineWidth = 1.5 * s;
    for (const sx of [-0.38, 0.38]) { g.beginPath(); g.moveTo(sx * wPx, hPx * 0.35); g.lineTo(sx * wPx, -hPx * 0.4); g.stroke(); }
    g.beginPath(); g.moveTo(-0.42 * wPx, -hPx * 0.1); g.lineTo(0.42 * wPx, -hPx * 0.1); g.moveTo(-0.38 * wPx, hPx * 0.3); g.lineTo(0.38 * wPx, -hPx * 0.38); g.stroke();
  }
  if (b.hp < b.maxHp) healthBar(g, -wPx * 0.4, -hPx * 0.5 - 6 * s, wPx * 0.8, Math.max(2, 3 * s), b.hp / b.maxHp);
  g.restore();
}

/** Fog opacity for explored-but-not-visible and never-seen tiles. */
const FOG_ALPHA_EXPLORED = 0.5, FOG_ALPHA_HIDDEN = 0.94;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  readonly camera: Camera;
  private fogCanvas: HTMLCanvasElement;
  private fogCtx: CanvasRenderingContext2D;
  private pixelRatio = 1;
  private colorMap: HTMLCanvasElement;
  private colorMapWorld: World | null = null;
  private colorMapTime = 0;
  private colorMapPick: Int32Array | null = null;
  private colorMapTerrain: Terrain[] = [];

  constructor(private canvas: HTMLCanvasElement, viewW: number, viewH: number) {
    this.ctx = canvas.getContext('2d')!;
    this.camera = new Camera(viewW, viewH);
    this.fogCanvas = document.createElement('canvas');
    this.fogCtx = this.fogCanvas.getContext('2d')!;
    this.colorMap = document.createElement('canvas');
    this.resize(viewW, viewH);
  }

  /** Sets the view size in CSS pixels; the backing store is scaled for sharp high-DPI output. */
  resize(w: number, h: number): void {
    this.pixelRatio = Math.min(MAX_PIXEL_RATIO, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    this.canvas.width = Math.round(w * this.pixelRatio); this.canvas.height = Math.round(h * this.pixelRatio);
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.camera.viewW = w; this.camera.viewH = h;
  }

  render(world: World, units: Unit[], buildings: Building[], selected: ReadonlySet<number>, alpha: number, timeMs: number,
    /** Placement ghost: footprint tiles tinted by validity (M4). */
    ghost?: { kind: string; tx: number; ty: number; state: 'ok' | 'poor' | 'bad' } | null,
    /** Magic FX: particles, persistent zones, spell targeting reticle (M5). */
    fx?: {
      particles?: Particle[];
      zones?: Zone[];
      spell?: { x: number; y: number; radius: number; valid: boolean } | null;
    },
  ): void {
    const { ctx, camera } = this;
    const w = camera.viewW, h = camera.viewH;
    const time = timeMs / 1000;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.fillStyle = '#10131a';
    ctx.fillRect(0, 0, w, h);

    const cam = camera;
    const left = cam.x - w / 2 / cam.zoom, right = cam.x + w / 2 / cam.zoom;
    const top = cam.y - h / 2 / cam.zoom, bottom = cam.y + h / 2 / cam.zoom;
    const tx0 = Math.max(0, Math.floor(left / TILE)), tx1 = Math.min(world.width - 1, Math.ceil(right / TILE));
    const ty0 = Math.max(0, Math.floor(top / TILE)), ty1 = Math.min(world.height - 1, Math.ceil(bottom / TILE));

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // terrain: blended colour map, then per-tile texture detail
    if (this.colorMapWorld !== world) {
      this.colorMapPick = makePickMap(world);
      this.colorMapTerrain = [];
      this.colorMapWorld = world; this.colorMapTime = -Infinity;
    }
    if (time - this.colorMapTime > COLOR_MAP_REFRESH_S || time < this.colorMapTime) {
      this.colorMapTime = time;
      const t = world.terrain, seen = this.colorMapTerrain;
      let changed = seen.length !== t.length;
      for (let i = 0; !changed && i < t.length; i++) changed = seen[i] !== t[i];
      if (changed) {
        buildColorMap(world, this.colorMap, this.colorMapPick!);
        this.colorMapTerrain = Array.from(t);
      }
    }
    // only the visible part (plus a one-tile margin) is scaled, so cost tracks the screen, not the world
    const cx0 = Math.max(0, tx0 - 1), cy0 = Math.max(0, ty0 - 1);
    const cx1 = Math.min(world.width, tx1 + 2), cy1 = Math.min(world.height, ty1 + 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(this.colorMap, cx0 * COLOR_MAP_RES, cy0 * COLOR_MAP_RES, (cx1 - cx0) * COLOR_MAP_RES, (cy1 - cy0) * COLOR_MAP_RES,
      cx0 * TILE, cy0 * TILE, (cx1 - cx0) * TILE, (cy1 - cy0) * TILE);
    ctx.globalAlpha = TEXTURE_ALPHA;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const variant = Math.floor(hash2(tx, ty, world.seed) * 4);
        ctx.drawImage(tileSprite(world.terrain[world.idx(tx, ty)], variant), tx * TILE, ty * TILE);
      }
    }
    ctx.globalAlpha = 1;
    // water sparkle
    ctx.strokeStyle = 'rgba(190,230,255,0.22)';
    ctx.lineWidth = 1;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (world.terrain[world.idx(tx, ty)] !== 'water') continue;
        const phase = (tx * 7 + ty * 13 + time * 0.8) % 4;
        const y = ty * TILE + 8 + phase * 4;
        ctx.beginPath();
        ctx.moveTo(tx * TILE + 6, y);
        ctx.quadraticCurveTo(tx * TILE + TILE / 2, y - 2.5, tx * TILE + TILE - 6, y);
        ctx.stroke();
      }
    }

    // placement ghost sits on the ground, under everything standing
    if (ghost) {
      const { w: gw, h: gh } = buildingSize(ghost.kind);
      const col = ghost.state === 'ok' ? '46,204,113' : ghost.state === 'poor' ? '241,196,15' : '231,76,60';
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          ctx.fillStyle = `rgba(${col},0.32)`;
          ctx.fillRect((ghost.tx + x) * TILE, (ghost.ty + y) * TILE, TILE, TILE);
          ctx.strokeStyle = `rgba(${col},0.95)`;
          ctx.lineWidth = 1;
          ctx.strokeRect((ghost.tx + x) * TILE + 0.5, (ghost.ty + y) * TILE + 0.5, TILE - 1, TILE - 1);
        }
      }
    }

    // spell zones: animated ground circles
    if (fx?.zones) {
      const zoneCols: Record<string, string> = {
        tarpit: '58,42,26', plague: '96,160,64', tornado: '192,200,208', geyser: '64,192,224',
      };
      for (const z of fx.zones) {
        const col = zoneCols[z.kind] ?? '128,128,128';
        const pulse = 0.5 + Math.sin(time * 3 + z.x * 0.01) * 0.15;
        const gr = ctx.createRadialGradient(z.x, z.y, z.radius * 0.1, z.x, z.y, z.radius);
        gr.addColorStop(0, `rgba(${col},${0.4 * pulse})`); gr.addColorStop(1, `rgba(${col},${0.12 * pulse})`);
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(${col},0.8)`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]); ctx.lineDashOffset = -time * 20;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = `rgba(${col},0.45)`;
        ctx.setLineDash([3, 6]); ctx.lineDashOffset = time * 12;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius * 0.55, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();

    // standing things in screen space, sorted by ground y so nearer ones overlap farther ones
    type Drawable = { y: number; draw: () => void };
    const list: Drawable[] = [];
    const nodeScale = Math.max(0.6, Math.min(1.4, cam.zoom));
    for (const n of world.nodes) {
      if (n.x < tx0 - 1 || n.x > tx1 + 1 || n.y < ty0 - 1 || n.y > ty1 + 1) continue;
      if (world.fog[world.idx(n.x, n.y)] === FOG_HIDDEN) continue;
      const sp = cam.worldToScreen(n.x * TILE + TILE / 2, n.y * TILE + TILE / 2);
      list.push({ y: sp.y, draw: () => drawNodeIcon(ctx, n.kind, sp.x, sp.y, nodeScale * cam.zoom, time, n.x * 7 + n.y * 13) });
    }
    for (const b of buildings) {
      const c = buildingCenter(b);
      if (world.fog[world.idx(Math.floor(c.x / TILE), Math.floor(c.y / TILE))] === FOG_HIDDEN) continue;
      const flat = b.kind === 'road' || b.kind === 'trench' || b.kind.includes('field');
      list.push({ y: flat ? -Infinity : cam.worldToScreen(c.x, c.y + b.h * TILE / 2).y, draw: () => drawBuilding(ctx, b, cam, time) });
    }
    for (const u of units) {
      if (!u.alive) continue;
      if (world.fog[world.idx(Math.floor(u.pos.x / TILE), Math.floor(u.pos.y / TILE))] === FOG_HIDDEN) continue;
      list.push({ y: cam.worldToScreen(u.pos.x, u.pos.y).y + 9 * cam.zoom, draw: () => drawUnit(ctx, u, cam, selected.has(u.id), time) });
    }
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw();

    // world-space effects above the scene
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    if (fx?.spell) {
      const sp = fx.spell;
      const pulse = 1 + Math.sin(time * 5) * 0.05;
      const col = sp.valid ? '120,255,140' : '255,80,80';
      ctx.fillStyle = `rgba(${col},0.12)`;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.radius * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(${col},0.95)`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sp.x - 8, sp.y); ctx.lineTo(sp.x + 8, sp.y);
      ctx.moveTo(sp.x, sp.y - 8); ctx.lineTo(sp.x, sp.y + 8);
      ctx.stroke();
    }
    if (fx?.particles) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const pt of fx.particles) {
        const a = Math.max(0, 1 - pt.life / pt.maxLife);
        const r = pt.size * (0.5 + a * 0.8);
        ctx.globalAlpha = a * 0.45;
        ctx.fillStyle = pt.color;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, r * 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = a * 0.95;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // soft fog: one pixel per tile, scaled up with smoothing so edges fade
    this.renderFog(world, tx0, ty0, tx1, ty1);
    const fp = cam.worldToScreen(tx0 * TILE, ty0 * TILE);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.fogCanvas, 0, 0, tx1 - tx0 + 3, ty1 - ty0 + 3,
      fp.x - TILE * cam.zoom, fp.y - TILE * cam.zoom, (tx1 - tx0 + 3) * TILE * cam.zoom, (ty1 - ty0 + 3) * TILE * cam.zoom);
    ctx.restore();

    // warm light and vignette for depth
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.4, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    void alpha;
  }

  /** Paints one fog pixel per tile (plus a one-tile border) into the fog canvas. */
  private renderFog(world: World, tx0: number, ty0: number, tx1: number, ty1: number): void {
    const cw = tx1 - tx0 + 3, ch = ty1 - ty0 + 3;
    if (this.fogCanvas.width < cw || this.fogCanvas.height < ch) {
      this.fogCanvas.width = Math.max(cw, this.fogCanvas.width); this.fogCanvas.height = Math.max(ch, this.fogCanvas.height);
    }
    const g = this.fogCtx;
    const img = g.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const tx = Math.min(world.width - 1, Math.max(0, tx0 + x - 1)), ty = Math.min(world.height - 1, Math.max(0, ty0 + y - 1));
        const fog = world.fog[world.idx(tx, ty)];
        const a = fog === FOG_VISIBLE ? 0 : fog === FOG_EXPLORED ? FOG_ALPHA_EXPLORED : FOG_ALPHA_HIDDEN;
        const o = (y * cw + x) * 4;
        img.data[o] = fog === FOG_EXPLORED ? 14 : 4; img.data[o + 1] = fog === FOG_EXPLORED ? 20 : 5; img.data[o + 2] = fog === FOG_EXPLORED ? 36 : 10;
        img.data[o + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
  }
}
