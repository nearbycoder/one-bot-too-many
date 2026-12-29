# One Bot Too Many

You are one small robot in a very large scrapyard. You can build another one. That is the whole problem.

**[Play it in your browser](https://nearbycoder.github.io/one-bot-too-many/play/)** or [look at the site](https://nearbycoder.github.io/one-bot-too-many/) first. It is free, there is nothing to install, and saves stay on your device.

![Thousands of robots at work in a settlement of masts, smelters and solar fields](public/site/city.webp)

One Bot Too Many is a 3D incremental automation game. You walk around picking up scrap, build a robot, and it picks up scrap too. A few minutes later there are hundreds of them hauling ore between machines you placed. After that come cities, megastructures, a ring of space stations that argue about where they sit, a chart of dark stars to light, and numbers with silly names. You can walk through all of it, follow any robot home, or become it.

The simulation is written in [Blood](https://blood-lang.org/) and runs as one 290 KB WebAssembly file. The models are built from code with [Bloodshot](https://github.com/anomalyco/bloodshot). The renderer is hand-written WebGPU.

## What you need

A browser with WebGPU: current Chrome or Edge, Safari 26, or Firefox on Windows and Apple silicon. Without WebGPU the site shows pictures and the game tells you why it cannot start.

It has been tested by script in Chromium on Linux with an AMD Radeon 8060S, and with software rendering. Touch layouts and gamepad input are tested through browser emulation, not on real phones or pads. Safari and Firefox have not been tested yet.

## Controls

|                                      | Keyboard and mouse | Gamepad                | Touch                   |
| ------------------------------------ | ------------------ | ---------------------- | ----------------------- |
| Walk, look                           | WASD, drag         | Sticks                 | Left thumb, right thumb |
| Zoom, as far as the galaxy           | Wheel              | Triggers               | Pinch                   |
| Run, jump, slide                     | Shift, Space, C    | Left stick press, A, B | Buttons                 |
| Work, dig, inspect                   | E                  | X                      | Work                    |
| Build a robot                        | R                  | Y                      | The big button          |
| Grapple, fly                         | Q, F               | RB, LB                 | Buttons, once learned   |
| View from above                      | V                  | Triggers               | Pinch                   |
| Panels                               | 1 to 9             | D-pad and View         | Buttons                 |
| Photo, hide interface, frame timings | P, H, `            |                        | Menu                    |

## Run it yourself

```sh
npm ci
npm run dev        # http://localhost:5177
```

The built engine and models are in the repository, so this needs only Node 24 or newer. To change them:

```sh
npm run setup      # pinned Blood compiler and WASI SDK, into .tools/
npm run engine     # engine/src and content/ to public/engine.wasm
npm run setup -- --all && npm run assets   # Bloodshot models
```

## How it fits together

```
engine/      The simulation, in Blood: planet, economy, path finding, crowd, player, culling
content/     Buildings, research, roles, story. Turned into tables for the engine
bloodshot/   Model sources
host/        TypeScript around the engine: bindings, renderer, terrain, particles
shaders/     WGSL
game/        The game: loop, camera, input, saves, sound, interface
website/     The site. Its scrolling scene is the real engine playing a saved settlement
benchmarks/  Crowd speed, frame cost, pacing
tests/       Rules, saves, a fuzz test, a play-through with real key presses
tools/       Building, packing, screenshots
docs/        How the engine works, how saves work
```

[docs/engine.md](docs/engine.md) explains how a trillion robots can share an economy with the three you are looking at. [docs/saves.md](docs/saves.md) describes the save file.

## Tests

```sh
npm run check && npm test            # types; simulation rules, saves, fuzzing, watched against counted income
npm run test:blood                   # Blood's own tests, needs setup
npm run test:play                    # the opening, with real key presses; needs npm run dev
npm run test:features                # gamepad, saves, every panel, stations and voyages, the ending; needs npm run dev
npm run build && npm run test:site   # the built site
```

## How fast is it?

One frame at 1920 × 1080 on High, Ryzen AI Max+ 395 with Radeon 8060S. "Simulated" robots each have a place, a job and a route. "Counted" ones exist only in the economy.

| Population | Simulated | On screen | Simulation | Graphics |
| ---------: | --------: | --------: | ---------: | -------: |
|        100 |       100 |        46 |     0.4 ms |   1.6 ms |
|      1,000 |     1,000 |       451 |     0.6 ms |   1.6 ms |
|     10,000 |    10,000 |     4,854 |     2.4 ms |   1.7 ms |
|     50,000 |    50,003 |    23,452 |     4.1 ms |   2.5 ms |
|    131,072 |   131,069 |    61,651 |     8.3 ms |   5.3 ms |
|  1 million |   131,072 |    60,367 |     8.5 ms |   4.8 ms |
|  1 billion |   131,072 |    59,441 |    10.5 ms |   7.1 ms |
|      10^30 |   131,072 |    58,994 |     8.6 ms |   4.6 ms |

Run `npm run bench:render` to measure your own machine.

## Known limits

- A first run takes nine to ten hours, going by the pacing simulation (`npm run bench:pacing`), which never dawdles. About three of those are the Orbital Era and three and a half the Stellar Era. A second run takes about an hour and a quarter, and later ones less. It is not yet the hundred-hour campaign it would like to be.
- There is no multiplayer and no cloud save. The simulation is kept separate from the screen so that both are possible.
- Only the settlement's own square, 640 metres across, can be built on and dug. The rest of the planet can be explored and claimed.
- The map shows at most 1,024 buildings. Orders beyond that still count, but nothing new appears.

## License

[MIT](LICENSE) for the code, CC BY 4.0 for the art and writing. See [THIRD_PARTY.md](THIRD_PARTY.md).
