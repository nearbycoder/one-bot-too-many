// The renderer. Instances come straight out of Blood memory; nothing here
// knows what a robot is.
import common from '../shaders/common.wgsl?raw';
import groundSrc from '../shaders/ground.wgsl?raw';
import thingsSrc from '../shaders/things.wgsl?raw';
import skySrc from '../shaders/sky.wgsl?raw';
import waterSrc from '../shaders/water.wgsl?raw';
import sparkSrc from '../shaders/spark.wgsl?raw';
import postSrc from '../shaders/post.wgsl?raw';
import orbitSrc from '../shaders/orbit.wgsl?raw';
import bakeSrc from '../shaders/bake.wgsl?raw';
import airSrc from '../shaders/air.wgsl?raw';
import { invert, lookAt, mmul, ortho, perspective, planes, type V3, toLinear, hex, norm, add, mul } from './math.ts';
import type { Engine } from './engine.ts';
import { Terrain } from './terrain.ts';
import { Sparks, SPARK_MAX } from './sparks.ts';
import { RESOURCES } from '../content/economy.mjs';

export interface Quality {
  scale: number;
  msaa: 1 | 4;
  shadow: 0 | 1024 | 2048 | 3072;
  /** Samples per shadow, steps through the air (0 for none), samples of enclosure, size of the mirror (0 for none). */
  taps: number;
  air: number;
  rays: number;
  mirror: number;
  bloom: boolean;
  near: number;
  mid: number;
  reach: number;
  tiles: number;
}
export const PRESETS: Record<string, Quality> = {
  low: {
    scale: 0.75,
    msaa: 1,
    shadow: 0,
    taps: 4,
    air: 0,
    rays: 0,
    mirror: 0,
    bloom: true,
    near: 12,
    mid: 34,
    reach: 420,
    tiles: 2,
  },
  medium: {
    scale: 1,
    msaa: 1,
    shadow: 1024,
    taps: 8,
    air: 10,
    rays: 8,
    mirror: 0.33,
    bloom: true,
    near: 18,
    mid: 52,
    reach: 700,
    tiles: 3,
  },
  high: {
    scale: 1,
    msaa: 4,
    shadow: 2048,
    taps: 14,
    air: 16,
    rays: 12,
    mirror: 0.5,
    bloom: true,
    near: 28,
    mid: 80,
    reach: 1000,
    tiles: 4,
  },
  ultra: {
    scale: 1.25,
    msaa: 4,
    shadow: 3072,
    taps: 24,
    air: 28,
    rays: 18,
    mirror: 0.5,
    bloom: true,
    near: 44,
    mid: 130,
    reach: 1600,
    tiles: 6,
  },
};
export interface Look {
  eye: V3;
  at: V3;
  fov: number;
  time: number;
  hour: number;
  green: number;
  mark: number;
  power: number;
  storm: number;
  focus: V3;
  exposure?: number;
  sat?: number;
  fade?: [number, number, number, number];
  brush?: [number, number, number, number];
  ghostOk?: boolean;
  tint?: V3;
  shadowReach?: number;
  seed?: number;
  /** One mesh on a plain ground, for thumbnails. */
  studio?: { mesh: number; yaw: number; word: number; tint: number; phase?: number; back: V3 };
}
export interface OrbitLook {
  zoom: number;
  yaw: number;
  pitch: number;
  pop: number;
  green: number;
  ring: number;
  basket: number;
  moon: number;
  gate: number;
  tint: V3;
  /** Log population, hue, station colour (0 empty, -1 closed), station level. */
  worlds: [number, number, number, number][];
  /** Lit stars: x, y, colour. */
  stars: [number, number, number][];
  /** Lit lanes: x, y to x, y. */
  lanes: [number, number, number, number][];
  time: number;
  exposure?: number;
  fade?: [number, number, number, number];
}
interface Meta {
  base: number;
  name: string;
  size: number;
  height: number;
  lods: [number, number, number][];
  /** Has glass or foliage, which can be seen through. */
  holes?: boolean;
}

const HDR: GPUTextureFormat = 'rgba16float';
const GLOBALS = 268 * 4;
const PAINT = 0,
  GLASS = 4,
  MATTE = 6,
  LEAF = 7,
  TREES = ['tree_round', 'tree_fern', 'tree_dead'];
const LAYERS = 12,
  GRAIN = 512,
  WATER = -7;

/** True when the browser draws on the processor, with no graphics card behind it. */
export let software = false;
export async function openDevice(): Promise<GPUDevice> {
  const gpu = navigator.gpu;
  if (!gpu) throw Error('no-webgpu');
  const adapter = (await gpu.requestAdapter({ powerPreference: 'high-performance' })) ?? (await gpu.requestAdapter());
  if (!adapter) throw Error('no-adapter');
  software = adapter.info.isFallbackAdapter || /swiftshader|llvmpipe/i.test(adapter.info.architecture + adapter.info.description);
  const want = Math.min(adapter.limits.maxBufferSize, 256 << 20);
  return adapter.requestDevice({
    requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
    requiredLimits: { maxBufferSize: want },
  });
}

