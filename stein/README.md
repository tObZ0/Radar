# Stein

Reads recent onchain activity for a Solana wallet and explains it in plain sentences. One file, no build step, read only.

The switch above the list frosts the glass: it shows how little the public would see if the same activity had been fully shielded Zcash transactions. It is a comparison only; Stein does not read or send ZEC.

**Open it:** double-click `index.html`, or upload it to any static host.

**Look up a wallet:** paste an address and choose Read wallet. You can also link straight to one: `index.html#<wallet address>`.

**Change the name, ticker or contract address:** edit `CONFIG` near the top of `index.html`. Leave `contractAddress` empty until launch; the CA spot stays blank. Once it is set, the spot shows the address with a copy button.

**RPC:** uses PublicNode, then Solana's public endpoint if that fails. To use your own, enter it under Data source at the bottom of the page, or edit `rpcs` in `CONFIG`. An RPC key placed in `CONFIG` is visible to every visitor.

**Fly.io through GitHub:** every push that changes this folder runs `.github/workflows/deploy-stein-fly.yml`, which publishes to https://stein-reader.fly.dev. It uses the repository secret `FLY_API_TOKEN`. The GitHub Pages copy lives in the separate `stein` repository.
