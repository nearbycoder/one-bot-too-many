# How the engine works

`engine/src` holds one Blood namespace, compiled to `public/engine.wasm`. It has no global state. The host allocates one struct per system and passes them in, and reads their fields directly from WebAssembly memory. `tools/engine.sh` writes the field offsets to `host/abi.ts`, and the host refuses to start if the sizes disagree.

| File           | What it does                                                            |
| -------------- | ----------------------------------------------------------------------- |
| `num.blood`    | Numbers as mantissa and decimal exponent, for populations past 10^300   |
| `land.blood`   | Height, regions, deposits and sites from a seed; terrain tiles; digging |
| `town.blood`   | Plots, streets, placement, construction                                 |
| `nav.blood`    | One flow field per destination, shared by everyone going there          |
| `colony.blood` | The economy: jobs, power, transport, machines, research, replication    |
| `will.blood`   | Directives, events, trade, colonies, the Singularity                    |
| `sky.blood`    | Stations and their neighbours; the star chart, voyages and answers      |
| `swarm.blood`  | Every simulated robot: errands, walking, flying, wear on the ground     |
| `hero.blood`   | The player's body: running, climbing, sliding, grappling, flight        |
| `view.blood`   | Culling, level of detail and the instance buffer                        |

`content/*.mjs` is the only place where buildings, research and so on are listed. `tools/generate.mjs` turns those lists into `tables.blood`.

## One population, three levels

**Up to 3,000 robots** the economy runs on deliveries. A robot walks to a heap, loads, walks to the nearest store and puts the load in the inbox. If it cannot get there, you earn less.

**Above 3,000** income is worked out as robots × load ÷ round trip. The visible robots time each walk. As more robots gather a resource, each delivery contributes less to its rolling average so a burst of short walks cannot outweigh the longer ones still in progress. `tests/physical.mjs` runs the same settlement both ways and requires them to agree within 12 percent. `tests/engine.mjs` checks the moment of crossing over.

**Above the simulation limit** (40,000 by default, 131,072 at most) further robots exist only in the formula. The visible crowd keeps the same mix of jobs as the whole.

Machines, power, storage and research always use the formula, so a long step gives nearly the same answer as many short ones. That is what makes offline progress safe: eight hours away are at most 6,000 large steps of the same function.

## Above the ground

**Stations** sit in up to twelve berths on a closed ring. Each kind likes one other kind and cannot stand another. A station's worth is its level times its contentment, and it pays `4 × log2(1 + worth / 4)` steps of its bonus. The logarithm matters: station levels are bought with the frames that stations help to make, and a straight line there ran away to 10^73 robots in the first test.

**Stars** are a graph. A voyage goes to a dark star next to a lit one. On arrival the ship waits until someone picks one of two answers, for good. Costs double with each star up to the twenty-fifth and rise by 30 percent after that, because by then the colony itself grows more slowly.

**Gates.** Some discoveries wait for a deed as well as a price: ring strength, colonies, stars lit, constellations. They keep both eras from being skipped by one lucky multiplier. `benchmarks/pacing.mjs` plays whole runs, prints how long every era lasts, and reports the longest wait in each for something the player has not seen before.

`game/sky.ts` repeats the seating rules so that the Orbit panel can show what a swap is worth before you pay for it. `tests/engine.mjs sky` holds the two to the same answers.

## The crowd

Robots are plain arrays, updated in one pass. Those further than 140 metres from the player move every fourth step with four times the stride. There are 640 flow fields on a 160 × 160 grid. A field is flooded at most twice per step, starting with whichever is asked for first, and stays in use while it is being replaced. Crowding is one count per two-metre cell, which pushes robots towards emptier ground.

## A frame

1. The host writes player input, then calls `obm_tick` (economy) and `obm_step` (crowd and player).
2. `obm_emit` culls robots, buildings and scenery, sorts them by mesh and level of detail, and writes 32 bytes for each instance.
3. The host copies that to the GPU and makes one indexed draw per mesh and level. Legs, wheels and rotors move in the vertex shader.
4. Two shadow cascades, the mirror, then ground, things, sky, water and particles in one pass, then the air, bloom and tone mapping.

Past the top of the atmosphere, `shaders/orbit.wgsl` draws the planet, system and galaxy in a single full-screen pass from a few numbers about your empire.

## Light and surfaces

There are no texture files. `shaders/bake.wgsl` paints twelve tiling surfaces on the GPU at load: paint, bare metal, rock, soil, paving, rust, grass, ice, water, caustics, plain noise and foliage. Each holds a normal, a roughness and a colour, with smaller copies down to a few pixels. Bumps that vanish in a smaller copy are added to its roughness, so nothing glitters in the distance.

| What                      | How                                                                                                                                                                            | Where                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Procedural noise          | The twelve surfaces, plus wear, dust, stains and puddles placed by noise                                                                                                       | `bake.wgsl`, `things.wgsl`, `ground.wgsl` |
| Normal and roughness maps | Projected from three sides in the object's own space, so they ride along on moving parts                                                                                       | `bumpy` in `common.wgsl`                  |
| Ambient occlusion         | Baked per vertex in the models, and a screen-space pass on top. The main pass writes each pixel's share of skylight to alpha, so only skylight is darkened, never sun or lamps | `enclosed` in `air.wgsl`                  |
| Soft shadows              | The average distance to whatever is in the way sets the width of the blur                                                                                                      | `shadowAt`                                |
| Subsurface scattering     | Leaves, grass, glass, ice and crystals. The shadow map says how many metres the light came through                                                                             | `light`                                   |
| Planar reflection         | The scene again, upside down, at half size. Puddles and paving at home, open water beyond 400 metres. Rough surfaces read blurred copies                                       | `gpu.ts`, `reflection`                    |
| Caustics                  | Two drifting copies of one pattern, the darker of the two at each point, on whatever is under water                                                                            | `caustics`                                |
| Rim light                 | Fresnel, tinted by the sky, stronger with the sun behind                                                                                                                       | `light`                                   |
| Volumetric fog            | A walk from the eye to the surface at half size, asking the shadow map at each step. Mist at dawn, lamplight at night, dust in storms                                          | `gather` in `air.wgsl`                    |
| Bloom                     | Six sizes, only light past white, weighed so a single hot pixel cannot flicker                                                                                                 | `post.wgsl`                               |
| Tone mapping              | ACES filmic, in Stephen Hill's fit                                                                                                                                             | `aces` in `post.wgsl`                     |

Glass, foliage and building sites leave holes, so the GPU has to shade them before it knows their depth. Everything else goes through a second pipeline without holes, nearest first, where hidden pixels cost nothing.

`PRESETS` in `host/gpu.ts` sets the price. Low keeps the surfaces, caustics, bloom and tone mapping and drops shadows, the mirror and the air. A browser with no graphics card behind it starts on Low.

## Blood notes

- Checked arithmetic traps on overflow and bad indices. The fuzz test in `tests/engine.mjs` relies on this. So did we, when one robot in 131,072 stood on the exact border of the map.
- Exported functions cannot be called from Blood, so `exports.blood` is a thin layer.
- Structs of several megabytes overflow the native test stack. Blood's own tests cover the small pieces, and whole-world tests run the WebAssembly under Node.
