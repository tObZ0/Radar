export type Sprite = {
  /** Soft background tint shown behind the sprite. */
  bg: string;
  palette: string[];
  /** Square grid. "." is transparent, "a" is palette[0], "b" is palette[1], ... */
  rows: string[];
};

export const CATEGORIES = ["animals", "robots", "food", "space", "fantasy", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export type AvatarSource = "image" | "sprite";

/** Everything Sprylo writes about a token, before an avatar is drawn. */
export type LaunchCopy = {
  name: string;
  ticker: string;
  tagline: string;
  story: string;
  category: Category;
  traits: string[];
  personality: string;
  avatarDescription: string;
  greeting: string;
  suggestions: string[];
};

export type Launch = LaunchCopy & {
  sprite: Sprite;
  avatarSource: AvatarSource;
};

export type ChatMessage = { id: string; role: "user" | "assistant"; content: string };

export type Draft = {
  id: string;
  status: "chatting" | "ready" | "published";
  launch: Launch | null;
  tokenSlug: string | null;
  updatedAt: number;
};

export type Token = Launch & {
  id: string;
  slug: string;
  address: string;
  /** The wallet that proved it launched the token. */
  owner: string | null;
  isExample: boolean;
  featured: boolean;
  createdAt: number;
};

export const FILTERS = ["all", "new", "chatted", "animals", "robots", "food"] as const;
export type Filter = (typeof FILTERS)[number];

export const SORTS = ["newest", "oldest", "name"] as const;
export type Sort = (typeof SORTS)[number];

export type HostReply = {
  draft: Draft;
  message: ChatMessage;
  quickReplies: string[];
  updated: boolean;
  demo: boolean;
  notice: string | null;
};
