// Robot Designer parts. gives multiplies a stat for every robot. Each one costs something.
const p = (name, era, gives, note) => ({ name, era, gives, note });
export const PARTS = [
  {
    slot: 'Chassis',
    list: [
      p('Standard tin', 0, {}, 'It came with the robot.'),
      p('Stocky', 2, { cargo: 1.35, speed: 0.88 }, 'Low, wide, unbothered.'),
      p('Slim', 2, { speed: 1.18, cargo: 0.86 }, 'Fits through doors sideways.'),
      p('Flat-pack', 2, { botcost: 0.72, all: 0.94 }, 'Comes with one spare screw. Always.'),
      p('Pressure hull', 5, { launch: 1.6, exotic: 1.3, botcost: 1.25 }, 'Rated for vacuum and awkward silences.'),
    ],
  },
  {
    slot: 'Legs',
    list: [
      p('Two feet', 0, {}, 'Left, right, repeat.'),
      p('Wheels', 2, { speed: 1.22, mine: 0.88 }, 'Bad on stairs. Good at everything else.'),
      p('Treads', 2, { mine: 1.3, haul: 1.15, speed: 0.86 }, 'The ground gets out of the way.'),
      p('Spider legs', 3, { scav: 1.4, build: 1.2, drain: 1.2 }, 'Birds have complained.'),
      p('Hover ring', 4, { speed: 1.45, drain: 1.4 }, 'Never touches the floor. Never has to sweep it.'),
    ],
  },
  {
    slot: 'Hands',
    list: [
      p('Mittens', 0, {}, 'Four fingers short of a hand.'),
      p('Welder', 2, { build: 1.6, scav: 0.85 }, 'Joins things. Occasionally the wrong things.'),
      p('Drill', 2, { mine: 1.45, build: 0.85 }, 'Subtle as a brass band.'),
      p('Grabber', 2, { scav: 1.45, mine: 0.85 }, 'Three claws, no impulse control.'),
      p('Fine tools', 3, { process: 1.25, research: 1.2, scav: 0.75 }, 'Could sign its name on a grain of rice.'),
    ],
  },
  {
    slot: 'Power',
    list: [
      p('Wind-up spring', 0, {}, 'Tick, tick, tick.'),
      p('Big battery', 2, { drain: 0.75, cargo: 0.9 }, 'Sleeps less. Weighs more.'),
      p('Solar hat', 3, { drain: 0.55, speed: 0.9 }, 'Stylish. Useless indoors.'),
      p('Pocket reactor', 5, { all: 1.25, drain: 1.8 }, 'Please do not shake.'),
    ],
  },
  {
    slot: 'Mind',
    list: [
      p('Curious', 0, {}, 'Asks before touching. Touches anyway.'),
      p('Diligent', 2, { process: 1.2, research: 0.85 }, 'Has a clipboard. Has filled the clipboard.'),
      p('Dreamy', 2, { research: 1.5, haul: 0.88 }, 'Often found looking at clouds.'),
      p('Broody', 3, { fab: 1.5, build: 0.85 }, 'Really likes making more robots.'),
      p('Choral', 4, { signal: 1.6, speed: 0.94 }, 'Thinks in four-part harmony.'),
    ],
  },
  {
    slot: 'Shell',
    list: [
      p('Bare metal', 0, {}, 'Honest.'),
      p('Thick paint', 2, { offline: 1.25, botcost: 1.1 }, 'Two coats. Nobody rusts on Sunday.'),
      p('Moss coat', 3, { terra: 1.7, metal: 0.9 }, 'Soft. Slightly damp.'),
      p('Heat tiles', 4, { metal: 1.4, exotic: 1.15, terra: 0.7 }, 'Glows a little after work.'),
    ],
  },
];
export const STAT_NAMES = {
  scav: 'Scavenging',
  mine: 'Mining',
  haul: 'Hauling',
  build: 'Construction',
  fab: 'Replication',
  research: 'Data',
  speed: 'Walking speed',
  cargo: 'Carried per trip',
  power: 'Power',
  drain: 'Power use',
  signal: 'Signal',
  storage: 'Storage',
  process: 'Machine speed',
  terra: 'Terraforming',
  mega: 'Megastructure work',
  launch: 'Launch and frames',
  scout: 'Scouting',
  offline: 'Offline work',
  metal: 'Metalwork',
  electro: 'Electronics',
  exotic: 'Exotic processing',
  courier: 'Couriers',
  hero: 'Your speed and jump',
  pack: 'Your pickup',
  botcost: 'Robot cost',
  belt: 'Belts and rail',
  colony: 'Colony growth',
  cost: 'Building cost',
  all: 'All work',
  station: 'Stations',
  voyage: 'Voyage speed',
};
// Named sets of buildings, bought in one go.
export const STAMPS = [
  { name: 'Starter row', list: ['depot', 'mast', 'solar', 'solar'] },
  { name: 'Iron street', list: ['orerig', 'orerig', 'smelter', 'smelter', 'wind'] },
  { name: 'Clockwork quarter', list: ['smelter', 'gearworks', 'auger', 'wiremill', 'belt'] },
  { name: 'Circuit block', list: ['auger', 'wiremill', 'dredge', 'press', 'rail'] },
  { name: 'Nursery', list: ['cradle', 'cradle', 'mast', 'plaza'] },
  { name: 'Quiet campus', list: ['lab', 'lab', 'lab', 'bank'] },
];
