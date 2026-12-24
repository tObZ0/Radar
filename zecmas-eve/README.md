# Zecmas Eve

A cozy pixel-art game about secret gifts, in one HTML file. It needs no build, install or network.

**Play:** visit https://zmaseve.xyz/ or open `index.html` in any modern browser (double-click it).

**Controls:** arrow keys or WASD to walk, E or Space to interact, B for the bag, Q for quests. On touch, drag to walk or tap a place, person or stocking.

**Customize:** edit the `CONFIG` block at the top of `index.html`, save, and refresh.

| To change | Edit |
| --- | --- |
| Village name | `villageName` (use `{village}` inside any text) |
| Snowfall timer | `blockSeconds` |
| World and interface colors | `colors` |
| Villager names, outfits, houses, small talk | `villagers`, `keeperHouse`, `keeper` |
| Toys and memos inside gifts | `gifts` |
| Letters to Santa: ideas and replies | `wishes` |
| Quest titles, objectives, dialogue | `quests` |

**ZMAS points** are a score for the night (edit `points`). They are not a token, have no cash value and cannot be converted.

Progress is saved in `localStorage`. Use Menu > Start a new night to reset it.

Zecmas Eve is a game inspired by privacy ideas. It is not connected to Zcash. It has no wallet, no transactions, and never asks for a key.

Font: Jersey 15 by The Soft Type Project Authors, SIL Open Font License 1.1.
