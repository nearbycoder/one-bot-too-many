// Keyboard, mouse, gamepad and touch, reduced to one set of intentions.
export interface Pad {
  x: number;
  y: number;
  id: string;
}
type Act = 'jump' | 'act' | 'replicate' | 'slide' | 'fly' | 'hook' | 'sprint';
export const KEYS: Record<string, Act> = {
  Space: 'jump',
  KeyE: 'act',
  KeyR: 'replicate',
  KeyC: 'slide',
  ControlLeft: 'slide',
  KeyF: 'fly',
  KeyQ: 'hook',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
};
export class Controls {
  mx = 0;
  my = 0;
  held = new Set<string>();
  hit = new Set<Act>();
  lx = 0;
  ly = 0;
  wheel = 0;
  device: 'keys' | 'pad' | 'touch' = 'keys';
  taps: { x: number; y: number; right: boolean }[] = [];
  pointer = { x: innerWidth / 2, y: innerHeight / 2, over: false, down: false };
  stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  touchHeld = new Set<Act>();
  menuHit: string[] = [];
  /** With a tool in hand the left button works and the right one looks. */
  tool = false;
  using = false;
  lock = false;
  busy = () => false;
  onkey: (code: string, e: KeyboardEvent) => boolean = () => false;
  ondevice = () => {};
  private fingers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; far: number }>();
  private pinch = 0;
  private pad: boolean[] = [];
  padHeld = new Set<string>();
  private repeat = 0;
  constructor(el: HTMLElement) {
    if (matchMedia('(pointer: coarse)').matches) this.use('touch');
    addEventListener('keydown', (e) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      this.use('keys');
      if (this.onkey(e.code, e)) {
        e.preventDefault();
        return;
      }
      if (e.metaKey || e.altKey || (e.ctrlKey && e.code !== 'ControlLeft')) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat && KEYS[e.code]) this.hit.add(KEYS[e.code]);
      this.held.add(e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.wheel += Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.33 : 0.01))) * 0.16;
      },
      { passive: false },
    );
    el.addEventListener('pointerdown', (e) => {
      (document.activeElement as HTMLElement)?.blur?.();
      this.use(e.pointerType === 'touch' ? 'touch' : 'keys');
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* already gone */
      }
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.38 && !this.stick) {
        this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        return;
      }
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), far: 0 });
      this.pointer.down = true;
      if (this.tool && e.pointerType === 'mouse' && e.button === 0) {
        this.using = true;
        return;
      }
      if (this.lock && e.pointerType === 'mouse' && document.pointerLockElement !== el && !this.busy()) el.requestPointerLock?.();
    });
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') {
        this.pointer.x = e.clientX;
        this.pointer.y = e.clientY;
        this.pointer.over = e.target === el;
      }
      if (this.stick?.id === e.pointerId) {
        const dx = e.clientX - this.stick.x,
          dy = e.clientY - this.stick.y,
          m = Math.hypot(dx, dy),
          k = m > 56 ? 56 / m : 1;
        this.stick.dx = (dx * k) / 56;
        this.stick.dy = (dy * k) / 56;
        return;
      }
      if (document.pointerLockElement === el) {
        this.lx += e.movementX * 0.0026;
        this.ly += e.movementY * 0.0026;
        return;
      }
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      const dx = e.clientX - f.x,
        dy = e.clientY - f.y;
      f.x = e.clientX;
      f.y = e.clientY;
      f.far = Math.max(f.far, Math.hypot(f.x - f.sx, f.y - f.sy));
      if (this.fingers.size === 2) {
        const [a, b] = [...this.fingers.values()],
          d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.wheel += Math.log(this.pinch / Math.max(20, d)) * 1.3;
        this.pinch = d;
        this.lx += dx * 0.002;
        this.ly += dy * 0.002;
        return;
      }
      if (f.far > 5 && !this.using) {
        this.lx += dx * 0.0052;
        this.ly += dy * 0.0046;
      }
    };
    addEventListener('pointermove', move);
    const up = (e: PointerEvent) => {
      if (this.stick?.id === e.pointerId) {
        this.stick = null;
        return;
      }
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      this.fingers.delete(e.pointerId);
      this.pinch = 0;
      if (!this.fingers.size) this.pointer.down = this.using = false;
      if (e.type === 'pointerup' && f.far < 7 && performance.now() - f.t < 450) {
        const l = document.pointerLockElement === el;
        this.taps.push({ x: l ? innerWidth / 2 : e.clientX, y: l ? innerHeight / 2 : e.clientY, right: e.button === 2 });
      }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  private use(d: 'keys' | 'pad' | 'touch') {
    if (this.device !== d) {
      this.device = d;
      document.documentElement.dataset.device = d;
      this.ondevice();
    }
  }
  clear() {
    this.held.clear();
    this.stick = null;
    this.touchHeld.clear();
    this.fingers.clear();
    this.pointer.down = this.using = false;
  }
  is(a: Act) {
    if (this.touchHeld.has(a) || this.padHeld.has(a)) return true;
    for (const k in KEYS) if (KEYS[k] === a && this.held.has(k)) return true;
    return false;
  }
  take(a: Act) {
    return this.hit.delete(a);
  }
  /** Buttons on glass. */
  press(a: Act, on: boolean) {
    if (on) {
      this.touchHeld.add(a);
      this.hit.add(a);
    } else this.touchHeld.delete(a);
  }
  poll(dt: number) {
    const k = this.held;
    let x = +(k.has('KeyD') || k.has('ArrowRight')) - +(k.has('KeyA') || k.has('ArrowLeft')),
      y = +(k.has('KeyW') || k.has('ArrowUp')) - +(k.has('KeyS') || k.has('ArrowDown'));
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    if (this.stick) {
      x = this.stick.dx;
      y = -this.stick.dy;
      if (Math.hypot(x, y) < 0.12) x = y = 0;
    }
    this.padHeld.clear();
    const g = navigator.getGamepads?.().find((p) => p && p.connected && p.mapping === 'standard');
    if (g) {
      const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84),
        b = g.buttons.map((q) => q.pressed || q.value > 0.5),
        ax = g.axes.map(dz),
        menu = this.busy();
      if (b.some(Boolean) || ax.some((v) => Math.abs(v) > 0.3)) this.use('pad');
      if (!menu) {
        if (ax[0] || ax[1]) {
          x = ax[0];
          y = -ax[1];
        }
        this.lx += ax[2] * Math.abs(ax[2]) * 3.1 * dt;
        this.ly += ax[3] * Math.abs(ax[3]) * 2.2 * dt;
        this.wheel += (g.buttons[6].value - g.buttons[7].value) * 1.6 * dt;
      } else if (Math.abs(ax[3]) > 0.2) this.menuHit.push('scroll:' + (ax[3] * 1100 * dt).toFixed(1));
      const edge = (i: number) => b[i] && !this.pad[i];
      const on = (i: number, a: Act) => {
        if (b[i]) this.padHeld.add(a);
        if (edge(i)) this.hit.add(a);
      };
      if (!menu) {
        on(0, 'jump');
        on(2, 'act');
        on(3, 'replicate');
        on(1, 'slide');
        on(4, 'fly');
        on(5, 'hook');
        on(10, 'sprint');
      }
      this.repeat -= dt;
      const nav: [number, string][] = [
        [12, 'up'],
        [13, 'down'],
        [14, 'left'],
        [15, 'right'],
      ];
      for (const [i, n] of nav)
        if (edge(i) || (b[i] && this.repeat < 0)) {
          this.menuHit.push(n);
          this.repeat = edge(i) ? 0.38 : 0.1;
        }
      if (menu) {
        const s: [number, string][] = [
          [0, 'ok'],
          [1, 'back'],
          [4, 'prev'],
          [5, 'next'],
        ];
        for (const [i, n] of s) if (edge(i)) this.menuHit.push(n);
      }
      if (edge(9)) this.menuHit.push('menu');
      if (edge(8)) this.menuHit.push('map');
      this.pad = b;
    }
    this.mx = x;
    this.my = y;
  }
  look() {
    const r = [this.lx, this.ly, this.wheel];
    this.lx = this.ly = this.wheel = 0;
    return r;
  }
  rumble(a: number, ms: number) {
    if (this.device !== 'pad') return;
    const g = navigator.getGamepads?.().find((p) => p?.connected) as any;
    g?.vibrationActuator
      ?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: a, weakMagnitude: a * 0.7 })
      .catch(() => {});
  }
}
