# Stein

Reads recent onchain activity for a Solana wallet and explains it in plain sentences. One file, no build step, read only.

**Open it:** double-click `index.html`, or upload it to any static host.

**Look up a wallet:** paste an address and choose Read wallet. You can also link straight to one: `index.html#<wallet address>`.

**Change the name, ticker or contract address:** edit `CONFIG` near the top of `index.html`. Leave `contractAddress` empty until launch; the CA spot stays blank. Once it is set, the spot shows the address with a copy button.

**RPC:** uses PublicNode, then Solana's public endpoint if that fails. To use your own, enter it under Data source at the bottom of the page, or edit `rpcs` in `CONFIG`. An RPC key placed in `CONFIG` is visible to every visitor.