export class Renderer {
  device: GPUDevice;
  canvas: HTMLCanvasElement;
  context: GPUCanvasContext;
  format: GPUTextureFormat;
  quality: Quality = PRESETS.high;
  terrain!: Terrain;
  sparks = new Sparks();
  meta: Meta[] = [];
  stats = { instances: 0, robots: 0, tris: 0, draws: 0, tiles: 0, gpu: 0 };
  readonly globals = new Float32Array(GLOBALS / 4);
  viewProj = new Float32Array(16);
  inverse = new Float32Array(16);
  private lookup: (Meta | undefined)[] = [];
  private ubo!: GPUBuffer;
  private uboShadow: GPUBuffer[] = [];
  private verts!: GPUBuffer;
  private index!: GPUBuffer;
  private inst!: GPUBuffer;
  private spark!: GPUBuffer;
  private town!: GPUTexture;
  private shadow!: GPUTexture;
  private shadowViews: GPUTextureView[] = [];
  private depth!: GPUTexture;
  private hdr!: GPUTexture;
  private msaa: GPUTexture | null = null;
  private detail!: GPUTexture;
  private mirror!: GPUTexture;
  private mirrorDepth!: GPUTexture;
  private uboMirror!: GPUBuffer;
  private bindMirror!: GPUBindGroup;
  private tile!: GPUSampler;
  private blank!: GPUTexture;
  private blankShadow!: GPUTexture;
  private zed!: GPUTexture;
  private air: GPUTexture[] = [];
  private shade: GPUTexture[] = [];
  private done!: GPUTexture;
  private bglAir!: GPUBindGroupLayout;
  private airBinds: Record<string, GPUBindGroup> = {};
  private mips: GPUTexture[] = [];
  private bgl!: GPUBindGroupLayout;
  private bind!: GPUBindGroup;
  private bindShadow: GPUBindGroup[] = [];
  private pipes: Record<string, GPURenderPipeline> = {};
  private postPipes: Record<string, GPURenderPipeline> = {};
  private linear!: GPUSampler;
  private compare!: GPUSampler;
  private postU!: GPUBuffer;
  private stepU: GPUBuffer[] = [];
  private orbitU!: GPUBuffer;
  private orbitBind!: GPUBindGroup;
  private query: GPUQuerySet | null = null;
  private queryBuf!: GPUBuffer;
  private queryRead: GPUBuffer | null = null;
  private reading = false;
  private timing = true;
  private mapTick = 0;
  private w = 0;
  private h = 0;
  private lost = false;
  onlost: ((m: string) => void) | null = null;

