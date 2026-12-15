// Full-screen DOM overlays: title, campaign/mission select, briefing,
// victory/defeat, help, options, credits. Kept DOM-only (no canvas) so the
// sim stays headless-testable.

export type ScreenId =
  | 'title' | 'campaign' | 'missions' | 'briefing'
  | 'victory' | 'defeat' | 'help' | 'options' | 'credits' | 'hud';

export interface ScreenHandlers {
  onNewGame: () => void;
  onSkirmish: () => void;
  onContinue: (() => void) | null;
  onCampaign: (id: string) => void;
  onMission: (campaignId: string, missionId: string) => void;
  onStartMission: () => void;
  onEndAction: (action: 'next' | 'retry' | 'campaign' | 'gloat' | 'quit') => void;
  onHelp: () => void;
  onOptions: () => void;
  onCredits: () => void;
  onSave: () => void;
  onLoad: () => void;
}

export interface EndStats {
  won: boolean;
  missionName: string;
  timeSec: number;
  kills: number;
  unitsLost: number;
  eggsDelivered: number;
  casts: Record<string, number>;
  hasNext: boolean;
  canGloat: boolean;
}

export interface MissionButton { campaignId: string; missionId: string; title: string; name: string; done: boolean }

const CSS = `
.dow-screen { position:absolute; inset:0; z-index:30; display:flex; flex-direction:column;
  align-items:center; justify-content:center; overflow:auto; padding:24px; box-sizing:border-box;
  font:600 14px/1.6 'Trebuchet MS','Segoe UI',system-ui,sans-serif; color:#f1e6d0;
  background:
    radial-gradient(ellipse 60% 40% at 50% 108%, rgba(255,150,60,.55), rgba(255,150,60,0) 70%),
    radial-gradient(circle at 78% 18%, rgba(255,240,200,.35) 0 3%, rgba(255,240,200,0) 4%),
    linear-gradient(176deg, rgba(0,0,0,0) 62%, #1d2a1c 62.2%, #142014 100%),
    linear-gradient(170deg, rgba(0,0,0,0) 54%, #2c3a2a 54.2%, #233021 100%),
    linear-gradient(186deg, rgba(0,0,0,0) 48%, #3c4436 48.2%, #2a3228 100%),
    linear-gradient(180deg, #24304a 0%, #6a4a5a 38%, #d0805a 58%, #3a2a22 100%); }
.dow-screen > * { position:relative; }
.dow-screen h1 { font:700 46px/1.15 Georgia,serif; color:#f6d68e; margin:0 0 6px; letter-spacing:.02em;
  text-shadow:0 3px 0 #5a3412, 0 0 28px rgba(0,0,0,.8); text-align:center; }
.dow-screen h2 { font:700 24px/1.3 Georgia,serif; color:#f0c878; margin:0 0 14px; text-shadow:0 2px 0 #3a220c, 0 0 18px rgba(0,0,0,.8); text-align:center; }
.dow-screen .sub { color:#f4e4c4; margin-bottom:18px; max-width:640px; text-align:center; text-shadow:0 1px 3px rgba(0,0,0,.9); }
.dow-btn { display:block; margin:6px auto; min-width:280px; text-align:center; cursor:pointer;
  font:700 15px 'Trebuchet MS','Segoe UI',system-ui,sans-serif; color:#fbefd6; letter-spacing:.03em;
  background:linear-gradient(180deg,#7a5634,#4e3520); border:2px solid #c39a5c; border-radius:10px; padding:9px 18px;
  box-shadow:0 3px 0 #26180c, 0 6px 14px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,230,180,.3);
  text-shadow:0 1px 0 rgba(0,0,0,.6); }
.dow-btn:hover { background:linear-gradient(180deg,#956b40,#634428); border-color:#f6d68e; }
.dow-btn:active { transform:translateY(2px); box-shadow:0 1px 0 #26180c; }
.dow-btn:disabled { opacity:.4; cursor:default; }
.dow-btn.small { min-width:120px; display:inline-block; margin:3px; padding:6px 12px; font-size:13px; }
.dow-list { width:min(680px,90vw); }
.dow-row { display:flex; justify-content:space-between; align-items:center; gap:12px;
  padding:10px 14px; margin:5px 0; cursor:pointer; border-radius:10px;
  background:linear-gradient(180deg,rgba(60,44,28,.92),rgba(36,26,17,.92)); border:2px solid #8a6a3e;
  box-shadow:0 3px 10px rgba(0,0,0,.4); }
.dow-row:hover { border-color:#f6d68e; background:linear-gradient(180deg,rgba(84,62,38,.95),rgba(50,36,23,.95)); }
.dow-row .meta { color:#d8bf92; font-size:12px; }
.dow-row.done::after { content:' ✓'; color:#9fe08f; }
.dow-cols { display:flex; gap:22px; flex-wrap:wrap; justify-content:center; margin-bottom:10px; }
.dow-card { width:220px; padding:16px 14px; cursor:pointer; text-align:center; border-radius:14px;
  background:linear-gradient(180deg,rgba(66,48,30,.95),rgba(36,26,17,.95)); border:2px solid #a47c45;
  box-shadow:0 6px 18px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,230,180,.2); transition:transform .12s; }
.dow-card:hover { border-color:#f6d68e; transform:translateY(-3px); }
.dow-card h3 { margin:0 0 6px; color:#f6d68e; font:700 17px/1.3 Georgia,serif; }
.dow-card .meta { font-size:12px; color:#d8bf92; }
.dow-stats { font-size:16px; line-height:1.9; margin:14px 0; padding:12px 26px; border-radius:12px; text-align:center;
  background:rgba(30,22,15,.85); border:2px solid #a47c45; }
.dow-stats b { color:#f6d68e; }
.dow-help { max-width:640px; text-align:left; font-size:14px; line-height:1.9; padding:16px 22px; border-radius:12px;
  background:rgba(30,22,15,.88); border:2px solid #a47c45; }
.dow-help kbd { background:#3a2a1a; border:1px solid #c39a5c; border-radius:4px; padding:0 6px; color:#f6d68e; }
.dow-opt { margin:10px 0; padding:8px 16px; border-radius:10px; background:rgba(30,22,15,.85); border:1px solid #8a6a3e; }
.dow-opt label { margin-right:12px; color:#f0c878; }
.dow-opt input[type=range] { vertical-align:middle; accent-color:#e0a850; }
.dow-obj { color:#ffd88a; }
#screen-root { position:absolute; inset:0; z-index:30; pointer-events:none; }
#screen-root > * { pointer-events:auto; }
`;

