# Sprylo

A launchpad where every token gets a pixel-art avatar and its own AI agent. A creator describes an idea to Sprylo, the AI host. Sprylo writes the name, ticker and story, draws the avatar and designs the agent. The creator launches the token on [Pons](https://ponsfamily.com/launchpad) and publishes it here, where anyone can chat with the agent.

Next.js, TypeScript, Tailwind CSS, SQLite or Postgres, Claude, wagmi.

## Run it locally

You need Node.js 20.12 or newer (22 recommended).

```bash
cd sprylo
npm install
cp .env.example .env.local    # optional: add your keys
npm run dev                   # http://localhost:3000
```

Nothing else is required. The SQLite database, its tables and seven example tokens are created on the first request.

Without keys the site still works:

| Missing | What happens |
| --- | --- |
| `ANTHROPIC_API_KEY` | Sprylo and the agents use simple built-in replies. The chat says so. |
| `IMAGE_API_KEY` | Avatars are drawn from the token's name. The same name always gives the same sprite, and Redraw gives another. |

Every setting is described in [.env.example](.env.example).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build and server |
| `npm run typecheck` | Type check |
| `npm test` | Unit and database tests. Set `TEST_POSTGRES_URL` to an empty database to run them on Postgres. |
| `npm run test:e2e` | Every page and flow in a real browser. Run `npm run build` first, and `npx playwright install chromium` once. |
| `npm run db:setup` | Create or update the database without starting the site |

The browser tests use local stand-ins for the AI, image and chain services, so they cost nothing. `E2E_KEYS=1` turns on the AI and image paths, and `E2E_DATABASE_URL` picks a database.

## Deploy

### Vercel

1. Import the repository and set **Root Directory** to `sprylo`.
2. Add a Postgres database, such as Neon from the Vercel Marketplace. Set `DATABASE_URL` to its pooled connection string. SQLite can't be used here, because serverless functions have no lasting disk.
3. Add `ANTHROPIC_API_KEY`, `RATE_LIMIT_SALT`, `NEXT_PUBLIC_SITE_URL` and, if you want generated avatars, `IMAGE_API_KEY`.
4. Deploy. Tables are created on the first request, or run `DATABASE_URL=... npm run db:setup` yourself.

### Fly.io through GitHub

`.github/workflows/deploy-sprylo-fly.yml` deploys on every push that changes `sprylo/`, or from the Actions tab. It needs the repository secret `FLY_API_TOKEN`. It creates the app named in `fly.toml` and a 1 GB volume for the SQLite database.

For live AI, add the repository secrets `SPRYLO_ANTHROPIC_API_KEY` and `SPRYLO_IMAGE_API_KEY`, then run the workflow again. Set other variables with `fly secrets set`.

While `PREVIEW_PASSWORD_SHA256` is in `fly.toml`, the site shows a "Coming soon" page with a password box. Delete that line and push to launch.

Keep it to one machine, because the volume can't be shared. To run more, set `DATABASE_URL` to Postgres and remove the mount.

### Any server with Node.js

```bash
npm ci && npm run build
DATABASE_URL=postgres://... ANTHROPIC_API_KEY=... npm start
```

On one server with a lasting disk, SQLite is enough: `DATABASE_URL=file:/var/lib/sprylo/sprylo.db`.

Put the server behind a proxy that sets `X-Real-IP` to the visitor's address and overwrites any value the visitor sent. Rate limits rely on it.

### Before you open it to the public

- Set a spending limit in your Anthropic and image API accounts. `AI_DAILY_LIMIT` and `IMAGE_DAILY_LIMIT` also cap calls from this site.
- The default Claude model needs 30-day data retention on your Anthropic account. If your organization uses zero data retention, set `ANTHROPIC_MODEL=claude-opus-5-5`.
- Use your own `ROBINHOOD_RPC_URL`. The public one is rate-limited.
- Set `ADMIN_PASSWORD_SHA256` and check `/admin` often. Reported tokens come first, and you can hide or feature any token. Nothing alerts you to a new report. Signing in there also lifts the name rules for your browser, so you can list your own token.
- Read `/terms` and `/privacy`. They are plain drafts, not legal advice.
- `lib/policy.ts` holds the names and claims Sprylo refuses. It catches obvious cases only.

## How it works

**Creating.** `POST /api/host/chat` sends the conversation and current draft to Claude, which must answer in a fixed JSON shape: a reply, plus name, ticker, story, category, traits and avatar description. The result is trimmed to the site's limits and saved as a draft. Drafts belong to an anonymous browser cookie, so only that browser can open them.

**Avatars.** A generated image is reduced to a real 32x32 grid. The built-in generator makes the same kind of grid, so all avatars are stored as small JSON sprites and drawn as SVG, or as a PNG to upload to Pons.

**Launching.** Sprylo opens the [Pons launch form](https://ponsfamily.com/launchpad/create) and shows each field with a copy button. Names, tickers and stories follow the form's limits: 32 plain letters, digits and spaces, 10 letters or digits, and 256 characters.

Pons also has an official [Launch API](https://docs.ponsfamily.com/launch-api/overview). Sprylo doesn't use it, because every token launched with an API key pays its creator fees to the wallet that owns the key. One key for the whole site would send every creator's fees to the site's owner.

**Publishing.** The creator pastes the contract address. The server reads the contract on Robinhood Chain (chain ID 4663) and requires its name and ticker to match the draft. It then reads the Pons factories' own launch record and asks for a free signature from the wallet that launched the token or earns its fees. Tokens Pons did not launch are refused. A draft can be moved to a wallet app's browser with a one-time link.

**Token agents.** The agent's instructions are built on the server from the token's story and personality. It is told not to give financial advice, quote prices or ask for secrets.

```
app/            pages and API routes
components/     interface
lib/            shared types, limits, sprites and validation
lib/server/     database, AI, avatars, chain checks, rate limits (never sent to the browser)
tests/, e2e/    tests
```

To change the database, add a new entry to `lib/server/migrations.ts`. Its SQL has to work in both SQLite and Postgres.
