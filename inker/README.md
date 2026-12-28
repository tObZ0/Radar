# Inker

Live launch details for tokens on [Hookit](https://www.hookit.fun). Read-only: no wallet, no keys.

## Open it

Needs Node 18 or newer. From this folder:

    node api/hookit.mjs

Then open http://localhost:8787.

You can also double-click `index.html`, but dollar values and module counts will be missing. hookit.fun lets
other pages read its token list, but not its quote prices, ETH price or explore page. `api/hookit.mjs` relays those.

## Put it online

**Vercel (the live site):** https://useinker.xyz is the Vercel project `inker`, built from this folder (root directory
`inker`, no framework, no build command). `api/hookit.mjs` becomes the `/api/hookit` function by itself.

**Fly.io through GitHub:** run `.github/workflows/deploy-inker-fly.yml` by hand from the Actions tab. It uses the
repository secret `FLY_API_TOKEN` and needs a free machine on your Fly plan.

**Fly.io by hand:** install [flyctl](https://fly.io/docs/flyctl/install/), then from this folder:

    fly auth login
    fly launch --copy-config --ha=false --yes

If the name `inker-hookit` is taken, change `app` in `fly.toml` first. After later edits, run `fly deploy`.

A host that only serves static files will behave like the double-clicked page.

## Change it

Everything is near the top of `index.html`, under the two `EDIT ME` comments.

- **Name, ticker:** `name` and `ticker` in `CONFIG`. For link previews, also change `<title>` and the description.
- **Contract address:** paste it into `ca: ""` in `CONFIG`. The empty "CA" spot then shows it with a copy button.
- **Colors:** `--field`, `--field-2`, `--accent`, `--ink` and the others in `:root`. The liquid, the page and the PNG exports follow them. The green and pink sheen on the drops is set in the `frag` shader.
- **Headline:** search for `Fresh ink on Hookit`.
