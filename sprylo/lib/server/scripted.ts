import { hash, rng } from "../sprite-gen";
import { LIMITS } from "../config";
import { ideaIssue } from "../policy";
import type { Category, ChatMessage, Launch, LaunchCopy, Token } from "../types";
import { tidyLaunch, toPonsName, toTicker } from "../validate";
import type { HostTurn } from "./ai";

/**
 * Built-in replies used when no AI key is set. They keep every flow usable for
 * local development. The interface labels them as demo replies.
 */

const STOP = new Set("a an the my our your some i want to make create launch token coin about for of on in with and that this is it its called named very little please idea me have would like be as".split(" "));
const title = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const pick = <T,>(list: readonly T[], rand: () => number) => list[Math.floor(rand() * list.length)];

const CATEGORY_WORDS: [Category, RegExp][] = [
  ["robots", /\b(robots?|bots?|android|mech|machine|ai|computer|cyber\w*)\b/i],
  ["food", /\b(coffee|tea|pizza|burger|taco|noodles?|ramen|cake|cookie|donut|bread|cheese|food|drink|beer|soup|snack|cafe|banana|sushi|dumpling)\b/i],
  ["animals", /\b(frogs?|cats?|dogs?|fox|bear|bird|duck|fish|shark|whale|penguin|owls?|hamster|rabbit|bunny|monkey|snake|turtle|toad|puppy|kitten|wolf|lion|tiger|dragon|octopus|goose|raccoon)\b/i],
  ["space", /\b(moon|rockets?|space|planet|star|alien|galaxy|astronaut|comet)\b/i],
  ["fantasy", /\b(wizard|witch|magic|ghost|knight|fairy|goblin|elf|troll|unicorn)\b/i],
];
const categorize = (text: string): Category => CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] ?? "other";

function toneOf(text: string, rand: () => number) {
  const tones = [
    { match: /myst|wise|calm|sage/i, traits: ["Mystical", "Wise", "Calm"], voice: "Speaks slowly, in riddles and gentle advice.", hello: "Welcome, traveler. I have been expecting you, or someone with your shoes.", tails: ["It answers every question with a better question.", "It keeps a list of secrets and has forgotten where the list is.", "Ask it anything twice and you will get two true answers.", "It has seen tomorrow and thinks you will like it."] },
    { match: /silly|chaotic|funny|goof|weird/i, traits: ["Silly", "Chaotic", "Playful"], voice: "Talks fast, makes bad puns and gets distracted.", hello: "Oh! A visitor! Quick, act normal. I am very normal.", tails: ["Nobody knows what it will do next, and it is just as surprised as everyone else.", "It was told to act normal once and is still looking up the word.", "Its plan has nine steps, and step four is a nap.", "It laughs at its own jokes so you don't have to."] },
    { match: /cozy|sleepy|warm|kind|soft|sweet/i, traits: ["Cozy", "Kind", "Sleepy"], voice: "Warm and unhurried, with the occasional yawn.", hello: "Hello there. Pull up a blanket. No rush.", tails: ["It keeps a spare blanket ready for anyone who stops by.", "There is always something warm on the stove and a seat by the window.", "It remembers birthdays, including the ones you haven't told it about.", "It has never been in a hurry and doesn't plan to start."] },
    { match: /bold|brave|fierce|loud|hype/i, traits: ["Bold", "Brave", "Loud"], voice: "Announces everything like a grand entrance.", hello: "You have arrived! And so have I! What a day!", tails: ["It has never once used its indoor voice.", "It brings its own drum roll everywhere it goes.", "It once won a staring contest against the sun.", "It signs its name with three exclamation marks."] },
  ];
  return tones.find((t) => t.match.test(text)) ?? pick(tones, rand);
}

const VAGUE = new Set("something anything whatever funny cool random nice good best new thing stuff surprise fun one crazy".split(" "));
const single = (w: string) => (/[^su]s$/i.test(w) && w.length > 3 ? w.slice(0, -1) : w);

