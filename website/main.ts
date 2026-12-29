import './site.css';
import bench from '../benchmarks/results.json';

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;
const story = $('#story'),
  stage = $('.stage'),
  top = $('.top'),
  n = $('#n'),
  unit = $('#unit'),
  canvas = $<HTMLCanvasElement>('#view'),
  poster = $<HTMLImageElement>('#poster');
const steps = [...document.querySelectorAll<HTMLElement>('.steps article')];
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Where the reader is, in steps: 2 means the third step is centred. */
function place() {
  const mid = scrollY + innerHeight / 2,
    c = steps.map((s) => s.offsetTop + story.offsetTop + s.offsetHeight / 2);
  c[0] = innerHeight / 2;
  c[c.length - 1] = story.offsetTop + story.offsetHeight - innerHeight * 0.75;
  for (let i = 0; i < c.length - 1; i++) if (mid < c[i + 1]) return i + Math.max(0, (mid - c[i]) / (c[i + 1] - c[i]));
  return c.length - 1;
}
const chrome = () => {
  const y = scrollY;
  top.classList.toggle('away', y > innerHeight * 0.5);
  top.classList.toggle('solid', y > story.offsetHeight - 90);
};
addEventListener('scroll', chrome, { passive: true });
chrome();

let seen = true;
new IntersectionObserver((e) => {
  seen = e[0].isIntersecting;
}).observe(stage);

// Pictures first. The live view replaces them when it is ready, or never.
let live: Awaited<ReturnType<typeof import('./story.ts').openStory>> | null = null,
  tell: typeof import('./story.ts') | null = null,
  at = 0,
  last = performance.now(),
  pic = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!seen || document.hidden) return;
  const want = place();
  at += (want - at) * (still.matches ? 1 : 1 - Math.exp(-dt * 7));
  if (tell) {
    const l = tell.count(at),
      t = tell.words(l);
    if (n.textContent !== t) {
      n.textContent = t;
      unit.textContent = t === '1' ? 'robot' : 'robots';
    }
  }
  if (live) live.frame(at, Math.max(0.001, dt), still.matches);
  else {
    const p = Math.round(at);
    if (p !== pic) {
      pic = p;
      poster.src = `./site/step${p}.webp`;
    }
  }
}
requestAnimationFrame(frame);
async function wake() {
  tell = await import('./story.ts');
  if (!navigator.gpu) return;
  try {
    live = await tell.openStory(canvas);
    live.frame(at, 0.016, true);
    stage.classList.add('live');
  } catch (x) {
    console.info('Showing pictures instead:', (x as Error).message);
  }
  (window as any).storyReady = true;
}
addEventListener('load', () => setTimeout(wake, 60));

// The game on this page, once asked for.
$('#embed').addEventListener('click', () => {
  const f = document.createElement('iframe');
  f.src = './play/';
  f.title = 'One Bot Too Many';
  f.allow = 'fullscreen; gamepad; autoplay; clipboard-write';
  $('.frame').replaceChildren(f);
  f.addEventListener('load', () => f.focus());
});

$('#bench tbody').append(
  ...bench.rows.map((r) => {
    const tr = document.createElement('tr');
    for (const t of [
      r.population,
      r.simulated.toLocaleString('en-US'),
      r.drawn.toLocaleString('en-US'),
      r.sim.toFixed(2) + ' ms',
      r.gpu.toFixed(2) + ' ms',
    ]) {
      const td = document.createElement('td');
      td.textContent = t;
      tr.append(td);
    }
    return tr;
  }),
);
$('#rig').textContent =
  `Measured on one machine: ${bench.rig}, ${bench.view}. Time per frame; 60 frames a second leaves 16.7 ms. A phone will be slower.`;