let root: HTMLDivElement | null = null;
let styleEl: HTMLStyleElement | null = null;

function ensureRoot(): HTMLDivElement {
  if (!root) {
    styleEl = document.createElement('style');
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
    root = document.createElement('div');
    root.id = 'screen-root';
    document.getElementById('app')!.appendChild(root);
  }
  return root;
}

function el(html: string): HTMLElement {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d.firstElementChild as HTMLElement;
}

function btn(label: string, fn: () => void, cls = 'dow-btn'): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = cls; b.textContent = label;
  b.onclick = fn;
  return b;
}

export function showScreen(id: ScreenId, data: {
  handlers: ScreenHandlers;
  campaigns?: ReturnType<typeof import('../sim/mission').campaignList>;
  missions?: MissionButton[];
  missionTitle?: string;
  briefing?: { title: string; name: string; objective: string; synopsis: string; playerFaction: string };
  end?: EndStats;
  objectiveLines?: string[];
}): void {
  const r = ensureRoot();
  r.innerHTML = '';
  if (id === 'hud') { r.style.display = 'none'; return; }
  r.style.display = 'block';
  const h = data.handlers;

  switch (id) {
    case 'title': {
      const s = el(`<div class="dow-screen">
        <h1>Hearth Banner Keep</h1>
        <div class="sub">Tribe, magic, and dinosaur warfare.</div>
      </div>`);
      s.appendChild(btn('New Game', h.onNewGame));
      if (h.onContinue) s.appendChild(btn('Continue', h.onContinue));
      s.appendChild(btn('Skirmish', h.onSkirmish));
      s.appendChild(btn('Save Game', h.onSave));
      s.appendChild(btn('Load Game', h.onLoad));
      s.appendChild(btn('Help', h.onHelp));
      s.appendChild(btn('Options', h.onOptions));
      s.appendChild(btn('Credits', h.onCredits));
      r.appendChild(s); break;
    }
    case 'campaign': {
      const s = el(`<div class="dow-screen"><h2>Choose a Campaign</h2></div>`);
      const cols = document.createElement('div'); cols.className = 'dow-cols';
      for (const c of data.campaigns ?? []) {
        const card = el(`<div class="dow-card"><h3>${c.title}</h3>
          <div class="meta">${c.faction} · ${c.difficulty} · ${c.count} missions</div></div>`);
        card.onclick = () => h.onCampaign(c.id);
        cols.appendChild(card);
      }
      s.appendChild(cols);
      s.appendChild(btn('Back', () => showScreen('title', { handlers: h })));
      r.appendChild(s); break;
    }
    case 'missions': {
      const s = el(`<div class="dow-screen"><h2>Select Mission</h2></div>`);
      const list = document.createElement('div'); list.className = 'dow-list';
      for (const m of data.missions ?? []) {
        const row = el(`<div class="dow-row ${m.done ? 'done' : ''}">
          <span>${m.name || m.title}</span><span class="meta">${m.title}</span></div>`);
        row.onclick = () => h.onMission(m.campaignId, m.missionId);
        list.appendChild(row);
      }
      s.appendChild(list);
      s.appendChild(btn('Back', () => showScreen('campaign', { handlers: h, campaigns: data.campaigns })));
      r.appendChild(s); break;
    }
    case 'briefing': {
      const b = data.briefing!;
      const s = el(`<div class="dow-screen">
        <h2>${b.title}</h2><h1>${b.name}</h1>
        <div class="sub"><b>Objective:</b> <span class="dow-obj">${b.objective}</span></div>
        <div class="sub">${b.synopsis}</div>
        ${(data.objectiveLines ?? []).map(l => `<div class="sub dow-obj">• ${l}</div>`).join('')}
      </div>`);
      s.appendChild(btn('Start Mission', h.onStartMission));
      s.appendChild(btn('Back', () => showScreen('missions', { handlers: h, missions: data.missions, campaigns: data.campaigns })));
      r.appendChild(s); break;
    }
    case 'victory': case 'defeat': {
      const e = data.end!;
      const won = e.won;
      const s = el(`<div class="dow-screen">
        <h1 style="color:${won ? '#f0d8a0' : '#d08080'}">${won ? 'You have won!' : 'You have lost!'}</h1>
        <div class="sub">${e.missionName}</div>
        <div class="dow-stats">
          Time: <b>${Math.floor(e.timeSec / 60)}:${String(Math.floor(e.timeSec % 60)).padStart(2, '0')}</b><br/>
          Enemies killed: <b>${e.kills}</b> · Tribesfolk lost: <b>${e.unitsLost}</b><br/>
          Eggs hatched: <b>${e.eggsDelivered}</b> · Spells cast: <b>${Object.keys(e.casts).length}</b>
        </div>
      </div>`);
      if (won) {
        if (e.canGloat) s.appendChild(btn('Gloat (keep playing)', () => h.onEndAction('gloat')));
        if (e.hasNext) s.appendChild(btn('Next Scenario', () => h.onEndAction('next')));
      } else {
        s.appendChild(btn('Retry', () => h.onEndAction('retry')));
      }
      s.appendChild(btn('Campaign Select', () => h.onEndAction('campaign')));
      s.appendChild(btn('Quit to Title', () => h.onEndAction('quit')));
      r.appendChild(s); break;
    }
    case 'help': {
      const s = el(`<div class="dow-screen"><h2>Controls & Help</h2>
        <div class="dow-help">
        <kbd>LMB</kbd> click / drag-box select tribesfolk · <kbd>Shift</kbd>+click adds<br/>
        <kbd>RMB</kbd> move / attack / gather (click a resource node)<br/>
        <kbd>Space</kbd> pause · <kbd>+</kbd>/<kbd>−</kbd> game speed · <kbd>Esc</kbd> cancel/deselect<br/>
        <kbd>WASD</kbd>/<kbd>Arrows</kbd> pan · wheel zoom · middle/right-drag pan<br/><br/>
        <b>Jobs:</b> Gatherer harvests · Builder constructs signposts · Warrior fights ·
        Thinker researches at campfire · Worshipper prays for mana · Parent breeds<br/>
        <b>Magic:</b> build a totem/altar/temple, assign Worshippers, pick a ritual, click a target<br/>
        <b>Breeding:</b> select male+female → Parent → they meet at a hut (needs food)<br/>
        <b>Eggs:</b> Saurians — gatherers carry eggs to nests to hatch dinosaurs
        </div></div>`);
      s.appendChild(btn('Back', () => showScreen('hud', { handlers: h })));
      r.appendChild(s); break;
    }
    case 'options': {
      const s = el(`<div class="dow-screen"><h2>Options</h2></div>`);
      const vol = document.createElement('div'); vol.className = 'dow-opt';
      vol.innerHTML = `<label>Volume</label><input type="range" id="opt-vol" min="0" max="100" value="70">`;
      s.appendChild(vol);
      const spd = document.createElement('div'); spd.className = 'dow-opt';
      spd.innerHTML = `<label>Game speed</label><button class="dow-btn small" id="opt-spd">1x</button>`;
      s.appendChild(spd);
      const fx = document.createElement('div'); fx.className = 'dow-opt';
      fx.innerHTML = `<label>Effects</label><input type="checkbox" id="opt-fx" checked>`;
      s.appendChild(fx);
      s.appendChild(btn('Back', () => showScreen('hud', { handlers: h })));
      r.appendChild(s);
      vol.querySelector('input')!.oninput = (e) => {
        window.dispatchEvent(new CustomEvent('dow:volume', { detail: Number((e.target as HTMLInputElement).value) }));
      };
      const spdBtn = spd.querySelector('button')!;
      spdBtn.onclick = () => {
        window.dispatchEvent(new CustomEvent('dow:speedcycle'));
        spdBtn.textContent = `${(window as any).__dow?.engine?.speed ?? 1}x`;
      };
      fx.querySelector('input')!.onchange = (e) => {
        window.dispatchEvent(new CustomEvent('dow:effects', { detail: (e.target as HTMLInputElement).checked }));
      };
      break;
    }
    case 'credits': {
      const s = el(`<div class="dow-screen"><h2>Credits</h2>
        <div class="sub" style="max-width:560px">
        <b>Hearth Banner Keep</b><br/><br/>
        Inspired by a 1999 strategy game.<br/>
        Art, code, and audio here are new. Unit, building and mission data derive from that game's data files.<br/><br/>
        Not affiliated with its creators, publishers or rights holders.
        </div></div>`);
      s.appendChild(btn('Back', () => showScreen('hud', { handlers: h })));
      r.appendChild(s); break;
    }
  }
}
