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
  align-items:center; justify-content:center; background:rgba(8,10,16,.92);
  font:14px/1.6 ui-monospace,Menlo,monospace; color:#dfe6f2; overflow:auto; padding:24px; }
.dow-screen h1 { font:700 34px/1.2 Georgia,serif; color:#f0d8a0; margin:0 0 8px; }
.dow-screen h2 { font:600 20px/1.3 Georgia,serif; color:#e8c88a; margin:0 0 12px; }
.dow-screen .sub { color:#9fb0cc; margin-bottom:20px; max-width:640px; text-align:center; }
.dow-btn { display:block; margin:6px auto; min-width:280px; text-align:center;
  font:14px ui-monospace,Menlo,monospace; color:#dfe6f2; cursor:pointer;
  background:rgba(30,40,60,.9); border:1px solid #4a5a7a; border-radius:6px; padding:9px 18px; }
.dow-btn:hover { background:rgba(50,66,96,.95); border-color:#7a8ab0; }
.dow-btn:disabled { opacity:.4; cursor:default; }
.dow-btn.small { min-width:120px; display:inline-block; margin:3px; padding:6px 12px; font-size:12px; }
.dow-list { width:min(680px,90vw); }
.dow-row { display:flex; justify-content:space-between; align-items:center; gap:12px;
  padding:8px 12px; margin:4px 0; background:rgba(20,28,42,.8); border:1px solid #2a3550;
  border-radius:6px; cursor:pointer; }
.dow-row:hover { background:rgba(38,50,74,.9); border-color:#5a6a96; }
.dow-row .meta { color:#9fb0cc; font-size:12px; }
.dow-row.done::after { content:' ✓'; color:#8fd08f; }
.dow-cols { display:flex; gap:32px; flex-wrap:wrap; justify-content:center; }
.dow-card { width:220px; padding:14px; background:rgba(20,28,42,.85); border:1px solid #3a4a6a;
  border-radius:8px; cursor:pointer; text-align:center; }
.dow-card:hover { border-color:#8aa0d0; background:rgba(34,46,70,.9); }
.dow-card h3 { margin:0 0 6px; color:#f0d8a0; font-size:15px; }
.dow-card .meta { font-size:11px; color:#9fb0cc; }
.dow-stats { font-size:15px; line-height:1.9; margin:14px 0; }
.dow-stats b { color:#f0d8a0; }
.dow-help { max-width:640px; text-align:left; font-size:13px; line-height:1.8; }
.dow-help kbd { background:#1c2434; border:1px solid #3a4a6a; border-radius:3px; padding:0 5px; }
.dow-opt { margin:10px 0; }
.dow-opt label { margin-right:12px; color:#9fb0cc; }
.dow-opt input[type=range] { vertical-align:middle; }
.dow-obj { color:#e8c88a; }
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
