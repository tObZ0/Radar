# Inker

Live launch details for tokens on [Hookit](https://www.hookit.fun). Read-only: no wallet, no keys.

## Open it

Needs Node 18 or newer. From this folder:

    node api/hookit.mjs

Then open http://localhost:8787.

You can also double-click `index.html`, but dollar values and module counts will be missing. hookit.fun lets
other pages read its token list, but not its quote prices, ETH price or explore page. `api/hookit.mjs` relays those.

To put it online, deploy this folder to Vercel as its own project (root directory `inker`, no framework, no build
command). `api/hookit.mjs` is written to run there as a function. A host that only serves static files will
behave like the double-clicked page.

## Change it

Everything is near the top of `index.html`, under the two `EDIT ME` comments.

- **Name, ticker:** `name` and `ticker` in `CONFIG`. For link previews, also change `<title>` and the description.
- **Contract address:** paste it into `ca: ""` in `CONFIG`. The empty "CA" spot then shows it with a copy button.
- **Colors:** `--coral`, `--rose`, `--ink` and the others in `:root`. The liquid, the page and the PNG exports follow them. The logo drop has its own color in the `<svg>` in the header, and the green and pink sheen on the drops is set in the `frag` shader.
- **Headline:** search for `Fresh ink on Hookit`.
