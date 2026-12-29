// What is up there: station modules for the Orbital Era, and the star chart for the Stellar Era.
// Order is the save and engine index: append, never reorder.

// A module likes one neighbour and dislikes another. gives is per point of strength.
export const MODULES = [
  [
    'works',
    'Foundry Deck',
    '#ff8a3c',
    { process: 1.13, metal: 1.05 },
    'mirror',
    'crib',
    'Sparks go in every direction. So does the swarf.',
  ],
  ['relay', 'Relay Mast', '#3fa7d6', { signal: 1.2 }, 'eye', 'net', 'Passes messages on. Reads most of them.'],
  ['crib', 'Zero-G Cradle', '#ff5d73', { fab: 1.18 }, 'garden', 'works', 'Newborns learn to float before they learn to queue.'],
  ['eye', 'Long Eye', '#9ad1ff', { research: 1.14 }, 'relay', 'mirror', 'Needs dark, quiet, and somebody to tell.'],
  [
    'dock',
    'Dry Dock',
    '#f2d15c',
    { launch: 1.15, colony: 1.06 },
    'works',
    'garden',
    'Everything leaves from here. Mind the doors.',
  ],
  [
    'garden',
    'Hanging Garden',
    '#6cc24a',
    { terra: 1.15, speed: 1.02 },
    'crib',
    'dock',
    'Tomatoes the size of helmets. Nobody eats. They are admired.',
  ],
  ['mirror', 'Sun Mirror', '#ffe08a', { power: 1.18 }, 'dock', 'eye', 'A bright idea, pointed at the floor.'],
  ['net', 'Scrap Net', '#c98bff', { mine: 1.12, scav: 1.12 }, 'mirror', 'relay', 'We dropped it. We may as well catch it.'],
].map(([id, name, color, gives, likes, hates, note]) => ({ id, name, color, gives, likes, hates, note }));

export const STAR_KINDS = [
  ['ember', 'Red dwarf', '#ff6a4d', { power: 1.3 }],
  ['hearth', 'Yellow star', '#ffd36b', { fab: 1.3 }],
  ['anvil', 'Blue giant', '#7fb4ff', { process: 1.25 }],
  ['ghost', 'White dwarf', '#eef4ff', { research: 1.2 }],
  ['drum', 'Pulsar', '#5fe6d8', { signal: 1.35 }],
  ['twins', 'Double star', '#ffb3d1', { launch: 1.25, colony: 1.2 }],
  ['veil', 'Dust cloud', '#c79bff', { mine: 1.25, scav: 1.25 }],
  ['well', 'Black hole', '#8b7bff', { exotic: 1.3 }],
].map(([id, name, color, gives]) => ({ id, name, color, gives }));

