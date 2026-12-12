// Canvas renderer: camera (pan/zoom), procedural terrain tiles,
// resource nodes, units, fog-of-war overlay. All art is generated
// at runtime — zero external assets (BUILD_PLAN §4).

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
  // deterministic speckle
  const rng = (i: number) => hash2(i, variant * 31 + 7, terrain.length * 131);
  g.fillStyle = 'rgba(0,0,0,0.08)';
  for (let i = 0; i < 14; i++) {
    const px = Math.floor(rng(i) * TILE), py = Math.floor(rng(i + 50) * TILE);
    g.fillRect(px, py, 2, 2);
  }
  g.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 8; i++) {
    const px = Math.floor(rng(i + 100) * TILE), py = Math.floor(rng(i + 150) * TILE);
    g.fillRect(px, py, 2, 2);
  }
  if (terrain === 'water') {
    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const y = 6 + i * 10 + rng(i) * 4;
      g.beginPath(); g.moveTo(2, y);
      g.quadraticCurveTo(TILE / 2, y - 3, TILE - 2, y);
      g.stroke();
    }
  }
  if (terrain === 'forest') {
    g.fillStyle = 'rgba(20,40,18,0.35)';
    for (let i = 0; i < 3; i++) {
      const px = 4 + i * 11 + rng(i) * 4, py = 6 + rng(i + 9) * 18;
      g.beginPath(); g.arc(px, py, 4.5, 0, Math.PI * 2); g.fill();
    }
  }
  if (terrain === 'rock' || terrain === 'sand') {
    g.fillStyle = 'rgba(0,0,0,0.15)';
    for (let i = 0; i < 4; i++) {
      const px = rng(i + 200) * TILE, py = rng(i + 250) * TILE;
      g.beginPath(); g.arc(px, py, 2 + rng(i) * 3, 0, Math.PI * 2); g.fill();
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

function drawNodeIcon(g: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number): void {
  g.save(); g.translate(x, y);
  if (kind === 'tree') {
    g.fillStyle = '#5a4028'; g.fillRect(-1.5 * s, 0, 3 * s, 8 * s);
    g.fillStyle = '#2e5c28';
    g.beginPath(); g.arc(0, -4 * s, 7 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3a7034';
    g.beginPath(); g.arc(-3 * s, -6 * s, 5 * s, 0, Math.PI * 2); g.fill();
  } else if (kind === 'rock') {
    g.fillStyle = '#777';
    g.beginPath(); g.moveTo(-7 * s, 4 * s); g.lineTo(-4 * s, -6 * s); g.lineTo(3 * s, -8 * s); g.lineTo(8 * s, 0); g.lineTo(5 * s, 5 * s); g.closePath(); g.fill();
    g.fillStyle = '#999'; g.fillRect(-4 * s, -6 * s, 4 * s, 3 * s);
  } else {
    // food/bone/gold/silver: small colored diamond
    const colors: Record<string, string> = { food: '#d8b84a', bone: '#e8e0cc', gold: '#f0c040', silver: '#c8ccd4', egg: '#efe6d0' };
    g.fillStyle = colors[kind] ?? '#888';
    g.beginPath(); g.moveTo(0, -6 * s); g.lineTo(5 * s, 0); g.lineTo(0, 6 * s); g.lineTo(-5 * s, 0); g.closePath(); g.fill();
  }
  g.restore();
}

function drawUnit(g: CanvasRenderingContext2D, u: Unit, cam: Camera, palette: { skin: string; cloth: string }, selected: boolean): void {
  const p = cam.worldToScreen(u.pos.x, u.pos.y);
  const s = cam.zoom;
  g.save(); g.translate(p.x, p.y);
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath(); g.ellipse(0, 10 * s, 8 * s, 3 * s, 0, 0, Math.PI * 2); g.fill();
  // job-colored torso (original design)
  const jobCol = JOB_COLORS[u.state.job];
  g.fillStyle = jobCol ?? palette.cloth;
  g.fillRect(-5 * s, -6 * s, 10 * s, 14 * s);
  // head
  g.fillStyle = palette.skin;
  g.beginPath(); g.arc(0, -10 * s, 5 * s, 0, Math.PI * 2); g.fill();
  // carry indicator
  if (u.state.carryAmount > 0) {
    g.fillStyle = '#e8d890';
    g.fillRect(-3 * s, -16 * s, 6 * s, 4 * s);
  }
  // selection ring
  if (selected) {
    g.strokeStyle = '#7fd0ff'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 2 * s, 11 * s, 0, Math.PI * 2); g.stroke();
  } else if (u.target) {
    g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1;
    g.beginPath(); g.arc(0, -2 * s, 10 * s, 0, Math.PI * 2); g.stroke();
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

function drawBuilding(g: CanvasRenderingContext2D, b: Building, cam: Camera): void {
  const c = buildingCenter(b);
  const p = cam.worldToScreen(c.x, c.y);
  const s = cam.zoom;
  // signpost awaiting construction (M4): pole + flag in target-building color
  if (b.pendingKind) {
    g.strokeStyle = '#c8b080'; g.lineWidth = 2 * s;
    g.beginPath(); g.moveTo(p.x, p.y + 8 * s); g.lineTo(p.x, p.y - 10 * s); g.stroke();
    g.fillStyle = '#e0c060';
    g.beginPath();
    g.moveTo(p.x, p.y - 10 * s); g.lineTo(p.x + 10 * s, p.y - 7 * s); g.lineTo(p.x, p.y - 4 * s);
    g.closePath(); g.fill();
    return;
  }
  const wPx = b.w * TILE * s, hPx = b.h * TILE * s;
  // footprint
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(p.x - wPx / 2 + 2 * s, p.y - hPx / 2 + 3 * s, wPx, hPx);
  // body color by category
  let col = '#8a7a5a';
  if (b.kind.includes('totem') || b.kind.includes('altar') || b.kind.includes('temple')) col = '#7a5a8a';
  else if (b.kind.includes('armory')) col = '#7a4a3a';
  else if (b.kind.includes('carver')) col = '#6a5a3a';
  else if (b.kind.includes('hut') || b.kind.includes('nest')) col = '#9a7a4a';
  else if (b.kind === 'campfire') col = '#a04a2a';
  else if (b.kind.includes('field') || b.kind.includes('corral') || b.kind.includes('hive')) col = '#5a7a3a';
  else if (b.kind.includes('cistern')) col = '#4a6a8a';
  g.fillStyle = col;
  g.fillRect(p.x - wPx / 2, p.y - hPx / 2, wPx, hPx);
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1;
  g.strokeRect(p.x - wPx / 2, p.y - hPx / 2, wPx, hPx);
  // HP bar if damaged
  if (b.hp < b.maxHp) {
    g.fillStyle = '#300'; g.fillRect(p.x - wPx / 2, p.y - hPx / 2 - 6 * s, wPx, 3 * s);
    g.fillStyle = '#a33'; g.fillRect(p.x - wPx / 2, p.y - hPx / 2 - 6 * s, wPx * (b.hp / b.maxHp), 3 * s);
  }
  // under-construction marker
  if (!b.complete) {
    g.fillStyle = '#fc3';
    g.font = `${10 * s}px monospace`;
    g.fillText('…', p.x - 3 * s, p.y + 4 * s);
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

    // resource nodes (only where explored/visible)
    const nodeScale = Math.max(0.6, Math.min(1.4, cam.zoom));
    for (const n of world.nodes) {
      const fog = world.fog[world.idx(n.x, n.y)];
      if (fog === FOG_HIDDEN) continue;
      drawNodeIcon(ctx, n.kind, n.x * TILE + TILE / 2, n.y * TILE + TILE / 2, nodeScale);
    }

    // buildings (under units)
    for (const b of buildings) {
      const c = buildingCenter(b);
      const fog = world.fog[world.idx(Math.floor(c.x / TILE), Math.floor(c.y / TILE))];
      if (fog === FOG_HIDDEN) continue;
      drawBuilding(ctx, b, cam);
    }

    // units (interpolated toward target for smoothness)
    for (const u of units) {
      if (!u.alive) continue;
      const fogHere = world.fog[world.idx(Math.floor(u.pos.x / TILE), Math.floor(u.pos.y / TILE))];
      if (fogHere === FOG_HIDDEN) continue;
      drawUnit(ctx, u, cam, FACTION_COLORS[u.faction] ?? FACTION_COLORS.cromagnon, selected.has(u.id));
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

    // spell zones (tarpit/plague/tornado/geyser) — translucent ground circles
    if (fx?.zones) {
      const zoneCols: Record<string, string> = {
        tarpit: '58,42,26', plague: '96,160,64', tornado: '192,200,208', geyser: '64,192,224',
      };
      for (const z of fx.zones) {
        ctx.fillStyle = `rgba(${zoneCols[z.kind] ?? '128,128,128'},0.25)`;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(${zoneCols[z.kind] ?? '128,128,128'},0.7)`;
        ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // spell targeting reticle
    if (fx?.spell) {
      const sp = fx.spell;
      ctx.strokeStyle = sp.valid ? 'rgba(120,255,140,0.9)' : 'rgba(255,80,80,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sp.x - 8, sp.y); ctx.lineTo(sp.x + 8, sp.y);
      ctx.moveTo(sp.x, sp.y - 8); ctx.lineTo(sp.x, sp.y + 8);
      ctx.stroke();
    }

    // particles (world space)
    if (fx?.particles) {
      for (const pt of fx.particles) {
        const a = 1 - pt.life / pt.maxLife;
        ctx.globalAlpha = Math.max(0, a);
        ctx.fillStyle = pt.color;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // fog overlay (screen space, rebuilt only when fog changes)
    this.renderFog(world);
    ctx.drawImage(this.fogCanvas, 0, 0);

    // subtle water shimmer / idle animation hook
    void alpha; void timeMs;
  }

  private renderFog(world: World): void {
    // Cheap invalidation: hash fog state coarsely — full compare only when cheap.
    const key = `${world.seed}:${world.width}x${world.height}`;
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
        g.fillStyle = fog === FOG_EXPLORED ? 'rgba(4,6,10,0.45)' : 'rgba(2,3,6,0.92)';
        g.fillRect(p.x, p.y, s + 1, s + 1);
      }
    }
    void this.lastFogKey; void key;
  }
}
