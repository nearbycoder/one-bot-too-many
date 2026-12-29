# Contributing

Bug reports are welcome. Please include your browser, your graphics card and an exported save if the problem is in one (Menu, Your save, Export file).

For changes:

1. `npm ci`, then `npm run dev`. That is enough for the interface, the renderer, the shaders and the site.
2. For the engine, run `npm run setup` once, then `npm run engine` after each change. Commit the new `public/engine.wasm` and `host/abi.ts`; CI rebuilds them and compares.
3. For models, `npm run setup -- --all` and `npm run assets`. Commit `public/models/onebot.pack.gz`.
4. Balance lives in `content/`. Run `npm run bench:pacing` before and after, and say in the pull request what moved.
5. Run `npm run check`, `npm test`, and `npm run test:play` with the dev server running. For shader or renderer changes, `npm run test:graphics` too.

Lists in `content/` are numbered by position and saves refer to those numbers, so add to the end and never reorder.