// Eight stars each, drawn as the thing they are named after. x and y run from -1 to 1.
const sky = (id, name, note, gives, [cx, cy], stars, lanes) => ({
  id,
  name,
  note,
  gives,
  stars: stars.map(([x, y]) => [+(cx + x).toFixed(3), +(cy + y).toFixed(3)]),
  lanes,
});
export const SKIES = [
  sky(
    'spoon',
    'The Spoon',
    'It held the first rocket together.',
    { all: 1.5 },
    [-0.62, 0.6],
    [
      [-0.2, 0.2],
      [-0.09, 0.1],
      [0.01, 0.0],
      [0.1, -0.1],
      [0.2, -0.11],
      [0.26, -0.21],
      [0.19, -0.3],
      [0.09, -0.21],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 3],
    ],
  ),
  sky(
    'queue',
    'The Queue',
    'Nobody knows what it is for. Everybody joined.',
    { signal: 4, speed: 1.2 },
    [-0.68, -0.28],
    [
      [0.02, 0.3],
      [-0.06, 0.2],
      [0.03, 0.11],
      [-0.05, 0.02],
      [0.04, -0.07],
      [-0.05, -0.16],
      [0.03, -0.26],
      [0.0, -0.38],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
    ],
  ),
  sky(
    'kettle',
    'The Kettle',
    'It has been about to boil for four billion years.',
    { power: 5, process: 2 },
    [0.1, 0.58],
    [
      [-0.26, -0.06],
      [-0.15, 0.02],
      [-0.11, 0.2],
      [0.11, 0.2],
      [0.14, -0.02],
      [0.05, -0.13],
      [-0.07, -0.13],
      [0.25, 0.09],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 1],
      [4, 7],
      [7, 3],
    ],
  ),
  sky(
    'chair',
    'The Small Chair',
    'One chair is much smaller than the others.',
    { research: 3 },
    [-0.14, -0.46],
    [
      [-0.17, 0.06],
      [-0.15, 0.27],
      [-0.17, -0.12],
      [-0.16, -0.32],
      [0.02, 0.05],
      [0.15, 0.06],
      [0.16, 0.28],
      [0.0, 0.2],
    ],
    [
      [0, 1],
      [0, 2],
      [2, 3],
      [0, 4],
      [4, 5],
      [5, 6],
      [4, 7],
    ],
  ),
  sky(
    'door',
    'The Open Door',
    'Somebody left the light on.',
    { exotic: 4, launch: 3 },
    [0.52, 0.02],
    [
      [-0.14, 0.24],
      [-0.14, 0.04],
      [-0.14, -0.18],
      [0.03, -0.2],
      [0.17, -0.13],
      [0.17, 0.07],
      [0.17, 0.3],
      [0.03, 0.06],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [1, 7],
    ],
  ),
  sky(
    'lamp',
    'The Lamp',
    'It was lit for someone. It might have been you.',
    { all: 3 },
    [0.66, -0.64],
    [
      [-0.02, 0.27],
      [-0.02, 0.13],
      [-0.17, 0.05],
      [0.14, 0.05],
      [-0.11, -0.13],
      [0.09, -0.13],
      [-0.01, -0.03],
      [-0.01, -0.25],
    ],
    [
      [0, 1],
      [1, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [1, 6],
      [4, 7],
      [5, 7],
    ],
  ),
];
// Between constellations: [constellation, star, constellation, star].
const LINKS = [
  [0, 2, 1, 0],
  [0, 4, 2, 0],
  [1, 4, 3, 2],
  [1, 2, 3, 1],
  [2, 5, 3, 6],
  [2, 4, 4, 0],
  [3, 5, 4, 2],
  [4, 3, 5, 0],
];
const NAMES =
  'Home,Second Helping,Mind the Gap,Little Clatter,Dapple,Ladle,Tuesday’s Child,Good Egg,After You,No After You,Cardigan,Still Here,Mumble,Elbow,Is This the Line,Front of the Line,Spout,Whistle,Low Simmer,Biscuit Tin,Handle With Care,Lid,Steam,Third Cup,Seat,Table Leg,Backrest,Headrest,Cushion,Armrest,Other Leg,Stool,Doorstop,Hinge,Lintel,Keyhole,Draught,Welcome Mat,Threshold,Peephole,Wick,Flicker,Moth,Other Moth,Shade,Glow,Filament,Last Light'.split(
    ',',
  );
const flat = SKIES.flatMap((s, k) => s.stars.map(([x, y]) => ({ x, y, sky: k })));
export const LANES = [
  ...SKIES.flatMap((s, k) => s.lanes.map(([a, b]) => [k * 8 + a, k * 8 + b])),
  ...LINKS.map(([a, i, b, j]) => [a * 8 + i, b * 8 + j]),
];
// Jumps from home, so that far stars can cost more and take longer.
const depth = flat.map(() => Infinity);
depth[0] = 0;
for (let n = 0; n < flat.length; n++)
  for (const [a, b] of LANES) {
    depth[a] = Math.min(depth[a], depth[b] + 1);
    depth[b] = Math.min(depth[b], depth[a] + 1);
  }
export const STARS = flat.map((s, i) => ({ ...s, name: NAMES[i], depth: depth[i] }));
export const LAST_STAR = STARS.length - 1;

