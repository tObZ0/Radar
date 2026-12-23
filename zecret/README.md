# Zecret

A cozy pixel-art game about a small lamplighter in a town that has gone dark. One file, no build step.

*Zecret is a game inspired by privacy ideas. It is not connected to Zcash.* It has no wallet, no payments, and never asks for a seed phrase or private key.

## Open it

Double-click `index.html`, or put it on any static host to play on a phone. The pixel font loads from Google Fonts; offline, the game falls back to a system font.

| Do | Desktop | Mobile |
| --- | --- | --- |
| Walk | Arrow keys, WASD, or click | Tap a spot, or hold and drag |
| Use, talk, open | E, Space or Enter | Big button, or tap the thing |
| Bag, journal | I, J | Buttons at the top |
| Viewing lantern | L | Button at the bottom |

Progress saves in the browser (`localStorage`). Menu > Start over erases it.

## Change it

Everything is in the `CONFIG` block at the top of `index.html`.

- **Town name:** `town`. Use `{town}` in any text to repeat it. `you` is the hero's name.
- **Colors:** `colors`. Use six-digit hex values such as `#ffb85c`.
- **Quest text:** `chapters`. Change `title` and `text`; keep each `id`, because the game logic uses it.
- **Notes, speech, doors:** `notes`, `talk`, `proofs`, `reveals`.
- **Bell puzzle:** reorder `bellOrder`; the painting in Juniper's room follows.

To move buildings, lamps or flowers, edit `ROOMS`, `LAMPS` and `FLOWERS` under "the town".
