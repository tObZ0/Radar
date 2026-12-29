import { SITE_URL } from "./config";
import { matchesHash } from "./gate";
import { spriteRuns } from "./sprite-gen";
import { TEMPLATES } from "./sprites";

/**
 * Private preview. While PREVIEW_PASSWORD_SHA256 is set, visitors see a "Coming soon" page until
 * they enter the password. Only the hash is stored, so use a long random password.
 * Remove the variable to launch.
 */
export const PREVIEW_COOKIE = "sprylo_preview";
export const previewLocked = () => Boolean(process.env.PREVIEW_PASSWORD_SHA256);

export const passwordOk = (password: string | undefined) => matchesHash(password, process.env.PREVIEW_PASSWORD_SHA256);

const DESCRIPTION = "Every token gets a story, a pixel avatar and its own AI agent. Coming soon to Robinhood Chain.";

const tile = (name: "frog" | "rocket" | "ghost" | "moon" | "robot" | "cat") => {
  const s = TEMPLATES[name];
  const n = s.rows.length;
  return `<i style="background:${s.bg}"><svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges">${spriteRuns(s).map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="1" fill="${r.fill}"/>`).join("")}</svg></i>`;
};

export const comingSoon = (wrong: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Sprylo: coming soon</title><meta name="description" content="${DESCRIPTION}"><meta property="og:type" content="website"><meta property="og:site_name" content="Sprylo"><meta property="og:title" content="Sprylo: coming soon"><meta property="og:description" content="${DESCRIPTION}"><meta property="og:image" content="${SITE_URL}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${SITE_URL}/og.png"><link rel="icon" href="/icon.svg"><style>
@font-face{font-family:G;src:url(/fonts/geist.woff2);font-weight:100 900;font-display:swap}@font-face{font-family:P;src:url(/fonts/pixelify.woff2);font-display:swap}
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:flex;flex-direction:column;background:#f5f6fa;color:#11131c;font-family:G,system-ui,sans-serif;text-align:center;-webkit-font-smoothing:antialiased}
main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:48px 20px}
.b{display:flex;align-items:center;gap:10px;font-size:25px;font-weight:700;letter-spacing:-.05em}
h1{margin:36px 0 0;font-size:clamp(34px,6.4vw,72px);line-height:1.08;letter-spacing:-.045em;text-wrap:balance}h1 span{font-family:P;font-weight:400;letter-spacing:-.01em;color:#6d5df6;white-space:nowrap}
.g{display:grid;grid-template-columns:repeat(6,minmax(0,104px));gap:14px;margin-top:44px;width:min(100%,694px)}i{aspect-ratio:1;border-radius:22%;display:grid;place-items:center}i svg{width:78%}
.s{margin:44px 0 0;background:#c8f560;border-radius:99px;padding:12px 24px;font-weight:600}
footer{padding:0 20px 32px;color:#4a4f60;font-size:14px}summary{cursor:pointer;list-style:none;padding:8px}summary::-webkit-details-marker{display:none}
form{display:flex;gap:8px;justify-content:center;margin-top:8px}input{font:inherit;font-size:16px;min-width:0;width:250px;padding:10px 16px;border:1px solid #c9ccda;border-radius:99px;background:#fff}button{font:inherit;font-weight:600;padding:10px 20px;border:0;border-radius:99px;background:#11131c;color:#fff;cursor:pointer}
:focus-visible{outline:2px solid #6d5df6;outline-offset:2px}.e{color:#b3261e;margin:10px 0 0}@media(max-width:560px){.g{grid-template-columns:repeat(3,minmax(0,92px));justify-content:center}}
</style></head><body><main><div class="b"><img src="/logo.svg" alt="" width="38" height="38">sprylo</div>
<h1>Every token gets a story.<br>Every story gets a <span>pixel agent.</span></h1>
<div class="g" aria-hidden="true">${(["frog", "rocket", "ghost", "moon", "robot", "cat"] as const).map(tile).join("")}</div>
<p class="s">Coming soon to Robinhood Chain</p></main>
<footer><details${wrong ? " open" : ""}><summary>Team access</summary><form method="post" action="/unlock"><input type="password" name="password" aria-label="Password" placeholder="Password" autocomplete="current-password" required maxlength="200"><button>Enter</button></form>${wrong ? '<p class="e" role="alert">That password is not right.</p>' : ""}</details></footer></body></html>`;
