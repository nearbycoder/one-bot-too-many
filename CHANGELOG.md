# Changelog

## 1.2.0 (29 December 2026)

New graphics, everywhere. No new downloads: every surface is computed on your graphics card as the game starts.

- **Surfaces.** Twelve procedural materials with normal and roughness maps. Paint chips to steel and then rust, metal is brushed and tarnished, dust settles on top of things and runs down their sides, trees have leaves and bark.
- **Water.** Real reflections of the shore and sky, clear shallows with moving caustics, foam that comes and goes, and colour that deepens with depth. Puddles in the yard, and paving that starts to shine as you research it, reflect too.
- **Light.** Shadows that soften with distance, sunlight through leaves, grass, ice and crystal, rim light, and darker corners.
- **Air.** Morning mist with shafts of sun, lamplight hanging in the night, thicker dust storms, and clouds lit from the side the sun is on.
- **Picture.** ACES filmic tone mapping and a wider, steadier bloom. Edge smoothing on Low and Medium.
- The planet has relief and cloud shadows from orbit.
- Hidden parts of the scene are no longer shaded, which pays for much of this.
- Browsers without a graphics card start on Low.
- A frame on High costs the graphics card about 1.9 times what it did in a small yard and 1.3 times in the largest crowd. Low leaves out shadows, reflections and fog.
- `npm run bench:render` now times the whole frame and keeps the graphics card awake while it does, so its numbers are higher than before for the same picture.

## 1.1.0 (29 December 2026)

A longer campaign, with new things to do in the two eras that needed them most. By the pacing simulation a first run now takes nine to ten hours instead of four. The Orbital Era went from about one hour to three, and the Stellar Era from under one to three and a half.

- **Orbital Era: stations.** Twelve berths on one ring and eight kinds of station. Each works harder beside the kind it likes and sulks beside the one it cannot stand. Moving one shows what the swap is worth before you pay.
- **Stellar Era: the star chart.** 47 dark stars in six constellations. Send up to four ships, meet whoever is there, and give one of two answers that you keep. The far end of the chart opens the last era.
- Rocket Fuel and Bottled Daylight. Fuel Works, Station Tender, Daylight Bottler and Listening Dome. The Harbour and The Lantern join the Great Works.
- 24 research projects, 14 logs, 14 goals, 9 awards, 4 world events and 2 lasting perks.
- Some discoveries now ask for something done as well as something paid. Research shows how far along you are.
- Two new Directives: Keep the ring, and Sail on.
- You can see your stations from orbit and your lit stars from outside the galaxy.
- Great Works from the Planetary Era onwards take longer, so they no longer finish all at once. The Transcendent Era lasts about an hour rather than fifteen minutes.
- Echoes grow more slowly for very large populations, so a second run is a run.
- Fixed: the next goal could stay on screen after it was done.

Saves from 1.0.0 carry on where they were. Runs already past Escape Velocity can research First Mooring and Light Sails to catch up.

## 1.0.0 (29 December 2026)

First public release.

- One continuous game from a single robot to a galaxy: 8 eras, 46 buildings, 100 research projects, 25 resources, 11 robot jobs, 12 megastructures, 12 colony worlds, 45 awards.
- A seeded planet with 12 regions, editable ground, and a third-person robot that runs, slides, climbs, grapples, glides, flies and takes over other robots.
- Up to 131,072 robots simulated one by one, and any number beyond that counted with the same rules.
- Directives, blueprints, a robot designer, a paint shop, neighbours to trade with, world events and an ending that starts the game again.
- Standard, Relaxed, Hard Vacuum, Speedrun and Sandbox runs in three save slots, with export, import and automatic backups.
- Photo mode, settlement time-lapse and milestone cards.
- Keyboard and mouse, gamepad and touch.
