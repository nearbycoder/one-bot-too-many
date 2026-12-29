// The heads-up display, and the drawer the panels live in.
import { log10, val, type N } from '../../host/engine.ts';
import { R } from '../../host/abi.ts';
import type { V3 } from '../../host/math.ts';
import { BUILDINGS, ERAS, EVENTS, GOALS, LOGS, MARKS, RESOURCES } from '../content.ts';
import { enough, share, sum, type Away, type Game, type Ui } from '../game.ts';
import { clock, fmt, rate } from '../text.ts';
import { gem, h, icon, Live } from './dom.ts';
import type { Panel } from './bits.ts';
import { PANELS } from './panels.ts';
import { awayCard, pauseMenu, photoBar } from './screens.ts';

export const cost = (g: Game, live: Live, rows: () => [number, N][]) => {
  const box = h('span.cost');
  let was = '';
  live.on(() => {
    const c = rows(),
      key = c.map(([r, n]) => r + fmt(n) + enough(g.e.at('stock', r), n)).join();
    if (key === was) return;
    was = key;
    box.replaceChildren(
      ...c.map(([r, n]) =>
        h(
          'span' + (enough(g.e.at('stock', r), n) ? '' : '.short'),
          { title: RESOURCES[r].name },
          gem(RESOURCES[r].id, RESOURCES[r].color),
          fmt(n),
        ),
      ),
    );
  });
  return box;
};
const SHORT = [
  '',
  'Power is short: everything runs slower. Build solar, wind or a burner.',
  'Machines are waiting for deliveries. Add haulers or belts.',
  'No signal left. Build a Signal Mast.',
  'Shelves are full. Build a Depot, or spend something.',
  'Cradles are waiting for robot parts.',
];
export class Interface implements Ui {
  g: Game;
  root = h('div#ui');
  private live = new Live();
  private panel: { def: Panel; el: HTMLElement; live: Live } | null = null;
  private slot = h('div.drawer');
  private toasts = h('div.toasts', { role: 'status', 'aria-live': 'polite' });
  private banners = h('div.banners');
  private labels = h('div.labels');
  private queue: [string, string, string][] = [];
  private showing = 0;
  private barks: { id: string; el: HTMLElement; at: () => V3 | null; die: number }[] = [];
  private dock = h('nav.dock', { 'aria-label': 'Panels' });
  private stock = h('div.stock');
  private events = h('div.events');
  private hint = h('div.hint');
  private hintWas = '';
  private t = 0;
  private glass = h('div.glass');
  modal: HTMLElement | null = null;
  private rate = { at: 0, pop: 0, v: 0 };
  hidden = false;
  private debugEl = h('pre.debug');
  debug = false;
  private goalEl = h('button.goal', { onclick: () => this.nextStep() });
  private stick = h('div.stick', null, h('i'));
  private last = 'build';
  constructor(g: Game) {
    this.g = g;
    g.ui = this;
    document.body.append(this.root);
    this.layout();
    g.pad.ondevice = () => {
      this.hintWas = '';
      this.buttons();
    };
  }
  private layout() {
    const g = this.g,
      L = this.live,
      e = g.e,
      c = e.colony;
    const count = h('div.count'),
      n = h('b'),
      grow = h('span.grow');
    L.text(n, () => fmt(g.robots(), true));
    L.text(grow, () => {
      const v = this.rate.v,
        l = g.log;
      if (g.capped()) return 'No signal for more';
      if (v <= 0.0001) return l < 0.3 ? 'You, so far' : 'Holding steady';
      const per = Math.pow(10, l) * (Math.exp(v) - 1);
      return `${per < 0.95 ? '+' + fmt(per * 60) + '/min' : '+' + fmt(per) + '/s'} · doubles in ${clock(Math.LN2 / v, true)}`;
    });
    L.cls(grow, 'bad', () => g.capped());
    count.append(h('small', null, 'Robots'), n, grow);
    const cap = h('div.bar.cap');
    L.bar(cap, () => share(e.num('pop'), e.num('cap')));
    cap.title = 'Robots against signal';
    const bottleneck = h('div.neck');
    L.text(bottleneck, () => SHORT[c.short] ?? '');
    L.cls(bottleneck, 'on', () => c.short > 0 && g.log > 0.9);
    const left = h('div.left', null, count, cap, this.stock, bottleneck);
    const chip = h('div.chip');
    L.text(chip, () => `${ERAS[c.era].name} · ${MARKS[c.mark].name.split(' “')[0]}`);
    const power = h('button.power', { title: 'Power', onclick: () => this.open('factory') }, icon('bolt', 16)),
      pb = h('span');
    power.append(pb);
    L.text(pb, () => `${fmt(e.num('used'))} / ${fmt(e.num('made'))} kW`);
    L.cls(power, 'bad', () => c.grid < 0.98);
    L.cls(power, 'off', () => log10(e.num('used')) <= 0 && c.era < 1);
    const right = h(
      'div.right',
      null,
      h(
        'div.row',
        null,
        chip,
        power,
        h('button.round', { title: 'Menu (Esc)', 'aria-label': 'Menu', onclick: () => this.pause() }, icon('gear')),
      ),
      this.goalEl,
      this.events,
    );
    const make = h(
      'button.make',
      { 'aria-label': 'Build a robot' },
      h('span.ring'),
      h('span.face', null, icon('robots', 30)),
      h(
        'span.txt',
        null,
        h('b', null, 'Build a robot'),
        cost(g, L, () => g.cost(2)),
      ),
    );
    make.onpointerdown = (ev) => {
      ev.preventDefault();
      g.sound.start();
      g.pad.press('replicate', true);
    };
    const off = () => g.pad.press('replicate', false);
    make.onpointerup = off;
    make.onpointerleave = off;
    make.onpointercancel = off;
    make.onkeydown = (ev) => {
      if (ev.key === 'Enter') g.replicate();
    };
    L.cls(
      make,
      'ready',
      () =>
        !g.capped() &&
        g.can(
          g.cost(2).map(([r, n]) => [r, r === R.scrap && e.hero.pack[r] > 0 ? minus(n, e.hero.pack[r]) : n]) as [number, N][],
        ),
    );
    L.cls(make, 'capped', () => g.capped());
    const pack = h('div.pack');
    L.text(pack, () => {
      const p = e.hero;
      return p.pack_n > 0.5 ? `Carrying ${Math.floor(p.pack_n)} / ${Math.floor(p.pack_cap)}` : '';
    });
    const tool = h('div.tool');
    L.on(() => {
      const t = g.tool,
        k = t ? t.kind + t.id + t.mode + t.size + g.pad.device : '';
      if (tool.dataset.k === k) return;
      tool.dataset.k = k;
      tool.replaceChildren();
      tool.classList.toggle('on', !!t);
      if (!t) return;
      if (t.kind === 'build') {
        const b = BUILDINGS[t.id];
        tool.append(
          h('b', null, 'Placing ' + b.name),
          h('button', { onclick: () => g.place() }, 'Place here'),
          h(
            'button',
            {
              onclick: () => {
                t.flip = !t.flip;
              },
            },
            icon('turn', 16),
            'Turn',
          ),
          h(
            'button',
            {
              onclick: () => {
                g.tool = null;
              },
            },
            'Done',
          ),
        );
      } else {
        tool.append(
          h('b', null, 'Terrain'),
          ...['Dig', 'Raise', 'Level'].map((q, i) =>
            h(
              'button' + (t.mode === i ? '.on' : ''),
              {
                onclick: () => {
                  t.mode = i;
                },
              },
              q,
            ),
          ),
          ...[4, 8, 14].map((s, i) =>
            h(
              'button' + (t.size === s ? '.on' : ''),
              {
                onclick: () => {
                  t.size = s;
                },
              },
              ['S', 'M', 'L'][i],
            ),
          ),
          h(
            'button',
            {
              onclick: () => {
                g.tool = null;
              },
            },
            'Done',
          ),
        );
      }
    });
    this.root.append(
      this.labels,
      left,
      right,
      h('div.bottom', null, tool, this.hint, pack, make),
      this.dock,
      this.toasts,
      this.banners,
      this.slot,
      this.glass,
      this.stick,
      this.debugEl,
    );
    this.buttons();
  }
  /** What the next goal needs, opened in the right place. */
  private nextStep() {
    const q = GOALS[this.g.meta.goal];
    if (!q) return;
    const [k] = q.need;
    this.open(
      k === 'tech'
        ? 'research'
        : k === 'built'
          ? 'build'
          : k === 'sites'
            ? 'map'
            : k === 'mega'
              ? 'works'
              : k === 'worlds'
                ? 'worlds'
                : k === 'runs'
                  ? 'again'
                  : k === 'berths' || k === 'strength'
                    ? 'orbit'
                    : k === 'lit' || k === 'skies' || k === 'star'
                      ? 'stars'
                      : 'robots',
    );
  }
  private buttons() {
    const g = this.g;
    this.glass.replaceChildren();
    if (g.pad.device !== 'touch') return;
    const b = (a: any, ic: string, label: string, on = true) => {
      if (!on) return null;
      const el = h('button.pad.' + a, { 'aria-label': label }, icon(ic, 26), h('small', null, label));
      el.onpointerdown = (e) => {
        e.preventDefault();
        g.sound.start();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* gone */
        }
        g.pad.press(a, true);
      };
      const up = () => g.pad.press(a, false);
      el.onpointerup = up;
      el.onpointercancel = up;
      return el;
    };
    const list = [
      b('jump', 'up', 'Jump'),
      b('act', 'hand', 'Work'),
      b('sprint', 'bolt', 'Run'),
      b('hook', 'hook', 'Grapple', g.has('grapple')),
      b('fly', 'wing', 'Fly', g.has('flight')),
      b('slide', 'slide', 'Slide', true),
    ].filter(Boolean) as HTMLElement[];
    this.glass.append(...list);
  }
  refresh() {
    this.drawDock();
    this.buttons();
    if (this.panel) this.show(this.panel.def.id, true);
    this.drawGoal();
    this.stock.dataset.k = '';
    if (this.g.picked >= 0 && this.panel?.def.id !== 'build') this.open('build');
    if (this.g.bot >= 0 && this.panel?.def.id !== 'robots') this.open('robots');
  }
  private drawDock() {
    const g = this.g;
    this.dock.replaceChildren(
      ...PANELS.filter((p) => p.when(g)).map((p, i) => {
        const b = h(
          'button',
          {
            title: `${p.name}${i < 9 ? ` (${i + 1})` : ''}`,
            'aria-label': p.name,
            'aria-pressed': String(this.panel?.def.id === p.id),
            onclick: () => this.toggle(p.id),
          },
          icon(p.icon, 22),
          h('small', null, p.name),
        );
        b.dataset.id = p.id;
        if (p.badge) {
          const s = h('i.badge');
          b.append(s);
          this.badges.push([s, p]);
        }
        return b;
      }),
    );
  }
  private badges: [HTMLElement, Panel][] = [];
  private drawGoal() {
    const g = this.g,
      q = GOALS[g.meta.goal];
    this.goalEl.replaceChildren();
    this.goalEl.classList.toggle('off', !q || !g.set.tips);
    if (!q) return;
    const bar = h('i.bar');
    this.goalEl.append(h('small', null, 'Next'), h('b', null, q.title), h('span', null, q.body), bar);
    this.goalBar = bar;
  }
  private goalBar: HTMLElement | null = null;
  toggle(id: string) {
    if (this.panel?.def.id === id) this.close();
    else this.open(id);
  }
  open(id: string) {
    this.g.sound.play('open');
    this.show(id);
  }
  private show(id: string, keep = false) {
    const def = PANELS.find((p) => p.id === id);
    if (!def || !def.when(this.g)) {
      if (keep) this.close();
      return;
    }
    const top = keep ? (this.slot.querySelector('.scroll')?.scrollTop ?? 0) : 0,
      live = new Live();
    this.last = id;
    const body = h('div.scroll'),
      el = h(
        'section.panel.' + id,
        { 'aria-label': def.name },
        h(
          'header',
          null,
          icon(def.icon, 22),
          h('h2', null, def.name),
          h('button.round', { 'aria-label': 'Close', onclick: () => this.close() }, icon('x', 18)),
        ),
        body,
      );
    this.panel = { def, el, live };
    def.draw(this.g, body, live, this);
    this.slot.replaceChildren(el);
    this.slot.classList.add('on');
    document.documentElement.classList.add('drawn');
    body.scrollTop = top;
    for (const b of this.dock.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === id));
    if (!keep && this.g.pad.device === 'pad') (body.querySelector('button') as HTMLElement)?.focus();
  }
  redraw() {
    if (this.panel) this.show(this.panel.def.id, true);
  }
  close() {
    if (!this.panel) return;
    this.g.sound.play('shut');
    this.panel = null;
    this.slot.classList.remove('on');
    this.slot.replaceChildren();
    document.documentElement.classList.remove('drawn');
    this.g.picked = this.g.bot = -1;
    for (const b of this.dock.children) b.setAttribute('aria-pressed', 'false');
  }
  closeAll() {
    this.close();
    this.shut();
  }
  busy() {
    return !!this.modal || !!this.panel;
  }
  show_(el: HTMLElement) {
    this.shut();
    this.modal = el;
    this.root.append(el);
    (el.querySelector('[autofocus],button') as HTMLElement)?.focus({ preventScroll: true });
  }
  shut() {
    this.modal?.remove();
    this.modal = null;
    this.g.paused = false;
    if (this.g.photo) {
      this.g.photo = false;
      document.documentElement.classList.remove('photo');
      this.g.w.hourFix = -1;
      this.g.w.exposure = 1;
      this.g.w.sat = 1.06;
      this.g.w.cam.fov = 1.05;
    }
  }
  pause() {
    if (this.modal) {
      this.shut();
      return;
    }
    this.g.sound.play('open');
    this.g.paused = true;
    this.show_(pauseMenu(this.g, this));
  }
  photo() {
    this.close();
    this.show_(photoBar(this.g, this));
    this.g.photo = true;
    document.documentElement.classList.add('photo');
  }
  report(r: Away) {
    this.show_(awayCard(this.g, this, r));
  }
  key(code: string) {
    const g = this.g;
    if (!g.running) return false;
    if (code === 'Escape') {
      if (this.modal) this.shut();
      else if (g.tool) g.tool = null;
      else if (this.panel) this.close();
      else this.pause();
      return true;
    }
    if (this.modal && !g.photo) return code === 'Space' ? false : false;
    if (code === 'KeyR' && g.tool?.kind === 'build') {
      g.tool.flip = !g.tool.flip;
      return true;
    }
    const n = /^Digit([1-9])$/.exec(code);
    if (n) {
      const p = PANELS.filter((q) => q.when(g))[+n[1] - 1];
      if (p) this.toggle(p.id);
      return true;
    }
    const to: Record<string, string> = { KeyB: 'build', KeyT: 'research', KeyM: 'map', KeyJ: 'journal', KeyN: 'robots' };
    if (to[code]) {
      this.toggle(to[code]);
      return true;
    }
    if (code === 'KeyP') {
      g.photo ? this.shut() : this.photo();
      return true;
    }
    if (code === 'KeyH') {
      this.hidden = !this.hidden;
      document.documentElement.classList.toggle('bare', this.hidden);
      return true;
    }
    if (code === 'KeyV') {
      const c = g.w.cam;
      c.spaceWant = 0;
      c.want = c.want > 46 ? 8.5 : 170;
      c.pitch = c.want > 46 ? 0.75 : 0.32;
      return true;
    }
    if (code === 'Backquote') {
      this.debug = !this.debug;
      this.debugEl.classList.toggle('on', this.debug);
      return true;
    }
    return false;
  }
  /** Gamepad: move between buttons by where they are on screen. */
  menu(hit: string) {
    const g = this.g;
    if (hit === 'menu') {
      this.panel ? this.close() : this.pause();
      return;
    }
    if (hit === 'map') {
      this.toggle(this.last);
      return;
    }
    if (!this.busy()) {
      const id = { up: 'build', left: 'research', right: 'robots', down: 'map' }[hit];
      if (id) this.open(id);
      return;
    }
    const box = this.modal ?? this.slot,
      scroll = box.querySelector('.scroll') ?? box;
    if (hit.startsWith('scroll:')) {
      scroll.scrollTop += +hit.slice(7);
      return;
    }
    if (hit === 'back') {
      this.modal ? this.shut() : this.close();
      return;
    }
    if (hit === 'prev' || hit === 'next') {
      const l = PANELS.filter((p) => p.when(g)),
        i = l.findIndex((p) => p.id === this.panel?.def.id);
      if (this.panel) this.open(l[(i + (hit === 'next' ? 1 : -1) + l.length) % l.length].id);
      return;
    }
    const at = document.activeElement as HTMLElement;
    if (hit === 'ok') {
      at?.click?.();
      return;
    }
    if (at instanceof HTMLInputElement && at.type === 'range' && (hit === 'left' || hit === 'right')) {
      hit === 'left' ? at.stepDown() : at.stepUp();
      at.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const all = [...box.querySelectorAll<HTMLElement>('button:not([disabled]),input,select')].filter((q) => q.offsetParent),
      a = box.contains(at) ? at.getBoundingClientRect() : null;
    if (!a) {
      all[0]?.focus();
      return;
    }
    let best: HTMLElement | null = null,
      score = 1e9;
    const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[hit] ?? [0, 0];
    for (const q of all) {
      if (q === at) continue;
      const r = q.getBoundingClientRect(),
        x = r.x + r.width / 2 - a.x - a.width / 2,
        y = r.y + r.height / 2 - a.y - a.height / 2,
        f = x * dx + y * dy,
        s = Math.abs(x * dy) + Math.abs(y * dx);
      if (f > 4 && f + s * 2.4 < score) {
        score = f + s * 2.4;
        best = q;
      }
    }
    best?.focus();
    best?.scrollIntoView({ block: 'nearest' });
  }
  // ---- messages ------------------------------------------------------------
  toast(text: string, kind = '', ic = '') {
    for (const q of this.toasts.children) if ((q as HTMLElement).dataset.t === text) return;
    const t = h(
      'div.toast' + (kind ? '.' + kind : ''),
      null,
      ic || kind === 'bad'
        ? icon({ event: 'star', map: 'pin', mega: 'works', award: 'star', new: 'plus' }[ic] ?? 'warn', 18)
        : null,
      h('span', null, text),
    );
    t.dataset.t = text;
    this.toasts.prepend(t);
    while (this.toasts.children.length > 3) this.toasts.lastChild!.remove();
    setTimeout(
      () => {
        t.classList.add('out');
        setTimeout(() => t.remove(), 400);
      },
      3200 + text.length * 45,
    );
  }
  banner(title: string, sub: string, kind = '') {
    this.queue.push([title, sub, kind]);
  }
  letter(i: number) {
    this.toast('New log: ' + LOGS[i][0], 'log', 'new');
  }
  bark(id: string, text: string, at: () => V3 | null, name = '') {
    this.barks = this.barks.filter((b) => {
      if (b.id === id) b.el.remove();
      return b.id !== id;
    });
    if (this.barks.length > 4) {
      this.barks.shift()!.el.remove();
    }
    const el = h('div.bark', null, name ? h('b', null, name) : null, text);
    this.labels.append(el);
    this.barks.push({ id, el, at, die: performance.now() + 2200 + text.length * 50 });
  }
  pop(at: V3, text: string, color: string) {
    const p = this.g.w.r.project(at);
    if (!p) return;
    const el = h('div.pop', { style: `left:${p[0]}px;top:${p[1]}px;color:${color}` }, text);
    this.labels.append(el);
    setTimeout(() => el.remove(), 900);
  }
  // ---- every frame ---------------------------------------------------------
  sync(dt: number) {
    const g = this.g,
      now = performance.now();
    if (!g.running) return;
    this.showing -= dt;
    if (this.showing < 0 && this.queue.length) {
      const [t, s, k] = this.queue.shift()!;
      const b = h('div.banner' + (k ? '.' + k : ''), null, h('h1', null, t), h('p', null, s));
      this.banners.replaceChildren(b);
      this.showing = 4.2;
      setTimeout(() => b.remove(), 4600);
    }
    this.barks = this.barks.filter((b) => {
      const at = b.at(),
        p = at && now < b.die && g.w.cam.space === 0 ? g.w.r.project(at) : null;
      if (!p) {
        b.el.remove();
        return false;
      }
      b.el.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) translate(-50%,-100%)`;
      b.el.style.opacity = p[2] > 70 ? '0' : '1';
      return true;
    });
    const s = g.pad.stick;
    this.stick.classList.toggle('on', !!s);
    if (s) {
      this.stick.style.transform = `translate(${s.x}px,${s.y}px)`;
      (this.stick.firstChild as HTMLElement).style.transform = `translate(${s.dx * 46}px,${s.dy * 46}px)`;
    }
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.12;
    const c = g.e.colony,
      l = g.log;
    if (c.time - this.rate.at > 1.2) {
      const d = (Math.log(10) * (Math.max(l, 0) - this.rate.pop)) / (c.time - this.rate.at),
        few = l < 1.3 ? 0.12 : 0.3;
      this.rate.v = this.rate.at ? this.rate.v * (1 - few) + Math.max(0, Math.min(d, 1)) * few : 0;
      this.rate.at = c.time;
      this.rate.pop = Math.max(l, 0);
    }
    if (c.time < this.rate.at) this.rate = { at: 0, pop: Math.max(l, 0), v: 0 };
    this.live.run();
    this.panel?.live.run();
    this.drawStock();
    this.drawEvents();
    this.drawHint();
    if (this.goalBar && GOALS[g.meta.goal])
      this.goalBar.style.setProperty('--v', String(Math.min(1, g.goalShare(GOALS[g.meta.goal].need))));
    for (const [s, p] of this.badges) {
      const v = p.badge!(g);
      s.textContent = v ? (v === true ? '' : String(v)) : '';
      s.classList.toggle('on', !!v);
    }
    if (this.debug) this.drawDebug();
  }
  private rows = new Map<number, { el: HTMLElement; live: Live }>();
  private drawStock() {
    const e = this.g.e,
      c = e.colony,
      show: number[] = [];
    for (let i = 0; i < RESOURCES.length; i++) if (c.total[i * 2] > 0) show.push(i);
    const recent = show.length > 11 ? this.pick(show) : show,
      k = recent.join();
    if (this.stock.dataset.k !== k) {
      this.stock.dataset.k = k;
      this.rows.clear();
      this.stock.replaceChildren(
        ...recent.map((i) => {
          const q = RESOURCES[i],
            L = new Live(),
            a = h('b'),
            r = h('i'),
            el = h(
              'button.res',
              { title: `${q.name}. ${q.note}`, onclick: () => this.open('factory') },
              gem(q.id, q.color, 15),
              h('span', null, q.name),
              a,
              r,
            );
          L.text(a, () => fmt(e.at('stock', i), true));
          L.text(r, () => rate(net(e.at('gain', i), e.at('spend', i))));
          L.cls(el, 'full', () => i !== R.data && share(e.at('stock', i), e.num('store')) > 0.985);
          L.cls(r, 'neg', () => net(e.at('gain', i), e.at('spend', i)) < 0);
          L.bar(el, () => (i === R.data ? 0 : share(e.at('stock', i), e.num('store'))));
          this.rows.set(i, { el, live: L });
          return el;
        }),
      );
    }
    for (const r of this.rows.values()) r.live.run();
  }
  /** Late on there are two dozen resources: show robot parts, Data, and the newest. */
  private pick(show: number[]) {
    const need = new Set(this.g.cost(2).map((q) => q[0]));
    need.add(R.data);
    for (const i of [...show].reverse()) if (need.size < 10) need.add(i);
    return show.filter((i) => need.has(i));
  }
  private evs = '';
  private drawEvents() {
    const g = this.g,
      c = g.e.colony,
      k = [...c.ev_kind].join();
    if (k !== this.evs) {
      this.evs = k;
      this.events.replaceChildren(
        ...[0, 1, 2]
          .filter((i) => c.ev_kind[i] >= 0)
          .map((i) => {
            const v = EVENTS[c.ev_kind[i]],
              b = h(
                'div.event' + (v.good ? '.good' : '.bad'),
                null,
                h('b', null, v.name),
                h('i.bar'),
                !v.good && v.mend ? h('button', { onclick: () => g.mend(i) }, v.mend) : null,
              );
            b.dataset.i = String(i);
            return b;
          }),
      );
    }
    for (const b of this.events.children) {
      const i = +(b as HTMLElement).dataset.i!,
        v = EVENTS[c.ev_kind[i]];
      if (v) (b.querySelector('.bar') as HTMLElement).style.setProperty('--v', String(Math.min(1, c.ev_left[i] / v.seconds)));
    }
  }
  private drawHint() {
    const g = this.g,
      e = g.e,
      c = e.colony,
      H = e.hero,
      d = g.pad.device,
      k = (a: string, b: string, t: string) => (d === 'keys' ? a : d === 'pad' ? b : t);
    let s = '',
      bar = -1;
    if (g.w.cam.space > 0.05) s = g.w.cam.space < 1.3 ? 'Home' : g.w.cam.space < 2.35 ? 'The system' : 'The neighbourhood';
    else if (g.tool)
      s =
        g.tool.kind === 'dig'
          ? k('Hold the mouse button to work. Right-drag to look.', 'Hold X to work', 'Hold Work')
          : k('Click to place, R to turn', 'X to place', 'Tap a spot, then Place here');
    else if (g.w.cam.overhead) s = '';
    else if (H.near_kind === 1) {
      const t = e.town,
        i = H.near_id;
      s = `${k('Hold E', 'Hold X', 'Hold Work')} to help build the ${BUILDINGS[t.kind[i]]?.name ?? ''}`;
      bar = t.prog[i];
    } else if (H.near_kind === 2)
      s = `${k('Hold E', 'Hold X', 'Hold Work')} to dig ${RESOURCES[e.land.dep_res[H.near_id]].name.toLowerCase()} by hand`;
    else if (H.near_kind === 4) {
      const q = c.site[H.near_id];
      s =
        q >= 2
          ? 'Claimed site'
          : c.era >= 3
            ? `${k('E', 'X', 'Work')} to claim this site`
            : 'A site. Claim it in the Autonomous Era';
    } else if (H.near_kind === 3) s = `${k('E', 'X', 'Work')} to inspect ${BUILDINGS[e.town.kind[H.near_id]]?.name ?? ''}`;
    else if (H.picked < 1 && c.time < 60)
      s = k(
        'WASD to walk, drag to look around',
        'Left stick to walk, right stick to look',
        'Drag the left side to walk, the right side to look',
      );
    else if (g.log < 0.1 && H.pack_n >= 10) s = k('Press R to build a robot', 'Press Y to build a robot', 'Tap “Build a robot”');
    if (s !== this.hintWas) {
      this.hintWas = s;
      this.hint.textContent = s;
      this.hint.classList.toggle('on', !!s);
    }
    this.hint.style.setProperty('--v', String(Math.max(0, bar)));
  }
  private drawDebug() {
    const g = this.g,
      r = g.w.r.stats,
      e = g.e,
      s = e.swarm,
      H = e.hero;
    this.debugEl.textContent = `${g.frame.fps.toFixed(0)} fps   sim ${g.frame.sim.toFixed(2)} ms   draw ${g.frame.draw.toFixed(2)} ms   gpu ${r.gpu.toFixed(2)} ms\nrobots simulated ${s.n.toLocaleString()} · on screen ${r.robots.toLocaleString()} · total ${fmt(g.robots())}\ninstances ${r.instances.toLocaleString()} · triangles ${(r.tris / 1e6).toFixed(2)} M · draws ${r.draws} · tiles ${r.tiles}\nflow fields built ${e.nav.built} · trips ${s.trips} · buildings ${e.town.n}/${sum(e.colony.built)}\nhero ${H.x.toFixed(1)} ${H.y.toFixed(1)} ${H.z.toFixed(1)}  mode ${H.mode}  seed ${e.colony.seed}\npower ${(e.colony.grid * 100).toFixed(0)}%  transport ${(e.colony.flow * 100).toFixed(0)}%  crowd ${e.colony.crowd.toFixed(3)}  wasm ${(e.memory.buffer.byteLength / 1048576).toFixed(0)} MB`;
  }
}
const minus = (n: N, v: number): N => {
  const q = val(n) - v;
  if (q <= 0) return [0, 0];
  const e = Math.floor(Math.log10(q));
  return [q / 10 ** e, e];
};
export const net = (a: N, b: N) => {
  const m = Math.max(log10(a), log10(b));
  return m > 300 ? (log10(a) >= log10(b) ? 1e300 : -1e300) : val(a) - val(b);
};