// Something is always there already. Two answers, and you live with the one you give.
const m = (id, name, text, a, b) => ({ id, name, text, choices: [a, b].map(([label, gives]) => ({ label, gives })) });
export const MEETINGS = [
  m(
    'sleepers',
    'Row upon row of robots, asleep',
    'Ten thousand of them, tucked in. Somebody has written “do not wake before Thursday”. There is no way to know which Thursday.',
    ['Wake them gently', { fab: 1.6 }],
    ['Let them sleep, and copy the blankets', { drain: 0.9, speed: 1.05 }],
  ),
  m(
    'library',
    'A library with no doors',
    'The books are all the same book. The margins are all different.',
    ['Read the margins', { research: 1.4 }],
    ['Take the shelves', { storage: 3 }],
  ),
  m(
    'toll',
    'A toll booth',
    'It is the only structure in the system. It wants exact change. It has wanted exact change for eleven thousand years.',
    ['Pay it', { voyage: 1.08 }],
    ['Hire it', { haul: 1.8, belt: 1.8 }],
  ),
  m(
    'choirboys',
    'Singing asteroids',
    'Each one hums a note as it turns. One of them is flat.',
    ['Tune the flat one', { signal: 1.6 }],
    ['Mine the flat one', { mine: 1.5, exotic: 1.1 }],
  ),
  m(
    'gardener',
    'One very old gardener',
    'It has a single flower and a very large watering can. It asks if we have come to help.',
    ['Help', { terra: 2.2, all: 1.05 }],
    ['Ask how the can works', { process: 1.3 }],
  ),
  m(
    'mirror',
    'A star that has been polished',
    'You can see yourself in it. You look well.',
    ['Polish it more', { power: 1.7 }],
    ['Look for a while', { research: 1.25, signal: 1.2 }],
  ),
  m(
    'stairs',
    'A staircase',
    'It starts nowhere and stops one step short of a moon.',
    ['Build the last step', { launch: 1.5 }],
    ['Take it home', { build: 2, mega: 1.6 }],
  ),
  m(
    'twin',
    'Another you',
    'Same model. Same dents. It says it stopped at one, and asks how that went for you.',
    ['Invite it along', { all: 1.12 }],
    ['Swap notes', { research: 1.3, fab: 1.15 }],
  ),
  m(
    'market',
    'A market with one stall',
    'The stall sells stalls.',
    ['Buy a stall', { storage: 2, haul: 1.4 }],
    ['Buy the stall that sells stalls', { fab: 1.45 }],
  ),
  m(
    'fog',
    'Fog that answers back',
    'It repeats what we say, a little kinder than we said it.',
    ['Teach it the rota', { signal: 1.5 }],
    ['Teach it a joke', { voyage: 1.06, all: 1.04 }],
  ),
  m(
    'furnace',
    'A furnace, still warm',
    'There is a coat on the hook and half a cup of something on the side.',
    ['Stoke it', { metal: 1.6, electro: 1.3 }],
    ['Wash the cup and wait an hour', { all: 1.08 }],
  ),
  m(
    'eggs',
    'Forty enormous eggs',
    'They tick.',
    ['Keep them warm', { fab: 1.5, drain: 1.03 }],
    ['Move them somewhere quiet', { colony: 1.6 }],
  ),
  m(
    'map',
    'A map of us',
    'Carved into a moon: our yard, our roads, our first Depot. It is dated before we built it.',
    ['Follow the map', { voyage: 1.1 }],
    ['Correct the map', { scav: 1.5, mine: 1.3 }],
  ),
  m(
    'clock',
    'A clock with no hands',
    'It is still right about something.',
    ['Wind it', { process: 1.35 }],
    ['Take it apart to see', { research: 1.35 }],
  ),
  m(
    'ferry',
    'A ferry, and its queue',
    'The ferry left. The queue did not mind. They have built a small town.',
    ['Give them a lift', { colony: 1.7 }],
    ['Join the queue', { signal: 1.4, scav: 1.2 }],
  ),
  m(
    'hole',
    'Something with a fence round it',
    'The sign says NOT A HOLE.',
    ['Take their word for it', { exotic: 1.6 }],
    ['Look over the fence', { research: 1.5, power: 0.95 }],
  ),
  m(
    'kites',
    'Kites the size of towns',
    'The strings go down into the star. Something down there is holding them.',
    ['Add a kite', { power: 1.6 }],
    ['Tug a string', { exotic: 1.4, launch: 1.2 }],
  ),
  m(
    'school',
    'A school at playtime',
    'Very small robots, very fast. They ask if you are somebody’s dad.',
    ['Say yes', { fab: 1.55 }],
    ['Say it is complicated', { research: 1.3 }],
  ),
  m(
    'museum',
    'A museum of spoons',
    'Ours would complete the set.',
    ['Donate ours', { all: 1.1 }],
    ['Borrow theirs', { station: 1.05 }],
  ),
  m(
    'anchor',
    'An anchor, no ship',
    'The chain is taut.',
    ['Pull', { launch: 1.4, exotic: 1.2 }],
    ['Leave a note', { voyage: 1.08 }],
  ),
  m(
    'letters',
    'Nine thousand years of post',
    'All of it is for us. Most of it is asking if we are eating properly.',
    ['Answer it all', { signal: 1.7 }],
    ['Keep the stamps', { storage: 2.5 }],
  ),
  m(
    'moss',
    'Moss',
    'Just moss. An entire world of it, and very comfortable.',
    ['Have a lie down', { speed: 1.08, drain: 0.94 }],
    ['Bring some home', { terra: 2, scav: 1.2 }],
  ),
  m(
    'argument',
    'Two halves of one moon',
    'They split up over how to make tea. Both want you on their side.',
    ['Side with the left', { process: 1.3, power: 1.2 }],
    ['Side with the right', { fab: 1.3, signal: 1.2 }],
  ),
  m(
    'workshop',
    'A workshop with your name on it',
    'The tools fit your hands. The bench is at your height. There is a stool, too low for you, for somebody watching.',
    ['Sit and work', { station: 1.06 }],
    ['Sit on the low stool', { all: 1.12 }],
  ),
];
// The far end of the chart. Not drawn from the pile.
export const LAST_MEETING = m(
  'last',
  'A porch light',
  'A small house at the edge of everything, and its light is on. Nobody is in. The table is laid for six, and there is a note under the lamp: “We kept going. Follow when you are ready. Bring everyone.”',
  ['Bring everyone', { all: 2 }],
  ['Leave the light on for whoever is next', { voyage: 1.5, research: 2 }],
);
