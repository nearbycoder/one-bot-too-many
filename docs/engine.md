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

**Above 3,000** income is worked out as robots × load ÷ round trip. The round trip is not a guess: robots that are still being simulated time every walk, and the formula uses their average. `tests/physical.mjs` runs the same settlement both ways and requires them to agree within 12 percent. `tests/engine.mjs` checks the moment of crossing over.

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
4. Two shadow cascades, ground, things, sky, water, particles, then one post pass.

Past the top of the atmosphere, `shaders/orbit.wgsl` draws the planet, system and galaxy in a single full-screen pass from a few numbers about your empire.

## Blood notes

- Checked arithmetic traps on overflow and bad indices. The fuzz test in `tests/engine.mjs` relies on this. So did we, when one robot in 131,072 stood on the exact border of the map.
- Exported functions cannot be called from Blood, so `exports.blood` is a thin layer.
- Structs of several megabytes overflow the native test stack. Blood's own tests cover the small pieces, and whole-world tests run the WebAssembly under Node.
