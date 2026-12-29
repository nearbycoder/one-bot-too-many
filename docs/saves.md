# Saves

A save is `OBMS`, a format number, a CRC-32 and a gzip stream. Inside is a JSON header with the time, everything the interface remembers, and a list of field names, types and lengths, followed by those fields' bytes.

Fields are matched by name. New fields get their defaults, removed ones are skipped, and arrays may grow. So most updates need no migration step. When one does, raise `FORMAT` in `game/save.ts` and convert in `restore`.

The browser keeps three slots in IndexedDB, each with three rotating copies. Loading takes the newest copy whose checksum matches and says so if it had to go back. The game saves every 20 seconds, when the tab is hidden and when it closes. Export writes the same bytes to a `.obot` file; Copy code gives them as text.

`tests/saves/` holds real saves. Eras 2, 4 and 7 are from version 1.0.0, before stations and stars existed; 5 and 6 are from 1.1.0. They must keep loading.

Buildings, research, resources, stats, events, logs, stations and stars are known by their place in their list. Add to the end; never reorder.

The terrain, props and robot positions are not saved. The planet grows again from its seed, your digging is stored as a height difference, and robots return to work from where the buildings are.
