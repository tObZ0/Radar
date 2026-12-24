# Zecmas Eve

Don't just send it. Etch it.

A cozy pixel-art game about carving a secret mark into every gift, in one HTML file. It needs no build, install or network.

**Play:** visit https://zmaseve.xyz/ or open `index.html` in any modern browser (double-click it).

**Controls:** arrow keys or WASD to walk, E or Space to interact, B for the bag, Q for quests. On touch, drag to walk or tap a place, person or stocking. To etch, drag across the stone (or use arrow keys and Space).

**Customize:** edit the `CONFIG` block at the top of `index.html`, save, and refresh.

| To change | Edit |
| --- | --- |
| Village name | `villageName` (use `{village}` inside any text) |
| Snowfall timer | `blockSeconds` |
| World and interface colors | `colors` |
| Villager names, outfits, houses, small talk | `villagers`, `keeperHouse`, `keeper` |
| Toys and memos inside gifts | `gifts` |
| Title tagline | `tagline` |
| Letters to Santa: ideas and replies | `wishes` |
| Quest titles, objectives, dialogue | `quests` |

Progress is saved in `localStorage`. Use Menu > Start a new night to reset it.

Zecmas Eve is a game inspired by privacy ideas. It is not connected to Zcash or Etchy. Etching happens only inside the game: nothing is written to a blockchain. It has no wallet, no transactions, and never asks for a key.

Font: Jersey 15 by The Soft Type Project Authors, SIL Open Font License 1.1.