  constructor(device: GPUDevice, canvas: HTMLCanvasElement) {
    this.device = device;
    this.canvas = canvas;
    this.context = canvas.getContext('webgpu')!;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device, format: this.format, alphaMode: 'opaque' });
    device.lost.then((i) => {
      this.lost = true;
      if (i.reason !== 'destroyed') this.onlost?.(i.message);
    });
  }
  async load(engine: Engine, url: string, progress?: (n: number) => void) {
    const d = this.device;
    const res = await fetch(url);
    if (!res.ok) throw Error(`Could not load ${url}: ${res.status}`);
    const total = Number(res.headers.get('content-length')) || 3.6e6;
    let got = 0;
    const counted = res.body!.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform: (c, q) => {
          got += c.length;
          progress?.(Math.min(1, got / total));
          q.enqueue(c);
        },
      }),
    );
    let raw = new Uint8Array(await new Response(counted).arrayBuffer());
    // Some servers unpack .gz on the way. Look at the bytes, not the name.
    if (raw[0] === 0x1f && raw[1] === 0x8b)
      raw = new Uint8Array(
        await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      );
    const v = new DataView(raw.buffer);
    const hl = v.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + hl)));
    const at = 8 + hl,
      vb = head.vertices * 32,
      ib = head.indices * 4;
    this.verts = d.createBuffer({ size: vb, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.index = d.createBuffer({ size: ib, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    this.meta = head.meshes.map((m: any) => ({ base: m[0], name: m[1], size: m[2], height: m[3], lods: m[4] }));
    const order = new DataView(raw.buffer, at + vb);
    for (const m of this.meta) {
      this.lookup[m.base] = m;
      for (const [first, count, base] of m.lods)
        for (let i = first; i < first + count; i++) {
          const kind = at + (order.getUint32(i * 4, true) + base) * 32 + 21;
          if (raw[kind] === GLASS || raw[kind] === LEAF) m.holes = true;
          // Trunks came out of the modeller as painted steel.
          if (raw[kind] === PAINT && TREES.includes(m.name)) raw[kind] = MATTE;
        }
    }
    d.queue.writeBuffer(this.verts, 0, raw, at, vb);
    d.queue.writeBuffer(this.index, 0, raw, at + vb, ib);
    this.inst = d.createBuffer({ size: engine.room * 32, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.spark = d.createBuffer({ size: SPARK_MAX * 48, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.terrain = new Terrain(d, engine);
    this.town = d.createTexture({
      size: [320, 320],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.ubo = d.createBuffer({ size: GLOBALS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uboShadow = [0, 1].map(() => d.createBuffer({ size: GLOBALS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    this.linear = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      mipmapFilter: 'linear',
    });
    this.tile = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 8,
    });
    this.uboMirror = d.createBuffer({ size: GLOBALS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blank = d.createTexture({ size: [1, 1], format: HDR, usage: GPUTextureUsage.TEXTURE_BINDING });
    // While drawing a shadow layer the shader must not also see it: bind a stand-in.
    this.blankShadow = d.createTexture({
      size: [4, 4, 2],
      format: 'depth32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.compare = d.createSampler({ compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' });
    this.postU = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.stepU = Array.from({ length: 24 }, () =>
      d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    );
    this.orbitU = d.createBuffer({ size: 1920, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    if (d.features.has('timestamp-query')) {
      this.query = d.createQuerySet({ type: 'timestamp', count: 2 });
      this.queryBuf = d.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      this.queryRead = d.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    }
    this.bgl = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 3, buffer: {} },
        { binding: 1, visibility: 2, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
        { binding: 2, visibility: 2, sampler: { type: 'comparison' } },
        { binding: 3, visibility: 2, texture: {} },
        { binding: 4, visibility: 2, sampler: {} },
        { binding: 5, visibility: 2, texture: { viewDimension: '2d-array' } },
        { binding: 6, visibility: 2, sampler: {} },
        { binding: 7, visibility: 2, texture: {} },
      ],
    });
    await Promise.all([this.bake(), this.build()]);
  }
  /** Paint the material library, then every smaller copy of it. */
  private async bake() {
    const d = this.device,
      U = GPUTextureUsage,
      format = 'rgba8unorm',
      levels = Math.log2(GRAIN) - 1;
    this.detail = d.createTexture({
      size: [GRAIN, GRAIN, LAYERS],
      format,
      mipLevelCount: levels,
      usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT,
    });
    const module = d.createShaderModule({ code: bakeSrc, label: 'bake' });
    const pipe = (entryPoint: string) =>
      d.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint, targets: [{ format }] },
      });
    const [paint, half] = await Promise.all([pipe('fs'), pipe('half_')]);
    const enc = d.createCommandEncoder();
    for (let level = 0; level < levels; level++)
      for (let k = 0; k < LAYERS; k++) {
        const view = (l: number) =>
          this.detail.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1, baseMipLevel: l, mipLevelCount: 1 });
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: view(level), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        });
        p.setPipeline(level ? half : paint);
        if (level)
          p.setBindGroup(
            0,
            d.createBindGroup({ layout: half.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(level - 1) }] }),
          );
        p.draw(3, 1, 0, k);
        p.end();
      }
    d.queue.submit([enc.finish()]);
  }
  private changing: Promise<void> = Promise.resolve();
  private rebuilding = 0;
  /** Changes queue up; nothing is drawn while pipelines and targets disagree. */
  setQuality(q: Quality) {
    this.rebuilding++;
    this.changing = this.changing
      .then(async () => {
        const o = this.quality,
          re = q.msaa !== o.msaa || q.shadow !== o.shadow || q.taps !== o.taps || q.air !== o.air || q.rays !== o.rays;
        this.quality = q;
        this.w = 0;
        if (re && this.bgl) await this.build();
      })
      .finally(() => {
        this.rebuilding--;
      });
    return this.changing;
  }

  private async build() {
    const d = this.device,
      q = this.quality;
    const layout = d.createPipelineLayout({ bindGroupLayouts: [this.bgl] });
    const mod = (s: string, label: string) => d.createShaderModule({ code: common + s, label });
    const M = {
      ground: mod(groundSrc, 'ground'),
      things: mod(thingsSrc, 'things'),
      sky: mod(skySrc, 'sky'),
      water: mod(waterSrc, 'water'),
      spark: mod(sparkSrc, 'spark'),
    };
    const groundV: GPUVertexBufferLayout[] = [
      {
        arrayStride: 12,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32' },
          { shaderLocation: 1, offset: 4, format: 'snorm8x4' },
          { shaderLocation: 2, offset: 8, format: 'unorm8x4' },
        ],
      },
      { arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 3, offset: 0, format: 'float32x4' }] },
    ];
    const thingV: GPUVertexBufferLayout[] = [
      {
        arrayStride: 32,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
          { shaderLocation: 2, offset: 16, format: 'unorm8x4' },
          { shaderLocation: 3, offset: 20, format: 'uint8x4' },
          { shaderLocation: 4, offset: 24, format: 'float16x4' },
        ],
      },
      {
        arrayStride: 32,
        stepMode: 'instance',
        attributes: [
          { shaderLocation: 5, offset: 0, format: 'float32x4' },
          { shaderLocation: 6, offset: 16, format: 'float32' },
          { shaderLocation: 7, offset: 20, format: 'unorm8x4' },
          { shaderLocation: 8, offset: 24, format: 'uint32' },
          { shaderLocation: 9, offset: 28, format: 'float32' },
        ],
      },
    ];
    const depth = (write: boolean, cmp: GPUCompareFunction = 'greater-equal'): GPUDepthStencilState => ({
      format: 'depth32float',
      depthWriteEnabled: write,
      depthCompare: cmp,
    });
    const over: GPUBlendState = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      // Alpha is the share of skylight in a pixel. Things drawn over it only take away.
      alpha: { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha' },
    };
    const main = (
      module: GPUShaderModule,
      buffers: GPUVertexBufferLayout[],
      ds: GPUDepthStencilState,
      cull: GPUCullMode,
      blend?: GPUBlendState,
      constants: Record<string, number> = {},
    ): GPURenderPipelineDescriptor => ({
      layout,
      vertex: { module, entryPoint: 'vs', buffers },
      fragment: { module, entryPoint: 'fs', targets: [{ format: HDR, blend }], constants: { TAPS: q.taps, ...constants } },
      primitive: { topology: 'triangle-list', cullMode: cull },
      depthStencil: ds,
      multisample: { count: q.msaa },
    });
    /** The same thing seen in the mirror: one sample, simple light. */
    const flip = (
      module: GPUShaderModule,
      buffers: GPUVertexBufferLayout[],
      ds: GPUDepthStencilState,
      entryPoint = 'fsMirror',
    ): GPURenderPipelineDescriptor => ({
      layout,
      vertex: { module, entryPoint: 'vs', buffers },
      fragment: { module, entryPoint, targets: [{ format: HDR }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: ds,
    });
    const shade = (module: GPUShaderModule, buffers: GPUVertexBufferLayout[]): GPURenderPipelineDescriptor => ({
      layout,
      vertex: { module, entryPoint: 'vsShadow', buffers },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'greater',
        depthBias: -2,
        depthBiasSlopeScale: -2.2,
      },
    });
    const make = async (n: string, p: GPURenderPipelineDescriptor) => {
      this.pipes[n] = await d.createRenderPipelineAsync(p);
    };
    const post = d.createShaderModule({ code: postSrc, label: 'post' });
    const pp = async (n: string, fmt: GPUTextureFormat, blend?: GPUBlendState) => {
      this.postPipes[n] = await d.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module: post, entryPoint: 'vs' },
        fragment: { module: post, entryPoint: n, targets: [{ format: fmt, blend }] },
      });
    };
    const orbit = d.createShaderModule({ code: orbitSrc, label: 'orbit' });
    await Promise.all([
      make('ground', main(M.ground, groundV, depth(true), 'none')),
      make('things', main(M.things, thingV, depth(true), 'none', undefined, { SAMPLES: q.msaa })),
      make('solid', {
        ...main(M.things, thingV, depth(true), 'none'),
        fragment: { module: M.things, entryPoint: 'solid', targets: [{ format: HDR }], constants: { TAPS: q.taps } },
      }),
      make('groundFlip', flip(M.ground, groundV, depth(true))),
      make('thingFlip', flip(M.things, thingV, depth(true))),
      make('skyFlip', flip(M.sky, [], depth(false, 'equal'), 'fs')),
      make('sky', main(M.sky, [], depth(false, 'equal'), 'none')),
      make('water', main(M.water, [], depth(false), 'none', over)),
      make(
        'spark',
        main(
          M.spark,
          [
            {
              arrayStride: 48,
              stepMode: 'instance',
              attributes: [0, 1, 2].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' as const })),
            },
          ],
          depth(false),
          'none',
          over,
        ),
      ),
      make('groundShadow', shade(M.ground, groundV)),
      make('thingShadow', shade(M.things, thingV)),
      make('orbit', {
        layout: 'auto',
        vertex: { module: orbit, entryPoint: 'vs' },
        fragment: { module: orbit, entryPoint: 'fs', targets: [{ format: HDR }] },
      }),
      ...(q.air ? this.airPipes() : []),
      pp('halve', HDR),
      pp('bright', HDR),
      pp('down', HDR),
      pp('up', HDR, { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } }),
      pp('final_', this.format),
    ]);
    this.orbitBind = d.createBindGroup({
      layout: this.pipes.orbit.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: this.orbitU } }],
    });
    this.shadow?.destroy();
    const s = q.shadow || 16;
    this.shadow = d.createTexture({
      size: [s, s, 2],
      format: 'depth32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.shadowViews = [0, 1].map((i) => this.shadow.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
  }
  private airPipes() {
    const d = this.device,
      q = this.quality,
      ms = q.msaa > 1;
    const code = common + airSrc.replace('DEPTH', ms ? 'texture_depth_multisampled_2d' : 'texture_depth_2d');
    const module = d.createShaderModule({ code, label: 'air' });
    this.bglAir = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 2, texture: { sampleType: 'depth', multisampled: ms } },
        ...[1, 2, 3, 4].map((binding) => ({
          binding,
          visibility: 2,
          texture: { sampleType: 'unfilterable-float' as const },
        })),
      ],
    });
    const layout = d.createPipelineLayout({ bindGroupLayouts: [this.bgl, this.bglAir] });
    const make = async (n: string, formats: GPUTextureFormat[]) => {
      this.pipes[n] = await d.createRenderPipelineAsync({
        layout,
        vertex: { module, entryPoint: 'vs' },
        fragment: {
          module,
          entryPoint: n,
          targets: formats.map((format) => ({ format })),
          constants: { STEPS: q.air, RAYS: q.rays },
        },
      });
    };
    return [make('shrink', ['r32float']), make('gather', [HDR, 'r8unorm']), make('smear', [HDR, 'r8unorm']), make('lay', [HDR])];
  }
  /** Bind groups that hold on to textures sized with the window. */
  private binds() {
    const d = this.device;
    const group = (b: GPUBuffer, shadow: GPUTexture, mirror: GPUTexture) =>
      d.createBindGroup({
        layout: this.bgl,
        entries: [
          { binding: 0, resource: { buffer: b } },
          { binding: 1, resource: shadow.createView({ dimension: '2d-array' }) },
          { binding: 2, resource: this.compare },
          { binding: 3, resource: this.town.createView() },
          { binding: 4, resource: this.linear },
          { binding: 5, resource: this.detail.createView({ dimension: '2d-array' }) },
          { binding: 6, resource: this.tile },
          { binding: 7, resource: mirror.createView() },
        ],
      });
    this.bind = group(this.ubo, this.shadow, this.mirror);
    this.bindMirror = group(this.uboMirror, this.shadow, this.blank);
    this.bindShadow = this.uboShadow.map((b) => group(b, this.blankShadow, this.blank));
    if (!this.quality.air) return;
    const air = (z = this.blank, a = this.blank, b = this.blank, scene = this.blank) =>
      d.createBindGroup({
        layout: this.bglAir,
        entries: [this.depth, z, a, b, scene].map((t, binding) => ({ binding, resource: t.createView() })),
      });
    this.airBinds = {
      shrink: air(),
      gather: air(this.zed),
      smear: air(this.zed, this.air[0], this.shade[0]),
      lay: air(this.zed, this.air[1], this.shade[1], this.hdr),
    };
  }

  private resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2) * this.quality.scale;
    const cap = 2560 / Math.max(this.canvas.clientWidth, 1);
    const k = Math.min(dpr, Math.max(cap, 0.5));
    const w = Math.max(2, Math.round(this.canvas.clientWidth * k)),
      h = Math.max(2, Math.round(this.canvas.clientHeight * k));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    const d = this.device,
      U = GPUTextureUsage;
    this.depth?.destroy();
    this.hdr?.destroy();
    this.msaa?.destroy();
    this.mips.forEach((m) => m.destroy());
    for (const t of [this.mirror, this.zed, this.done, ...this.air, ...this.shade]) t?.destroy();
    this.depth = d.createTexture({
      size: [w, h],
      format: 'depth32float',
      sampleCount: this.quality.msaa,
      usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING,
    });
    this.hdr = d.createTexture({ size: [w, h], format: HDR, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING });
    this.msaa =
      this.quality.msaa > 1 ? d.createTexture({ size: [w, h], format: HDR, sampleCount: 4, usage: U.RENDER_ATTACHMENT }) : null;
    this.mips = [];
    for (let i = 1; i <= 6; i++)
      this.mips.push(
        d.createTexture({
          size: [Math.max(1, w >> i), Math.max(1, h >> i)],
          format: HDR,
          usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING,
        }),
      );
    const make = (w: number, h: number, format: GPUTextureFormat, mipLevelCount = 1) =>
      d.createTexture({
        size: [Math.max(1, w), Math.max(1, h)],
        format,
        mipLevelCount,
        usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING,
      });
    const q = this.quality,
      m = q.mirror;
    const sizes = Math.min(5, 1 + Math.floor(Math.log2(Math.max(1, w * m, h * m))));
    this.mirror = m ? make(Math.round(w * m), Math.round(h * m), HDR, sizes) : make(1, 1, HDR);
    this.mirrorDepth?.destroy();
    this.mirrorDepth = make(this.mirror.width, this.mirror.height, 'depth32float');
    const [a, b] = q.air ? [w >> 1, h >> 1] : [1, 1];
    this.zed = make(a, b, 'r32float');
    this.air = [make(a, b, HDR), make(a, b, HDR)];
    this.shade = [make(a, b, 'r8unorm'), make(a, b, 'r8unorm')];
    this.done = q.air ? make(w, h, HDR) : make(1, 1, HDR);
    this.binds();
  }

  /** Sun, sky and fog for an hour of the day. */
  private weather(L: Look) {
    const g = this.globals,
      a = ((L.hour - 6) / 24) * Math.PI * 2;
    const high = Math.sin(a);
    const dayDir = norm([Math.cos(a) * 0.86, Math.max(high, -0.4), 0.46]);
    const night = Math.min(1, Math.max(0, (0.1 - high) / 0.24)),
      dusk = Math.exp(-((high - 0.05) ** 2) / 0.028);
    const dir: V3 = night > 0.62 ? norm([-0.5, 0.72, -0.35]) : norm([dayDir[0], Math.max(dayDir[1], 0.07), dayDir[2]]);
    const strength = night > 0.62 ? ((night - 0.62) / 0.38) * 0.3 : Math.max(0, 1 - night / 0.62);
    const mix3 = (x: number[], y: number[], t: number) => x.map((v, i) => v + (y[i] - v) * t);
    let top = mix3([0.12, 0.27, 0.5], [0.016, 0.028, 0.075], night),
      low = mix3([0.84, 0.64, 0.46], [0.055, 0.066, 0.12], night);
    top = mix3(top, [0.09, 0.27, 0.62], L.green * (1 - night) * 0.8);
    low = mix3(low, [0.6, 0.74, 0.86], L.green * (1 - night) * 0.65);
    top = mix3(top, [0.24, 0.16, 0.24], dusk * 0.6 * (1 - night));
    low = mix3(low, [1.0, 0.42, 0.16], dusk * 0.8 * (1 - night * 0.6));
    if (L.storm > 0) {
      top = mix3(top, [0.2, 0.15, 0.12], L.storm * 0.8);
      low = mix3(low, [0.42, 0.28, 0.18], L.storm * 0.8);
    }
    let sun = night > 0.62 ? [0.72, 0.92, 1.5] : mix3([3.3, 2.7, 2.0], [3.6, 1.45, 0.52], dusk);
    sun = sun.map((v) => v * strength * (1 - L.storm * 0.6));
    g.set([...dir, strength], 68);
    g.set([...sun, 1], 72);
    g.set([...top, 0], 76);
    g.set([...low, 0], 80);
    g.set([...mix3([0.3, 0.2, 0.14], [0.024, 0.027, 0.044], night), 0.00043 * (1 + L.storm * 5) * (1 - L.green * 0.3)], 84);
    g.set([L.green, night, 1, this.quality.shadow ? 1 : 0], 88);
    // Morning hangs low over the ground and burns off by ten. Evenings bring a little back.
    const early = Math.exp(-((L.hour - 6.6) ** 2) / 2.6);
    const mist = 0.0006 + early * 0.0045 + dusk * 0.0016 + night * 0.003 + L.storm * 0.02;
    g.set([L.studio ? 0 : mist, L.studio ? 1 : 0, 0, 0], 256);
    return { dir, night };
  }

  frame(engine: Engine, L: Look, dt: number) {
    if (this.rebuilding) return;
    if (this.lost) return;
    this.resize();
    const d = this.device,
      g = this.globals,
      q = this.quality;
    const vp = mmul(perspective(L.fov, this.w / this.h, 0.12), lookAt(L.eye, L.at));
    this.viewProj = vp;
    this.inverse = invert(vp);
    const { dir, night } = this.weather(L);
    const reach = [Math.max(26, L.shadowReach ?? 34), Math.max(150, (L.shadowReach ?? 34) * 5)];
    const suns = reach.map((r, i) => {
      // Snap to texels, so shadows hold still while the camera moves.
      const mid = L.focus,
        view = lookAt(add(mid as V3, mul(dir, r * 4)), mid as V3, [0, 0, 1]);
      const m = mmul(ortho(r, 0, r * 8), view),
        s = (q.shadow || 1024) / 2;
      m[12] = Math.round(m[12] * s) / s;
      m[13] = Math.round(m[13] * s) / s;
      // Reversed depth here too.
      for (const c of [2, 6, 10, 14]) m[c] = -m[c];
      m[14] += 1;
      return m;
    });
    g.set(vp, 0);
    g.set(this.inverse, 16);
    g.set(suns[0], 32);
    g.set(suns[1], 48);
    g.set([...L.eye, L.time], 64);
    g.set(L.brush ?? [0, 0, 1, L.ghostOk === false ? -1 : 0], 92);
    g.set([this.w, this.h, ...reach], 96);
    g.set([...(L.tint ?? [1, 1, 1]), L.sat ?? 1], 100);
    g.set([L.mark, L.power, L.storm, L.seed ?? 0], 104);
    RESOURCES.forEach((r: any, i: number) => g.set([...toLinear(hex(r.color)), 1], 108 + i * 4));
    const tall = Math.tan(L.fov / 2),
      gaze = norm([L.at[0] - L.eye[0], L.at[1] - L.eye[1], L.at[2] - L.eye[2]]);
    g.set([(tall * this.w) / this.h, tall, 0, 0, ...gaze, 0], 260);
    // One mirror a frame: puddles and paving at home, open water further out.
    const out = Math.max(Math.abs(L.focus[0]), Math.abs(L.focus[2])),
      sea = out > 400,
      level = sea ? WATER : 0;
    let shine = sea ? (out - 400) / 40 : Math.min((400 - out) / 40, (150 - L.eye[1]) / 60);
    if (!q.mirror || L.studio || L.eye[1] < level + 0.1 || (sea && !this.terrain.wet)) shine = 0;
    shine = Math.min(1, Math.max(0, shine));
    const flipped = vp.slice() as typeof vp;
    for (let i = 0; i < 4; i++) {
      flipped[12 + i] += 2 * level * vp[4 + i];
      flipped[4 + i] = -vp[4 + i];
    }
    g.set(flipped, 236);
    g.set([level, shine, 0, sea ? 1 : 0], 252);
    d.queue.writeBuffer(this.ubo, 0, g);
    if (shine) {
      const m = g.slice();
      m.set(flipped, 0);
      m.set(invert(flipped), 16);
      m[65] = 2 * level - L.eye[1];
      d.queue.writeBuffer(this.uboMirror, 0, m);
    }
    for (let i = 0; i < 2; i++) {
      d.queue.writeBuffer(this.uboShadow[i], 0, g);
      d.queue.writeBuffer(this.uboShadow[i], 0, suns[i] as BufferSource);
    }

    const v = engine.view;
    planes(vp, v.plane);
    v.eye_x = L.eye[0];
    v.eye_y = L.eye[1];
    v.eye_z = L.eye[2];
    v.near_lod = q.near;
    v.mid_lod = q.mid;
    v.reach = q.reach;
    v.time = L.time;
    v.dt = dt;
    v.night = night;
    // A mirror shows what stands above the top of the view.
    const top = v.plane.slice(12, 16);
    if (shine) v.plane.set([0, 0, 0, 1e9], 12);
    const n = L.studio ? this.pose(engine, L.studio) : engine.emit();
    if (n) d.queue.writeBuffer(this.inst, 0, engine.out, 0, n * 32);
    v.plane.set(top, 12);
    this.terrain.update(L.eye, v.plane, q.tiles, q.reach > 600 ? 1.7 : 1.3, shine > 0);
    if (this.mapTick++ % 6 === 0)
      d.queue.writeTexture({ texture: this.town }, engine.land.map, { bytesPerRow: 1280 }, [320, 320]);
    this.sparks.step(dt);
    if (this.sparks.count) d.queue.writeBuffer(this.spark, 0, this.sparks.data, 0, this.sparks.count * 12);

    const enc = d.createCommandEncoder();
    let tris = 0,
      draws = 0;
    let last: GPURenderPipeline | null = null;
    const words = new Uint32Array(engine.out.buffer, engine.out.byteOffset, n * 8);
    /** Any building here unfinished, or only a plan? */
    const open = (at: number, count: number) => {
      for (let i = at; i < at + count; i++) {
        const w = words[i * 8 + 6];
        if ((w & 0xc0000000) >>> 0 === 0x40000000 && ((w & 255) !== 255 || w & 0x800000)) return true;
      }
      return false;
    };
    const things = (p: GPURenderPassEncoder, shadow: number, mirror = false) => {
      p.setVertexBuffer(0, this.verts);
      p.setVertexBuffer(1, this.inst);
      p.setIndexBuffer(this.index, 'uint32');
      const main = shadow < 0 && !mirror;
      // Nearest meshes first, so they hide the rest before it is shaded.
      for (let pass = 0; pass < (main ? 3 : 1); pass++)
        for (let i = 0; i < v.draws; i++) {
          const key = v.draw[i * 3],
            mesh = this.lookup[(key / 3) | 0],
            lod = key % 3,
            at = v.draw[i * 3 + 1],
            count = v.draw[i * 3 + 2];
          if (!mesh || (main && lod !== pass)) continue;
          if (lod === 2 && mesh.base < 24 && !main) continue;
          if (main) {
            const pipe = mesh.holes || (mesh.base >= 24 && open(at, count)) ? this.pipes.things : this.pipes.solid;
            if (pipe !== last) p.setPipeline((last = pipe));
          }
          // Shadows and reflections never need the finest mesh.
          const l = mesh.lods[mirror ? Math.min(lod + 1, 2) : shadow >= 0 && lod === 0 ? 1 : lod];
          p.drawIndexed(l[1], count, l[0], l[2], at);
          if (main) {
            tris += (l[1] / 3) * count;
            draws++;
          }
        }
    };
    const land = (p: GPURenderPassEncoder, cull = 1e9) => {
      p.setVertexBuffer(0, this.terrain.verts);
      p.setVertexBuffer(1, this.terrain.info);
      p.setIndexBuffer(this.terrain.index, 'uint16');
      for (const t of this.terrain.draw) {
        if (Math.hypot(t.x + t.size / 2 - L.focus[0], t.z + t.size / 2 - L.focus[2]) > cull + t.size) continue;
        p.drawIndexed(this.terrain.indexCount, 1, 0, t.slot * 1221, t.slot);
        if (cull > 1e8) tris += this.terrain.indexCount / 3;
      }
    };
    const stamp = this.query,
      first = q.shadow ? 0 : shine ? 1 : 2;
    const start = (n: number) =>
      stamp && n === first ? { timestampWrites: { querySet: stamp, beginningOfPassWriteIndex: 0 } } : {};
    if (q.shadow)
      for (let i = 0; i < 2; i++) {
        const p = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: this.shadowViews[i], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
          ...(i ? {} : start(0)),
        });
        p.setBindGroup(0, this.bindShadow[i]);
        if (!L.studio) {
          p.setPipeline(this.pipes.groundShadow);
          land(p, reach[i] * 1.5);
        }
        p.setPipeline(this.pipes.thingShadow);
        things(p, i);
        p.end();
      }
    if (shine) {
      const p = enc.beginRenderPass({
        colorAttachments: [
          {
            view: this.mirror.createView({ baseMipLevel: 0, mipLevelCount: 1 }),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 1],
          },
        ],
        depthStencilAttachment: {
          view: this.mirrorDepth.createView(),
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
        },
        ...start(1),
      });
      p.setBindGroup(0, this.bindMirror);
      p.setPipeline(this.pipes.thingFlip);
      things(p, -1, true);
      p.setPipeline(this.pipes.groundFlip);
      land(p);
      p.setPipeline(this.pipes.skyFlip);
      p.draw(3);
      p.end();
      this.blurMirror(enc);
    }
    const target = this.hdr.createView();
    const p = enc.beginRenderPass({
      colorAttachments: [
        {
          view: this.msaa ? this.msaa.createView() : target,
          resolveTarget: this.msaa ? target : undefined,
          clearValue: L.studio ? [...L.studio.back, 1] : [0, 0, 0, 1],
          loadOp: 'clear',
          storeOp: this.msaa ? 'discard' : 'store',
        },
      ],
      depthStencilAttachment: {
        view: this.depth.createView(),
        depthClearValue: 0,
        depthLoadOp: 'clear',
        depthStoreOp: q.air ? 'store' : 'discard',
      },
      ...start(2),
    });
    p.setBindGroup(0, this.bind);
    things(p, -1);
    if (!L.studio) {
      p.setPipeline(this.pipes.ground);
      land(p);
      p.setPipeline(this.pipes.sky);
      p.draw(3);
      p.setPipeline(this.pipes.water);
      p.draw(6);
    }
    if (this.sparks.count) {
      p.setPipeline(this.pipes.spark);
      p.setVertexBuffer(0, this.spark);
      p.draw(6, this.sparks.count);
    }
    p.end();
    if (q.air) {
      const pass = (n: string, ...to: GPUTexture[]) => {
        const p = enc.beginRenderPass({
          colorAttachments: to.map((t) => ({
            view: t.createView(),
            loadOp: 'clear' as const,
            storeOp: 'store' as const,
            clearValue: [0, 0, 0, 1],
          })),
        });
        p.setPipeline(this.pipes[n]);
        p.setBindGroup(0, this.bind);
        p.setBindGroup(1, this.airBinds[n]);
        p.draw(3);
        p.end();
      };
      pass('shrink', this.zed);
      pass('gather', this.air[0], this.shade[0]);
      pass('smear', this.air[1], this.shade[1]);
      pass('lay', this.done);
    }
    this.timing = true;
    this.post(enc, q.air ? this.done : this.hdr, L.exposure ?? 1, L.sat ?? 1.06, L.time, L.fade);
    if (this.query && this.queryRead && !this.reading) {
      enc.resolveQuerySet(this.query, 0, 2, this.queryBuf, 0);
      enc.copyBufferToBuffer(this.queryBuf, 0, this.queryRead, 0, 16);
    }
    d.queue.submit([enc.finish()]);
    if (this.queryRead && !this.reading) {
      this.reading = true;
      const b = this.queryRead;
      b.mapAsync(1)
        .then(() => {
          const t = new BigUint64Array(b.getMappedRange());
          this.stats.gpu = this.stats.gpu * 0.9 + (Number(t[1] - t[0]) / 1e6) * 0.1;
          b.unmap();
          this.reading = false;
        })
        .catch(() => {});
    }
    Object.assign(this.stats, { instances: n, robots: v.bots_seen, tris, draws, tiles: this.terrain.draw.length });
  }

  private pose(e: Engine, s: NonNullable<Look['studio']>) {
    const f = new Float32Array(8),
      u = new Uint32Array(f.buffer);
    f[3] = 1;
    f[4] = s.yaw;
    u[5] = s.tint;
    u[6] = s.word;
    f[7] = s.phase ?? 0;
    e.out.set(new Uint8Array(f.buffer));
    e.view.draws = 1;
    e.view.draw.set([s.mesh * 3, 0, 1]);
    return 1;
  }

  /** Rough surfaces read smaller copies of the reflection. */
  private blurMirror(enc: GPUCommandEncoder) {
    const d = this.device,
      pipe = this.postPipes.halve;
    for (let i = 1; i < this.mirror.mipLevelCount; i++) {
      const u = this.stepU[12 + i];
      const w = Math.max(1, this.mirror.width >> (i - 1)),
        h = Math.max(1, this.mirror.height >> (i - 1));
      d.queue.writeBuffer(u, 0, new Float32Array([1 / w, 1 / h, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
      const view = (l: number) => this.mirror.createView({ baseMipLevel: l, mipLevelCount: 1 });
      const p = enc.beginRenderPass({
        colorAttachments: [{ view: view(i), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(pipe);
      p.setBindGroup(
        0,
        d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: view(i - 1) },
            { binding: 1, resource: this.linear },
            { binding: 2, resource: { buffer: u } },
          ],
        }),
      );
      p.draw(3);
      p.end();
    }
  }

  private post(
    enc: GPUCommandEncoder,
    scene: GPUTexture,
    exposure: number,
    sat: number,
    time: number,
    fade: [number, number, number, number] = [0, 0, 0, 0],
  ) {
    const d = this.device;
    let u = 0;
    const pass = (name: string, src: GPUTexture, dst: GPUTextureView, load: GPULoadOp, extra?: GPUTexture) => {
      const pipe = this.postPipes[name],
        b = u < this.stepU.length ? this.stepU[u++] : this.postU;
      d.queue.writeBuffer(
        b,
        0,
        new Float32Array([
          1 / src.width,
          1 / src.height,
          this.quality.bloom ? 0.085 : 0,
          exposure,
          sat,
          0.62,
          time % 10,
          this.quality.msaa > 1 ? 0 : 1,
          ...fade,
        ]),
      );
      const entries: GPUBindGroupEntry[] = [
        { binding: 0, resource: src.createView() },
        { binding: 1, resource: this.linear },
        { binding: 2, resource: { buffer: b } },
      ];
      if (extra) entries.push({ binding: 3, resource: extra.createView() });
      const p = enc.beginRenderPass({
        colorAttachments: [{ view: dst, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 1] }],
        ...(name === 'final_' && this.query && this.timing
          ? { timestampWrites: { querySet: this.query, endOfPassWriteIndex: 1 } }
          : {}),
      });
      p.setPipeline(pipe);
      p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
      p.draw(3);
      p.end();
    };
    if (this.quality.bloom) {
      pass('bright', scene, this.mips[0].createView(), 'clear');
      for (let i = 1; i < 6; i++) pass('down', this.mips[i - 1], this.mips[i].createView(), 'clear');
      for (let i = 5; i > 0; i--) pass('up', this.mips[i], this.mips[i - 1].createView(), 'load');
    }
    pass('final_', scene, this.context.getCurrentTexture().createView(), 'clear', this.mips[0]);
  }

  orbit(L: OrbitLook) {
    if (this.rebuilding) return;
    if (this.lost) return;
    this.resize();
    const f = new Float32Array(480);
    f.set([this.w, this.h, L.time, L.zoom, L.yaw, L.pitch, L.pop, L.green, L.ring, L.basket, L.moon, L.gate, ...L.tint, 1]);
    L.worlds.forEach((w, i) => f.set(w, 16 + i * 4));
    f.set([L.stars.length, L.lanes.length], 64);
    L.stars.forEach((q, i) => f.set(q, 68 + i * 4));
    L.lanes.forEach((q, i) => f.set(q, 260 + i * 4));
    this.device.queue.writeBuffer(this.orbitU, 0, f);
    const enc = this.device.createCommandEncoder();
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: this.hdr.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(this.pipes.orbit);
    p.setBindGroup(0, this.orbitBind);
    p.draw(3);
    p.end();
    this.timing = false;
    this.post(enc, this.hdr, L.exposure ?? 1, 1.05, L.time, L.fade);
    this.device.queue.submit([enc.finish()]);
  }
  /** Ray through a pixel, in page coordinates. */
  ray(x: number, y: number): V3 {
    const r = this.canvas.getBoundingClientRect(),
      u = ((x - r.left) / r.width) * 2 - 1,
      v = 1 - ((y - r.top) / r.height) * 2,
      m = this.inverse;
    const at = (z: number) => {
      const o = [0, 1, 2, 3].map((k) => m[k] * u + m[4 + k] * v + m[8 + k] * z + m[12 + k]);
      return [o[0] / o[3], o[1] / o[3], o[2] / o[3]] as V3;
    };
    const a = at(1),
      b = at(0.01);
    return norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  }
  /** World position to page pixels, or null behind the camera. */
  project(p: V3): [number, number, number] | null {
    const m = this.viewProj,
      w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w < 0.1) return null;
    const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
      y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
    return [(x * 0.5 + 0.5) * this.canvas.clientWidth, (0.5 - y * 0.5) * this.canvas.clientHeight, w];
  }
}