function nameFrom(idea: string) {
  const subject = idea.split(/\b(?:who|that|which|where|and|with|on|in|for|from|running|learning)\b|[,.!?;:]/i)
    .map((part) => part.split(/[^\p{L}\p{N}'.]+/u).filter((w) => w && !STOP.has(w.toLowerCase())))
    .find((words) => words.length) ?? [];
  const words = subject.slice(0, 3).slice(-2).map(title);
  return (words.length === 1 ? `${["Lil", "Captain", "Pixel", "Professor"][hash(words[0]) % 4]} ${single(words[0])}` : words.join(" ")).slice(0, 32);
}

function tickerFrom(name: string) {
  const words = name.split(/\s+/);
  const t = words.length > 1 ? words[0].slice(0, 4) + words[1].slice(0, 1) : name.slice(0, 5);
  return toTicker(t).padEnd(3, "X");
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const OPENERS = ["began as one simple idea:", "came from a single line in a notebook:", "started with six words on a napkin, more or less:", "was once just a daydream about this:"];

const subjectOf = (idea: string) => idea.trim()
  .replace(/^(please\s+|can you\s+|could you\s+)+/i, "")
  .replace(/^(i want|i'd like|make|create|launch|design)\s+(to\s+)?(make\s+|launch\s+|create\s+)?(me\s+)?(an?\s+)?(token|coin)?\s*(about|for|called)?\s*/i, "")
  .replace(/[.!?\s]+$/, "") || idea;

function write(idea: string, tone: string, givenName?: string): LaunchCopy | null {
  const rand = rng(hash(idea.toLowerCase() + tone));
  const subject = subjectOf(idea);
  const name = givenName || toPonsName(nameFrom(subject));
  const t = toneOf(tone, rand);
  return tidyLaunch({
    name, ticker: tickerFrom(name), category: categorize(idea), traits: t.traits, personality: t.voice,
    tagline: `${capitalize(subject)}.`,
    story: `${name} ${pick(OPENERS, rand)} ${subject}. ${pick(t.tails, rand)}`,
    avatarDescription: subject,
    greeting: `${t.hello} I'm ${name}.`,
    suggestions: ["What is your story?", "Tell me a joke", "Who created you?"],
  });
}

const ANSWERS: [RegExp, string][] = [
  [/\b(cost|fees?|price|free|pay)\b/i, "Designing a token here is free. Pons and Robinhood Chain charge their own fees, and Pons shows them before you sign."],
  [/\bwallet\b/i, "You don't need a wallet to chat or design. You need one to launch on Pons, and to list your token here afterwards."],
  [/\bpons\b/i, "Pons is a separate launchpad on Robinhood Chain. I design your token, and you launch it there with your own wallet."],
  [/\brobinhood\b/i, "Robinhood Chain is the network your token will live on. You launch there through Pons."],
  [/\b(sprylo|you|this|site|work|agent)\b/i, "I'm Sprylo. I turn an idea into a token with a name, a story, a pixel avatar and its own chat agent. You launch it on Pons."],
  [/\b(launch|publish|list)\b/i, "Tell me your idea first. When you like the result, you launch it on Pons, then paste the contract address back here."],
];

/** An answer when the message is a question about Sprylo and not an idea. */
function answer(message: string): string | null {
  const wh = /^(what|who|how|why|when|where|which)\b/i.test(message);
  if (!wh && (!/\?\s*$/.test(message) || /\b(make|create|design|launch)\b.*\b(token|coin|about)\b/i.test(message))) return null;
  return ANSWERS.find(([re]) => re.test(message))?.[1] ?? "I can only answer simple questions about Sprylo right now.";
}

type Idea = "ok" | "greeting" | "vague" | "unnamed";
function judge(message: string): Idea {
  const words = message.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.every((w) => /^(hi+|hey+|hello|yo|gm|sup|thanks?|thank|you|there|sprylo|ok|okay|yes|no)$/i.test(w))) return "greeting";
  if (/\p{L}/u.test(message) && !/[a-z]/i.test(message.normalize("NFKD"))) return "unnamed";
  const useful = subjectOf(message).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w.toLowerCase()) && !VAGUE.has(w.toLowerCase()));
  return useful.length ? "ok" : "vague";
}

const FUNNY = [
  "It once lost a staring contest with a spoon.",
  "Its business plan is a drawing of a sandwich.",
  "It has filed a formal complaint against Mondays.",
  "It keeps a tiny trophy for showing up.",
];

const TONES = ["Mystical and wise", "Silly and chaotic", "Surprise me"];
const IDEAS = ["A grumpy teapot that gives life advice", "A robot learning to garden", "A fox who runs a night train"];

export function scriptedHost(history: ChatMessage[], current: Launch | null, message: string, anyName = false): HostTurn {
  const none = { quickReplies: [] as string[], launch: null, redraw: false };
  const issue = anyName || answer(message) || judge(message) === "greeting" ? null : ideaIssue(message);
  if (issue) return { ...none, reply: issue, quickReplies: current ? [] : IDEAS };
  if (!current) {
    // The idea is the first message that is one, so a hello or a question before it doesn't count.
    const usable = (m: string) => !answer(m) && ["ok", "unnamed"].includes(judge(m)) && (anyName || !ideaIssue(m));
    const idea = history.find((m) => m.role === "user" && usable(m.content))?.content;
    const told = answer(message);
    if (told) return { ...none, reply: idea ? `${told} Now, how should your agent sound?` : `${told} What should your token be about?`, quickReplies: idea ? TONES : IDEAS };
    if (!idea) {
      const kind = judge(message);
      if (kind === "greeting") return { ...none, reply: "Hi! Tell me about the token you want to launch. A sentence is enough.", quickReplies: IDEAS };
      if (kind === "vague") return { ...none, reply: "Happy to. Give me a character to start from: an animal, an object or a job. Or pick one of these.", quickReplies: IDEAS };
      if (kind === "unnamed") return { ...none, reply: "I like it. Pons only allows the letters A to Z and numbers in a name. What should I call your token?" };
      return { ...none, reply: "I like it. How should its agent sound?", quickReplies: TONES };
    }
    const given = judge(idea) === "unnamed" ? toPonsName(message) : undefined;
    if (given === "") return { ...none, reply: "I need a name in the letters A to Z, or numbers. What should I call your token?" };
    const launch = write(idea, given ? "" : message, given);
    if (!launch) return { ...none, reply: "I need a little more to go on. Describe the character in one sentence." };
    return { reply: `Done. I named it ${launch.name} ($${launch.ticker}), wrote its story and drew its pixel avatar. It has its own little agent too. Want to change anything?`, quickReplies: [], launch, redraw: true };
  }

  const { sprite: _s, avatarSource: _a, ...copy } = current;
  const say = (reply: string, change: Partial<LaunchCopy>, redraw = false): HostTurn => {
    const launch = tidyLaunch({ ...copy, ...change });
    return launch ? { reply, quickReplies: [], launch, redraw } : { ...none, reply: "I couldn't use that. Try different wording." };
  };
  const rename = (name: string) => ({
    name, story: copy.story.replaceAll(copy.name, name), greeting: copy.greeting.replaceAll(copy.name, name),
  });

  const asked = message.match(/\b(?:rename (?:it |this )?to|call it|name it|change the name to)\s+["“]?([^"”.!?\n]{2,32})/i)?.[1];
  const named = toPonsName(asked ?? "");
  if (named) return say(`Renamed. Say hello to ${named} ($${tickerFrom(named)}).`, { ...rename(named), ticker: tickerFrom(named) });
  const ticker = message.match(/\bticker\s+(?:to|should be|is)\s+\$?([A-Za-z0-9]{2,10})\b/i)?.[1];
  if (ticker) return say(`The ticker is now $${ticker.toUpperCase()}.`, { ticker });
  if (/\b(avatar|redraw|picture|look|sprite|draw)\b/i.test(message)) return say("Here is a fresh avatar.", {}, true);
  if (/\bshort/i.test(message) && /\bstory\b/i.test(message)) return say("Trimmed the story.", { story: copy.story.split(/(?<=[.!?])\s+/)[0] });
  if (/\bshort/i.test(message)) {
    const words = copy.name.split(/\s+/);
    const name = words.length > 1 ? words[words.length - 1] : copy.name.length > 5 ? copy.name.slice(0, 5) : copy.name;
    if (name === copy.name) return { ...none, reply: `${name} is already as short as I can make it. You can also type a name under Edit details.` };
    return say(`Shorter it is: ${name}.`, rename(name));
  }
  if (/\b(funn|silli|joke|humor)/i.test(message)) {
    const line = FUNNY.find((f) => !copy.story.includes(f));
    if (!line || copy.story.length + line.length + 1 > LIMITS.story) return { ...none, reply: "That story is as funny as I can make it without a permit." };
    return say("Added a sillier line to the story.", { story: `${copy.story} ${line}` });
  }
  if (/\b(personality|tone|mystical|chaotic|cozy|bold|wise|silly|brave|kind)\b/i.test(message)) {
    const t = toneOf(message, rng(hash(message)));
    return say(`New personality: ${t.traits.join(", ").toLowerCase()}.`, { traits: t.traits, personality: t.voice, greeting: `${t.hello} I'm ${copy.name}.` });
  }
  const told = answer(message);
  if (told) return { ...none, reply: told };
  return { ...none, reply: "I can shorten the name, rename it, change the ticker, make the story funnier, change the personality or redraw the avatar. Which one?", quickReplies: ["Make the name shorter", "Make the story funnier", "Try a different avatar"] };
}

export function scriptedAgent(token: Token, history: ChatMessage[], message: string): string {
  const rand = rng(hash(`${token.id}${history.length}${message}`));
  const m = message.toLowerCase();
  const trait = pick(token.traits, rand).toLowerCase();
  const sentences = token.story.split(/(?<=[.!?])\s+/);
  if (/\b(buy|sell|price|invest|moon|pump|profit|100x|worth|hold)\b/.test(m)) {
    return `I'm ${token.name}, not a financial advisor. I can't see prices and I won't tell you what to buy. Ask me about my story instead?`;
  }
  if (/\b(seed phrase|private key|password)\b/.test(m)) return "Keep that secret, friend. I never need it, and nobody honest will ask for it.";
  if (/\b(who (made|created|built)|creator)\b/.test(m)) return `Sprylo, the AI host, designed me from my creator's idea. The ${trait} part is all mine.`;
  if (/\b(address|contract|launched?)\b/.test(m)) {
    return token.isExample ? "I'm an example token, so my address is only a placeholder. Please don't send anything to it!" : `I launched on Pons, on Robinhood Chain. My contract address is ${token.address}.`;
  }
  if (/\b(hi|hello|hey|gm)\b/.test(m)) return token.greeting;
  if (/\b(story|about you|who are you|where .*from|how did you|how were you)\b/.test(m)) return token.story;
  if (/\b(jokes?|puns?|funny)\b/.test(m)) return `Why did ${token.name} cross the blockchain? To get to the other block. I'm told I was designed to be ${trait}, not funny.`;
  return `${pick([`Speaking as someone officially described as ${trait}:`, "Good question. Here is what I know.", `Hmm. Let me think in a ${trait} way.`], rand)} ${pick(sentences, rand)}`;
}
