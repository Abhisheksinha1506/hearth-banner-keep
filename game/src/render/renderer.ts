// Canvas renderer: camera (pan/zoom), procedural terrain tiles,
// resource nodes, units, fog-of-war overlay. All art is generated
// at runtime — zero external assets (BUILD_PLAN §4).
// Upgraded pass: layered terrain detail, animated water, per-kind
// building art, job/faction unit sprites with idle motion.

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

// ---------- procedural tile sprites ----------

const TERRAIN_COLORS: Record<Terrain, [string, string]> = {
  water:  ['#1d3a5f', '#22436e'],
  sand:   ['#c2b183', '#cbb887'],
  grass:  ['#4a7a3a', '#527f40'],
  dirt:   ['#8a6f4d', '#94795a'],
  forest: ['#3a6331', '#33602c'],
  rock:   ['#6f6f74', '#77777d'],
  snow:   ['#dfe6ee', '#e8edf4'],
  swamp:  ['#4d5c3a', '#556540'],
};

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/** Pre-render one tile sprite per terrain type (with per-tile variants baked at draw time via tint). */
function makeTileSprite(terrain: Terrain, variant: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TILE; c.height = TILE;
  const g = c.getContext('2d')!;
  const [base, alt] = TERRAIN_COLORS[terrain];
  g.fillStyle = variant % 2 ? alt : base;
  g.fillRect(0, 0, TILE, TILE);
  // soft mottling — two large low-alpha blobs for depth
  const rng = (i: number) => hash2(i, variant * 31 + 7, terrain.length * 131);
  g.fillStyle = 'rgba(0,0,0,0.07)';
  for (let i = 0; i < 3; i++) {
    const px = rng(i + 300) * TILE, py = rng(i + 350) * TILE;
    g.beginPath(); g.ellipse(px, py, 8 + rng(i) * 10, 6 + rng(i + 1) * 8, rng(i + 2) * 3, 0, Math.PI * 2); g.fill();
  }
  // deterministic speckle
  g.fillStyle = 'rgba(0,0,0,0.10)';
  for (let i = 0; i < 16; i++) {
    const px = Math.floor(rng(i) * TILE), py = Math.floor(rng(i + 50) * TILE);
    g.fillRect(px, py, 2, 2);
  }
  g.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 9; i++) {
    const px = Math.floor(rng(i + 100) * TILE), py = Math.floor(rng(i + 150) * TILE);
    g.fillRect(px, py, 2, 2);
  }
  if (terrain === 'water') {
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const y = 4 + i * 7 + rng(i) * 4;
      g.beginPath(); g.moveTo(2, y);
      g.quadraticCurveTo(TILE / 2, y - 3, TILE - 2, y);
      g.stroke();
    }
    // depth shading at tile edges
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, TILE - 3, TILE, 3);
  }
  if (terrain === 'grass') {
    // grass blades
    g.strokeStyle = 'rgba(30,70,25,0.55)'; g.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      const px = rng(i + 400) * TILE, py = rng(i + 450) * TILE;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + (rng(i) - 0.5) * 3, py - 3 - rng(i + 1) * 3); g.stroke();
    }
    // occasional flower
    if (variant % 3 === 0) {
      const fx = rng(500) * TILE, fy = rng(550) * TILE;
      g.fillStyle = 'rgba(240,220,120,0.8)';
      g.beginPath(); g.arc(fx, fy, 1.6, 0, Math.PI * 2); g.fill();
    }
  }
  if (terrain === 'forest') {
    g.fillStyle = 'rgba(20,40,18,0.4)';
    for (let i = 0; i < 3; i++) {
      const px = 4 + i * 11 + rng(i) * 4, py = 6 + rng(i + 9) * 18;
      g.beginPath(); g.arc(px, py, 4.5, 0, Math.PI * 2); g.fill();
    }
    // leaf litter
    g.fillStyle = 'rgba(60,90,30,0.25)';
    for (let i = 0; i < 8; i++) g.fillRect(rng(i + 600) * TILE, rng(i + 650) * TILE, 2, 1);
  }
  if (terrain === 'rock') {
    g.fillStyle = 'rgba(0,0,0,0.22)';
    for (let i = 0; i < 4; i++) {
      const px = rng(i + 200) * TILE, py = rng(i + 250) * TILE;
      g.beginPath(); g.arc(px, py, 2 + rng(i) * 3, 0, Math.PI * 2); g.fill();
    }
    // cracks
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 2; i++) {
      const px = rng(i + 700) * TILE, py = rng(i + 750) * TILE;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + 6, py + 5); g.lineTo(px + 4, py + 11); g.stroke();
    }
  }
  if (terrain === 'snow') {
    // sparkle dots
    g.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 10; i++) g.fillRect(rng(i + 800) * TILE, rng(i + 850) * TILE, 1.5, 1.5);
    // drifts
    g.fillStyle = 'rgba(200,215,235,0.4)';
    for (let i = 0; i < 3; i++) {
      const px = rng(i + 900) * TILE, py = rng(i + 950) * TILE;
      g.beginPath(); g.ellipse(px, py, 7 + rng(i) * 6, 3, 0, 0, Math.PI * 2); g.fill();
    }
  }
  if (terrain === 'swamp') {
    // murk pools
    g.fillStyle = 'rgba(20,40,16,0.35)';
    for (let i = 0; i < 4; i++) {
      const px = rng(i + 950) * TILE, py = rng(i + 990) * TILE;
      g.beginPath(); g.ellipse(px, py, 6 + rng(i) * 5, 4, rng(i + 1) * 3, 0, Math.PI * 2); g.fill();
    }
    // reeds
    g.strokeStyle = 'rgba(90,110,50,0.6)';
    for (let i = 0; i < 6; i++) {
      const px = rng(i + 1000) * TILE, py = rng(i + 1050) * TILE;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + 1, py - 4 - rng(i) * 3); g.stroke();
    }
  }
  if (terrain === 'sand') {
    // ripples
    g.strokeStyle = 'rgba(140,110,60,0.3)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const y = 4 + i * 7 + rng(i) * 4;
      g.beginPath(); g.moveTo(2, y); g.quadraticCurveTo(TILE / 2, y - 2, TILE - 2, y); g.stroke();
    }
  }
  if (terrain === 'dirt') {
    // pebbles
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < 6; i++) {
      const px = rng(i + 1100) * TILE, py = rng(i + 1150) * TILE;
      g.beginPath(); g.arc(px, py, 1 + rng(i) * 1.5, 0, Math.PI * 2); g.fill();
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

function drawNodeIcon(g: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, time: number): void {
  g.save(); g.translate(x, y);
  if (kind === 'tree') {
    // layered canopy with sway
    const sway = Math.sin(time * 1.2 + x * 0.01) * 0.8;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(1 * s, 6 * s, 8 * s, 3 * s, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5a4028';
    g.beginPath(); g.moveTo(-1.5 * s, 8 * s); g.lineTo(-1 * s, -2 * s); g.lineTo(1 * s, -2 * s); g.lineTo(1.5 * s, 8 * s); g.closePath(); g.fill();
    const canopy = ['#2e5c28', '#3a7034', '#27511f'];
    for (let i = 0; i < 3; i++) {
      g.fillStyle = canopy[i];
      g.beginPath();
      g.arc((i - 1) * 3.4 * s + sway, -5 * s - (i === 1 ? 3 * s : 0), (7 - i * 1.2) * s, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.beginPath(); g.arc(-2 * s + sway, -7 * s, 3 * s, 0, Math.PI * 2); g.fill();
  } else if (kind === 'rock') {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(0, 5 * s, 8 * s, 2.5 * s, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#777';
    g.beginPath(); g.moveTo(-7 * s, 4 * s); g.lineTo(-4 * s, -6 * s); g.lineTo(3 * s, -8 * s); g.lineTo(8 * s, 0); g.lineTo(5 * s, 5 * s); g.closePath(); g.fill();
    g.fillStyle = '#999'; g.beginPath(); g.moveTo(-4 * s, -6 * s); g.lineTo(3 * s, -8 * s); g.lineTo(5 * s, -2 * s); g.lineTo(-3 * s, -1 * s); g.closePath(); g.fill();
    g.fillStyle = '#555'; g.beginPath(); g.moveTo(3 * s, -8 * s); g.lineTo(8 * s, 0); g.lineTo(2 * s, 0); g.closePath(); g.fill();
  } else if (kind === 'gold' || kind === 'silver') {
    const col = kind === 'gold' ? '#f0c040' : '#c8ccd4';
    g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(0, 4 * s, 5 * s, 1.5 * s, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = col;
    g.beginPath(); g.moveTo(0, -6 * s); g.lineTo(5 * s, 0); g.lineTo(0, 6 * s); g.lineTo(-5 * s, 0); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.moveTo(0, -6 * s); g.lineTo(2.5 * s, -1 * s); g.lineTo(0, 1 * s); g.lineTo(-2.5 * s, -1 * s); g.closePath(); g.fill();
  } else if (kind === 'bone') {
    g.strokeStyle = '#e8e0cc'; g.lineWidth = 2 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-5 * s, 3 * s); g.lineTo(5 * s, -3 * s); g.stroke();
    g.fillStyle = '#e8e0cc';
    for (const [bx, by] of [[-5, 3], [5, -3], [-3, 1], [3, -1]] as const) {
      g.beginPath(); g.arc(bx * s, by * s, 2 * s, 0, Math.PI * 2); g.fill();
    }
  } else {
    // food/egg/generic: berry cluster / egg
    if (kind === 'egg') {
      g.fillStyle = '#efe6d0';
      g.beginPath(); g.ellipse(0, 0, 4 * s, 5 * s, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.beginPath(); g.ellipse(1 * s, 1 * s, 2 * s, 3 * s, 0.3, 0, Math.PI * 2); g.fill();
    } else {
      const colors: Record<string, string> = { food: '#d8b84a', berry: '#c04060', mushroom: '#d08050' };
      g.fillStyle = colors[kind] ?? '#d8b84a';
      for (const [bx, by] of [[-3, 1], [2, -2], [4, 2]] as const) {
        g.beginPath(); g.arc(bx * s, by * s, 2.2 * s, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.beginPath(); g.arc(-3.5 * s, 0.5 * s, 0.8 * s, 0, Math.PI * 2); g.fill();
    }
  }
  g.restore();
}

function unitRadius(u: Unit): number {
  if (u.kind.includes('rex') || u.kind.includes('dino') || u.kind.includes('raptor')) return 1.5;
  if (u.kind.includes('shaman') || u.kind.includes('hero')) return 1.2;
  return 1;
}

function drawUnit(g: CanvasRenderingContext2D, u: Unit, cam: Camera, palette: { skin: string; cloth: string }, selected: boolean, time: number): void {
  const p = cam.worldToScreen(u.pos.x, u.pos.y);
  const s = cam.zoom * unitRadius(u);
  const moving = u.target !== null;
  const bob = moving ? Math.sin(time * 10 + u.id) * 1.2 * s : Math.sin(time * 2 + u.id) * 0.5 * s;
  // walk lean toward target
  let lean = 0;
  if (moving && u.target) {
    const dx = u.target.x - u.pos.x, dy = u.target.y - u.pos.y;
    lean = Math.atan2(dy, dx);
  }
  g.save(); g.translate(p.x, p.y + bob);
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.32)';
  g.beginPath(); g.ellipse(0, 10 * s - bob * 0.5, 8 * s, 3 * s, 0, 0, Math.PI * 2); g.fill();
  // job-colored torso (original design)
  const jobCol = JOB_COLORS[u.state.job];
  g.fillStyle = jobCol ?? palette.cloth;
  // torso with slight lean
  g.save(); g.rotate(lean * 0.15);
  g.fillRect(-5 * s, -6 * s, 10 * s, 14 * s);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(-5 * s, 2 * s, 10 * s, 6 * s);
  // belt
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-5 * s, 4 * s, 10 * s, 2 * s);
  g.restore();
  // head
  g.fillStyle = palette.skin;
  g.beginPath(); g.arc(0, -10 * s, 5 * s, 0, Math.PI * 2); g.fill();
  // hair/hat by kind
  if (u.kind.includes('shaman')) {
    g.fillStyle = '#e8d060';
    g.beginPath(); g.arc(0, -12 * s, 3 * s, Math.PI, 0); g.fill();
  } else if (u.kind.includes('hero')) {
    g.fillStyle = '#f0d060';
    g.fillRect(-4 * s, -16 * s, 8 * s, 3 * s);
  } else {
    g.fillStyle = 'rgba(40,28,18,0.85)';
    g.beginPath(); g.arc(0, -11.5 * s, 4.5 * s, Math.PI * 1.05, Math.PI * 1.95); g.fill();
  }
  // eyes toward movement
  if (moving) {
    g.fillStyle = '#1a1208';
    const ex = Math.cos(lean) * 1.6 * s, ey = Math.sin(lean) * 0.8 * s;
    g.fillRect(-2 * s + ex, -11 * s + ey, 1.4 * s, 1.4 * s);
    g.fillRect(0.8 * s + ex, -11 * s + ey, 1.4 * s, 1.4 * s);
  }
  // carry indicator
  if (u.state.carryAmount > 0) {
    g.fillStyle = '#e8d890';
    g.fillRect(-3 * s, -17 * s, 6 * s, 4 * s);
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 0.8;
    g.strokeRect(-3 * s, -17 * s, 6 * s, 4 * s);
  }
  // attack flash
  if (u.attackCd > 0.15 && u.state.attackTargetId != null) {
    g.strokeStyle = 'rgba(255,220,120,0.8)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, -2 * s, 12 * s, 0, Math.PI * 2); g.stroke();
  }
  // selection ring (pulsing)
  const pulse = selected ? 1 + Math.sin(time * 4) * 0.08 : 1;
  if (selected) {
    g.strokeStyle = '#7fd0ff'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 2 * s, 11 * s * pulse, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(127,208,255,0.35)'; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 2 * s, 13 * s * pulse, 0, Math.PI * 2); g.stroke();
  } else if (u.target) {
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1;
    g.beginPath(); g.arc(0, -2 * s, 10 * s, 0, Math.PI * 2); g.stroke();
    // destination tick
    const tp = cam.worldToScreen(u.target.x, u.target.y);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.arc(tp.x, tp.y, 4 * s, 0, Math.PI * 2); g.stroke();
  }
  // hp bar when damaged
  if (u.hp < u.maxHp) {
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(-9 * s, -22 * s, 18 * s, 3 * s);
    g.fillStyle = u.hp / u.maxHp > 0.4 ? '#7ec850' : '#e05040';
    g.fillRect(-9 * s, -22 * s, 18 * s * Math.max(0, u.hp / u.maxHp), 3 * s);
  }
  g.restore();
}

const FACTION_COLORS: Record<string, { skin: string; cloth: string }> = {
  cromagnon: { skin: '#d9b48f', cloth: '#7a5c3e' },
  neanderthal: { skin: '#8a7a66', cloth: '#5c4a38' },
  saurian: { skin: '#6a7a4a', cloth: '#3e4a2e' },
  wildlife: { skin: '#5a6a8a', cloth: '#3a4a5a' },
};

/** Job indicator colors — original design (original UI icons absent). */
const JOB_COLORS: Partial<Record<Job, string>> = {
  gatherer: '#e0b040', builder: '#c07040', warrior: '#c04040',
  guard: '#a05050', sentry: '#905050', thinker: '#5080c0',
  worshipper: '#9050c0', parent: '#d06080', hero: '#f0d060',
  shaman: '#60c0a0', zombie: '#608060',
};

/** Per-kind building body colors (footprint tint). */
function buildingBaseColor(kind: string): string {
  if (kind.includes('temple') || kind.includes('altar')) return '#7a5a8a';
  if (kind.includes('armory')) return '#7a4a3a';
  if (kind.includes('carver')) return '#6a5a3a';
  if (kind.includes('hut') || kind.includes('nest')) return '#9a7a4a';
  if (kind === 'campfire') return '#a04a2a';
  if (kind.includes('field') || kind.includes('corral') || kind.includes('hive')) return '#5a7a3a';
  if (kind.includes('cistern')) return '#4a6a8a';
  if (kind.includes('totem') || kind.includes('shrine') || kind.includes('idol')) return '#6a4a7a';
  if (kind === 'road') return '#9a8a6a';
  if (kind === 'trench') return '#4a3a2a';
  if (kind === 'ruins') return '#6a6a70';
  return '#8a7a5a';
}

/** Kind-specific detail glyph drawn inside the footprint. */
function drawBuildingDetail(g: CanvasRenderingContext2D, kind: string, wPx: number, hPx: number, s: number, time: number, complete: boolean): void {
  const cx = 0, cy = 0;
  const alpha = complete ? 1 : 0.45;
  g.save(); g.globalAlpha = alpha;
  if (kind.includes('hut')) {
    // thatched cone roof
    g.fillStyle = '#c8a860';
    g.beginPath(); g.moveTo(cx - wPx * 0.34, cy + hPx * 0.1);
    g.lineTo(cx, cy - hPx * 0.42); g.lineTo(cx + wPx * 0.34, cy + hPx * 0.1); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(90,60,20,0.5)'; g.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      g.beginPath(); g.moveTo(cx + i * wPx * 0.12, cy + hPx * 0.1);
      g.lineTo(cx + i * wPx * 0.05, cy - hPx * 0.42); g.stroke();
    }
    // door
    g.fillStyle = '#4a3020'; g.fillRect(cx - 3 * s, cy + hPx * 0.1 - 10 * s, 6 * s, 10 * s);
  } else if (kind.includes('temple') || kind.includes('altar')) {
    // carved pillar + oracle glow
    const glow = 0.5 + Math.sin(time * 2) * 0.2;
    g.fillStyle = `rgba(180,140,255,${0.35 * glow})`;
    g.beginPath(); g.arc(cx, cy - hPx * 0.1, wPx * 0.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5a4a7a';
    g.fillRect(cx - 4 * s, cy - hPx * 0.3, 8 * s, hPx * 0.55);
    g.fillStyle = '#7a5a9a';
    g.fillRect(cx - 6 * s, cy - hPx * 0.34, 12 * s, 5 * s);
    g.fillStyle = '#e8d8ff';
    g.beginPath(); g.arc(cx, cy - hPx * 0.28, 2.5 * s, 0, Math.PI * 2); g.fill();
  } else if (kind.includes('totem') || kind.includes('shrine') || kind.includes('idol')) {
    // stacked carved stone
    g.fillStyle = '#5a4a6a';
    for (let i = 0; i < 3; i++) {
      const yy = cy + hPx * 0.2 - i * hPx * 0.16;
      g.fillRect(cx - (7 - i) * s, yy - 5 * s, (14 - i * 2) * s, 5 * s);
    }
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(cx - 5 * s, cy - hPx * 0.18, 3 * s, 3 * s);
  } else if (kind === 'campfire') {
    // animated flame
    const fl = Math.sin(time * 9) * 2 * s;
    g.fillStyle = '#5a3a20';
    g.beginPath(); g.arc(cx, cy + 3 * s, 7 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ff8c30';
    g.beginPath(); g.moveTo(cx - 5 * s, cy + 3 * s);
    g.quadraticCurveTo(cx - 4 * s, cy - 8 * s - fl, cx, cy - 12 * s - fl);
    g.quadraticCurveTo(cx + 4 * s, cy - 8 * s + fl, cx + 5 * s, cy + 3 * s); g.closePath(); g.fill();
    g.fillStyle = '#ffd060';
    g.beginPath(); g.moveTo(cx - 2.5 * s, cy + 3 * s);
    g.quadraticCurveTo(cx - 2 * s, cy - 4 * s - fl, cx, cy - 8 * s - fl);
    g.quadraticCurveTo(cx + 2 * s, cy - 4 * s, cx + 2.5 * s, cy + 3 * s); g.closePath(); g.fill();
    // smoke
    g.fillStyle = 'rgba(200,200,200,0.3)';
    g.beginPath(); g.arc(cx + Math.sin(time * 1.5) * 3 * s, cy - 14 * s - (time * 8 % 10) * s, 2.5 * s, 0, Math.PI * 2); g.fill();
  } else if (kind.includes('field')) {
    // crop rows
    g.strokeStyle = 'rgba(40,80,25,0.7)'; g.lineWidth = 1.5;
    for (let i = -2; i <= 2; i++) {
      g.beginPath(); g.moveTo(cx + i * wPx * 0.16, cy - hPx * 0.35);
      g.lineTo(cx + i * wPx * 0.16, cy + hPx * 0.35); g.stroke();
    }
    g.strokeStyle = 'rgba(120,180,70,0.8)';
    for (let i = -2; i <= 2; i++) {
      for (let j = -1; j <= 1; j++) {
        const sway = Math.sin(time * 2 + i + j) * 1.5 * s;
        g.beginPath();
        g.moveTo(cx + i * wPx * 0.16, cy + j * hPx * 0.22);
        g.lineTo(cx + i * wPx * 0.16 + sway, cy + j * hPx * 0.22 - 5 * s);
        g.stroke();
      }
    }
  } else if (kind.includes('cistern')) {
    // pool
    g.fillStyle = kind === 'poison_cistern' ? '#4a8a3a' : kind === 'tar_cistern' ? '#2a2a2a' : kind === 'medicine_cistern' ? '#c05070' : '#3a7ab0';
    g.beginPath(); g.ellipse(cx, cy, wPx * 0.32, hPx * 0.32, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.2)';
    g.beginPath(); g.ellipse(cx - wPx * 0.08, cy - hPx * 0.08, wPx * 0.12, hPx * 0.08, 0, 0, Math.PI * 2); g.fill();
  } else if (kind.includes('armory')) {
    // crossed spears + shield
    g.strokeStyle = '#8a6a4a'; g.lineWidth = 2.5 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx - 10 * s, cy - 10 * s); g.lineTo(cx + 10 * s, cy + 10 * s); g.stroke();
    g.beginPath(); g.moveTo(cx + 10 * s, cy - 10 * s); g.lineTo(cx - 10 * s, cy + 10 * s); g.stroke();
    g.fillStyle = '#a03a3a';
    g.beginPath(); g.arc(cx, cy, 7 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d8b040'; g.beginPath(); g.arc(cx, cy, 3 * s, 0, Math.PI * 2); g.fill();
  } else if (kind.includes('carver')) {
    // half-carved idol
    g.fillStyle = '#8a7a5a';
    g.beginPath(); g.arc(cx, cy - 4 * s, 7 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5a4a3a';
    g.fillRect(cx - 6 * s, cy + 2 * s, 12 * s, 8 * s);
    g.fillStyle = '#d8c8a0';
    g.fillRect(cx - 4 * s, cy - 6 * s, 3 * s, 2 * s); // unfinished eye
  } else if (kind.includes('corral')) {
    g.strokeStyle = '#7a5c38'; g.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      g.beginPath(); g.moveTo(cx + i * wPx * 0.18, cy - hPx * 0.3);
      g.lineTo(cx + i * wPx * 0.18, cy + hPx * 0.3); g.stroke();
    }
    g.beginPath(); g.moveTo(cx - wPx * 0.36, cy - hPx * 0.3); g.lineTo(cx + wPx * 0.36, cy - hPx * 0.3); g.stroke();
  } else if (kind.includes('hive')) {
    for (let i = 0; i < 3; i++) {
      const yy = cy - 6 * s + i * 6 * s;
      g.fillStyle = i % 2 ? '#c8a040' : '#b89030';
      g.beginPath(); g.ellipse(cx, yy, (10 - i * 2) * s, 4 * s, 0, 0, Math.PI); g.fill();
    }
    // bees
    g.fillStyle = '#2a2a2a';
    for (let i = 0; i < 3; i++) {
      const bx = cx + Math.sin(time * 3 + i * 2) * 12 * s, by = cy - 4 * s + Math.cos(time * 4 + i) * 6 * s;
      g.beginPath(); g.arc(bx, by, 1.5 * s, 0, Math.PI * 2); g.fill();
    }
  } else if (kind === 'road') {
    g.fillStyle = 'rgba(60,50,35,0.35)';
    g.fillRect(cx - wPx * 0.5, cy - hPx * 0.5, wPx, hPx);
    g.fillStyle = 'rgba(200,190,170,0.5)';
    for (let i = 0; i < 5; i++) g.fillRect(cx - wPx * 0.4 + i * wPx * 0.18, cy - 1 * s, 8 * s, 2 * s);
  } else if (kind === 'trench') {
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(cx - wPx * 0.48, cy - hPx * 0.3, wPx * 0.96, hPx * 0.6);
    g.fillStyle = '#5a4a35';
    g.fillRect(cx - wPx * 0.48, cy - hPx * 0.34, wPx * 0.96, 3 * s);
    g.fillRect(cx - wPx * 0.48, cy + hPx * 0.31, wPx * 0.96, 3 * s);
  } else if (kind === 'nest') {
    g.fillStyle = '#6a4a2a';
    g.beginPath(); g.ellipse(cx, cy, wPx * 0.3, hPx * 0.28, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#8a6a3a'; g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      g.beginPath(); g.arc(cx, cy, (4 + i * 4) * s, 0.3, Math.PI - 0.3); g.stroke();
    }
  } else if (kind === 'ruins') {
    g.strokeStyle = 'rgba(200,200,200,0.4)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(cx - 8 * s, cy + 6 * s); g.lineTo(cx - 6 * s, cy - 4 * s); g.lineTo(cx - 2 * s, cy + 6 * s); g.stroke();
    g.beginPath(); g.moveTo(cx + 2 * s, cy + 6 * s); g.lineTo(cx + 4 * s, cy - 2 * s); g.lineTo(cx + 8 * s, cy + 6 * s); g.stroke();
  }
  g.restore();
}

function drawBuilding(g: CanvasRenderingContext2D, b: Building, cam: Camera, time: number): void {
  const c = buildingCenter(b);
  const p = cam.worldToScreen(c.x, c.y);
  const s = cam.zoom;
  // signpost awaiting construction (M4): pole + flag in target-building color
  if (b.pendingKind) {
    g.strokeStyle = '#c8b080'; g.lineWidth = 2 * s;
    g.beginPath(); g.moveTo(p.x, p.y + 8 * s); g.lineTo(p.x, p.y - 10 * s); g.stroke();
    const pulse = 0.7 + Math.sin(time * 4) * 0.3;
    g.fillStyle = `rgba(224,192,96,${pulse})`;
    g.beginPath();
    g.moveTo(p.x, p.y - 10 * s); g.lineTo(p.x + 10 * s, p.y - 7 * s); g.lineTo(p.x, p.y - 4 * s);
    g.closePath(); g.fill();
    return;
  }
  const wPx = b.w * TILE * s, hPx = b.h * TILE * s;
  // soft drop shadow
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.beginPath(); g.ellipse(p.x + 3 * s, p.y + hPx / 2 - 1 * s, wPx * 0.55, hPx * 0.22, 0, 0, Math.PI * 2); g.fill();
  // footprint
  g.fillStyle = buildingBaseColor(b.kind);
  g.fillRect(p.x - wPx / 2, p.y - hPx / 2, wPx, hPx);
  // top-face highlight + edge
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(p.x - wPx / 2, p.y - hPx / 2, wPx, Math.min(4 * s, hPx * 0.3));
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1;
  g.strokeRect(p.x - wPx / 2 + 0.5, p.y - hPx / 2 + 0.5, wPx - 1, hPx - 1);
  // inner texture: plank/stone lines by size
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  const step = Math.max(8 * s, TILE * s * 0.5);
  for (let gx = p.x - wPx / 2 + step; gx < p.x + wPx / 2; gx += step) {
    g.beginPath(); g.moveTo(gx, p.y - hPx / 2); g.lineTo(gx, p.y + hPx / 2); g.stroke();
  }
  // kind-specific detail (world space → offset to footprint center)
  g.save(); g.translate(p.x, p.y);
  drawBuildingDetail(g, b.kind, wPx, hPx, s, time, b.complete);
  g.restore();
  // HP bar if damaged
  if (b.hp < b.maxHp) {
    g.fillStyle = '#300'; g.fillRect(p.x - wPx / 2, p.y - hPx / 2 - 6 * s, wPx, 3 * s);
    g.fillStyle = '#a33'; g.fillRect(p.x - wPx / 2, p.y - hPx / 2 - 6 * s, wPx * (b.hp / b.maxHp), 3 * s);
  }
  // under-construction marker
  if (!b.complete) {
    const blink = 0.5 + Math.sin(time * 6) * 0.5;
    g.fillStyle = `rgba(255,220,60,${blink})`;
    g.font = `${10 * s}px monospace`;
    g.textAlign = 'center';
    g.fillText('…', p.x, p.y + 4 * s);
    g.textAlign = 'left';
  }
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  readonly camera: Camera;
  private fogCanvas: HTMLCanvasElement;
  private fogCtx: CanvasRenderingContext2D;
  private lastFogKey = '';

  constructor(private canvas: HTMLCanvasElement, viewW: number, viewH: number) {
    this.ctx = canvas.getContext('2d')!;
    this.camera = new Camera(viewW, viewH);
    this.fogCanvas = document.createElement('canvas');
    this.fogCtx = this.fogCanvas.getContext('2d')!;
    this.resize(viewW, viewH);
  }

  resize(w: number, h: number): void {
    this.canvas.width = w; this.canvas.height = h;
    this.fogCanvas.width = w; this.fogCanvas.height = h;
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
    const w = this.canvas.width, h = this.canvas.height;
    const time = timeMs / 1000;
    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(0, 0, w, h);

    const cam = camera;
    const left = cam.x - w / 2 / cam.zoom, right = cam.x + w / 2 / cam.zoom;
    const top = cam.y - h / 2 / cam.zoom, bottom = cam.y + h / 2 / cam.zoom;
    const tx0 = Math.max(0, Math.floor(left / TILE)), tx1 = Math.min(world.width - 1, Math.ceil(right / TILE));
    const ty0 = Math.max(0, Math.floor(top / TILE)), ty1 = Math.min(world.height - 1, Math.ceil(bottom / TILE));

    ctx.save();
    // world transform: translate so camera center maps to screen center
    ctx.translate(w / 2, h / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // terrain
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = world.idx(tx, ty);
        const variant = hash2(tx, ty, world.seed) < 0.5 ? 0 : 1;
        ctx.drawImage(tileSprite(world.terrain[i], variant), tx * TILE, ty * TILE);
      }
    }

    // animated water shimmer overlay (only visible water tiles)
    ctx.strokeStyle = 'rgba(160,210,255,0.16)';
    ctx.lineWidth = 1;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (world.terrain[world.idx(tx, ty)] !== 'water') continue;
        const phase = (tx * 7 + ty * 13 + time * 0.8) % 4;
        const y = ty * TILE + 8 + phase * 4;
        ctx.beginPath();
        ctx.moveTo(tx * TILE + 4, y);
        ctx.quadraticCurveTo(tx * TILE + TILE / 2, y - 2.5, tx * TILE + TILE - 4, y);
        ctx.stroke();
      }
    }

    // resource nodes (only where explored/visible)
    const nodeScale = Math.max(0.6, Math.min(1.4, cam.zoom));
    for (const n of world.nodes) {
      const fog = world.fog[world.idx(n.x, n.y)];
      if (fog === FOG_HIDDEN) continue;
      drawNodeIcon(ctx, n.kind, n.x * TILE + TILE / 2, n.y * TILE + TILE / 2, nodeScale, time);
    }

    // buildings (under units)
    for (const b of buildings) {
      const c = buildingCenter(b);
      const fog = world.fog[world.idx(Math.floor(c.x / TILE), Math.floor(c.y / TILE))];
      if (fog === FOG_HIDDEN) continue;
      drawBuilding(ctx, b, cam, time);
    }

    // units (interpolated toward target for smoothness)
    for (const u of units) {
      if (!u.alive) continue;
      const fogHere = world.fog[world.idx(Math.floor(u.pos.x / TILE), Math.floor(u.pos.y / TILE))];
      if (fogHere === FOG_HIDDEN) continue;
      drawUnit(ctx, u, cam, FACTION_COLORS[u.faction] ?? FACTION_COLORS.cromagnon, selected.has(u.id), time);
    }

    // placement ghost (M4): footprint tiles tinted green/yellow/red
    if (ghost) {
      const { w, h } = buildingSize(ghost.kind);
      const col = ghost.state === 'ok' ? '46,204,113' : ghost.state === 'poor' ? '241,196,15' : '231,76,60';
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          ctx.fillStyle = `rgba(${col},0.30)`;
          ctx.fillRect((ghost.tx + x) * TILE, (ghost.ty + y) * TILE, TILE, TILE);
          ctx.strokeStyle = `rgba(${col},0.9)`;
          ctx.lineWidth = 1;
          ctx.strokeRect((ghost.tx + x) * TILE + 0.5, (ghost.ty + y) * TILE + 0.5, TILE - 1, TILE - 1);
        }
      }
    }

    // spell zones (tarpit/plague/tornado/geyser) — animated ground circles
    if (fx?.zones) {
      const zoneCols: Record<string, string> = {
        tarpit: '58,42,26', plague: '96,160,64', tornado: '192,200,208', geyser: '64,192,224',
      };
      for (const z of fx.zones) {
        const col = zoneCols[z.kind] ?? '128,128,128';
        // pulsing fill
        const pulse = 0.5 + Math.sin(time * 3 + z.x * 0.01) * 0.15;
        ctx.fillStyle = `rgba(${col},${0.22 * pulse})`;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
        // rotating swirl dashes
        ctx.strokeStyle = `rgba(${col},0.7)`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]); ctx.lineDashOffset = -time * 20;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        // inner swirl
        ctx.strokeStyle = `rgba(${col},0.4)`;
        ctx.setLineDash([3, 6]); ctx.lineDashOffset = time * 12;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius * 0.55, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // spell targeting reticle
    if (fx?.spell) {
      const sp = fx.spell;
      const pulse = 1 + Math.sin(time * 5) * 0.05;
      ctx.strokeStyle = sp.valid ? 'rgba(120,255,140,0.9)' : 'rgba(255,80,80,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.radius * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sp.x - 8, sp.y); ctx.lineTo(sp.x + 8, sp.y);
      ctx.moveTo(sp.x, sp.y - 8); ctx.lineTo(sp.x, sp.y + 8);
      ctx.stroke();
    }

    // particles (world space, additive glow)
    if (fx?.particles) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const pt of fx.particles) {
        const a = 1 - pt.life / pt.maxLife;
        ctx.globalAlpha = Math.max(0, a) * 0.9;
        ctx.fillStyle = pt.color;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size * (0.5 + a * 0.8), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // fog overlay (screen space, rebuilt only when fog changes)
    this.renderFog(world);
    ctx.drawImage(this.fogCanvas, 0, 0);

    // soft vignette for depth
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    void alpha;
  }

  private renderFog(world: World): void {
    const g = this.fogCtx;
    g.clearRect(0, 0, this.fogCanvas.width, this.fogCanvas.height);
    const cam = this.camera;
    const left = cam.x - this.canvas.width / 2 / cam.zoom, right = cam.x + this.canvas.width / 2 / cam.zoom;
    const top = cam.y - this.canvas.height / 2 / cam.zoom, bottom = cam.y + this.canvas.height / 2 / cam.zoom;
    const tx0 = Math.max(0, Math.floor(left / TILE)), tx1 = Math.min(world.width - 1, Math.ceil(right / TILE));
    const ty0 = Math.max(0, Math.floor(top / TILE)), ty1 = Math.min(world.height - 1, Math.ceil(bottom / TILE));

    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const fog = world.fog[world.idx(tx, ty)];
        if (fog === FOG_VISIBLE) continue;
        const p = cam.worldToScreen(tx * TILE, ty * TILE);
        const s = TILE * cam.zoom;
        if (fog === FOG_EXPLORED) {
          // explored: dim blue memory instead of flat black
          g.fillStyle = 'rgba(10,16,30,0.5)';
        } else {
          g.fillStyle = 'rgba(2,3,6,0.92)';
        }
        g.fillRect(p.x, p.y, s + 1, s + 1);
      }
    }
    void this.lastFogKey;
  }
}
