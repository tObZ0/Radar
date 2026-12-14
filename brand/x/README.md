# Runelens on X

Everything needed to set up the X profile and post the launch. The images live in `out/`. To regenerate them after a brand change, run:

```sh
NODE_PATH="$(npm root -g)" node brand/x/render.mjs
```

Every image is drawn from the site's own mark, glyphs, Geist and palette. None of them contains a figure, so nothing goes stale or claims more than the product shows.

## Images

| File | Use | Notes |
|---|---|---|
| `out/avatar-400.png` | Profile photo | X crops it to a circle; the mark sits well inside. |
| `out/avatar-1024.png` | Same mark, larger | For other platforms or a hi-res upload. |
| `out/header-1500x500.png` | Header photo | The bottom-left is left clear for the avatar overlap. Phones crop the top and bottom, so all content is mid-height. |
| `out/post-1-launch.png` | Launch post | 16:9 shows uncropped in the timeline. |
| `out/post-2-what-it-reads.png` | Thread, post 2 | |
| `out/post-3-principles.png` | Thread, post 3 | |

## Profile

- **Name:** `Runelens`
- **Handle**, in order of preference (check availability when signing up): `@runelens`, `@runelensfun`, `@runelens_btc`, `@runelenshq`
- **Bio** (144 / 160 characters):
  > Bitcoin Runes intelligence. Etchings, mints, flows and the wallets behind them, read straight from the blocks. Nothing estimated. No keys asked.
- **Shorter bio**, if you want room for a tag later (91 characters):
  > Read the runes before they move. Bitcoin Runes intelligence, read straight from the blocks.
- **Website:** `https://runelens.fun`
- **Location** (optional): `Block by block`
- **Category** (Professional account): Science & Technology. You can skip it.

## Launch thread

Pin post 1 after posting. Every claim below is something the live site does. Don't add counts or prices: they change every block and the site is the place to see them.

**1/** *(attach `post-1-launch.png`)*

> Runelens is live.
>
> Bitcoin Runes intelligence, read straight from the blocks: etchings, mints, transfers and the wallets behind them.
>
> Read the runes before they move. runelens.fun

**2/** *(attach `post-2-what-it-reads.png`)*

> What it reads:
>
> • Etching monitor: new runes as they're etched, with their terms
> • Rune flow: where supply moves, block by block
> • Wallet intelligence: every label shows its evidence
> • Alerts & watchlists for the runes and wallets you follow

**3/** *(attach `post-3-principles.png`)*

> How it's built:
>
> • Rune data is indexed from Bitcoin, not estimated
> • If a source is down, it says so. It never fills the gap
> • Watch any address. It never asks for a seed phrase or private key

**4/**

> It's free and open on the web. Paste a rune or an address and start reading.
>
> runelens.fun

## Ready-to-post singles

Use these for later posts, one at a time:

- `New rune etched? The Etching monitor shows it as the block lands, with its terms. runelens.fun/etchings`
- `Every wallet label on Runelens comes with the evidence for it. No vibes, no guesses.`
- `Runelens never asks for a seed phrase or a private key. If anything claiming to be us does, it isn't us.`

The paths used: `/etchings` exists on the site. Check any other link on runelens.fun before posting it.

## Voice

- Plain, calm, specific. Say what the product shows, not what it might mean.
- No price predictions, "alpha", "100x", or rocket emoji. No made-up numbers, ever.
- Gold `#c9a24a` on charcoal `#0e0e10`. Ink `#e8e6e1`. Geist for text, Geist Mono uppercase for small labels.
