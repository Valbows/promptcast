import type { StoryInfo, StoryNotes } from "./story";

export const hosts = ["Val", "Peter"] as const;
export const leads = [...hosts, "Both"] as const;
export type Host = (typeof hosts)[number];
export type Slot = {
  kind: string;
  minutes: number;
  lead: (typeof leads)[number];
  locked: boolean;
};
export type Format = {
  id: string;
  title: string;
  target: number;
  slots: Slot[];
};
export type Topic = {
  title: string;
  cue: string;
  url: string;
  origin?: string;
};
export type Take = { position: string; summary: string };
export type Evidence = {
  id: string;
  title: string;
  url: string;
  quote: string;
  claim: string;
  relation: string;
  context: string;
  pinned: boolean;
  date: string;
};
export type Segment = Slot &
  Topic & {
    id: string;
    script: string;
    takes: Partial<Record<Host, Take>>;
    evidence: Evidence[];
    story?: StoryNotes;
    evidenceVersion?: string;
  };
export type Live = {
  recording?: string;
  controller: Host;
  index: number;
  started: number | null;
  elapsed: number;
  version: string;
};
export type Episode = {
  id: string;
  title: string;
  target: number;
  segments: Segment[];
  story?: StoryInfo;
  live?: Live;
  complete: boolean;
};
export type Angle = {
  title: string;
  cue: string;
  difference: string;
  plan: { label: string; minutes: number }[];
  evidence: Omit<Evidence, "id" | "pinned" | "context">[];
};
export const formats = ["Unconfirmed", "Video", "Short"] as const;
export type PickSource = {
  url: string;
  origin: string;
  format?: (typeof formats)[number];
  published?: number;
};
export type DiscoveryPick = PickSource & {
  id: string;
  host: Host;
  question: string;
  created: number;
  version: string;
  angles: Angle[];
  preferences: Partial<Record<Host, number>>;
  minutes?: number;
  kind?: string;
  chosen?: string;
};
export type Show = {
  picks?: DiscoveryPick[];
  queries?: string[];
  imported?: Topic[];
  episodes: Episode[];
  formats: Format[];
};
export type Snapshot = Show & {
  discovery?: { youtube: boolean; oauth: boolean };
  me: Host | null;
  registered: Host[];
  inviteOnly: boolean;
  previewOnly?: boolean;
  online: Host[];
  notes: Record<string, string>;
  now: number;
  ai: boolean;
  revision: number;
};
export const kinds = [
  "Intro",
  "Hot topics",
  "Deep dive",
  "Discussion",
  "Practical",
  "Outro",
  "Cold open",
  "The question",
  "Opening positions",
  "Reality test",
  "Hardest challenge",
  "Verdict",
];
export const positions = ["In favor", "Skeptical", "It depends", "Exploring"];
export const minutes = (slots: Pick<Slot, "minutes">[]) =>
  slots.reduce((sum, s) => sum + s.minutes, 0);
export function clock(seconds: number) {
  const n = Math.abs(Math.floor(seconds));
  return (
    (seconds < 0 ? "−" : "") +
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
export function context(s: Segment) {
  return JSON.stringify([
    s.title,
    s.cue,
    ...(s.evidenceVersion ? [s.evidenceVersion] : []),
    ...hosts.map((h) => [s.takes[h]?.position, s.takes[h]?.summary]),
  ]);
}
export function balance(slots: Slot[], target: number) {
  const flex = slots.filter((s) => !s.locked);
  let available = target - minutes(slots.filter((s) => s.locked));
  if (!flex.length || available < flex.length) return null;
  let weight = minutes(flex);
  let count = flex.length;
  return slots.map((s) => {
    if (s.locked) return s.minutes;
    const value = Math.max(
      1,
      Math.min(
        available - count + 1,
        Math.round((s.minutes * available) / weight),
      ),
    );
    available -= value;
    weight -= s.minutes;
    count--;
    return value;
  });
}
export function slotOf({ kind, minutes, lead, locked }: Slot) {
  return { kind, minutes, lead, locked };
}
export function emptySlot(s: Segment) {
  return (
    s.title === s.kind &&
    !s.url &&
    !s.cue &&
    !s.script &&
    !s.evidence.length &&
    !Object.keys(s.takes).length
  );
}
export function topicOf({ title, cue, url, origin }: Topic) {
  return { title, cue, url, origin };
}
export function newSegment(slot: Slot, topic?: Topic): Segment {
  return {
    ...slotOf(slot),
    ...(topic ? topicOf(topic) : { title: slot.kind, cue: "", url: "" }),
    script: "",
    id: crypto.randomUUID(),
    evidence: [],
    takes: {},
  };
}
export const slot = (
  kind: string,
  minutes: number,
  lead: Slot["lead"] = "Val",
  locked = false,
): Slot => ({ kind, minutes, lead, locked });
const slots = [
  slot("Intro", 3, "Val", true),
  slot("Hot topics", 8, "Peter"),
  slot("Deep dive", 18, "Val"),
  slot("Discussion", 14, "Peter"),
  slot("Practical", 12, "Val"),
  slot("Outro", 5, "Peter", true),
];
export const starterFormats: Format[] = [
  { id: "deep", title: "Deep dive", target: 60, slots },
  {
    id: "weekly",
    title: "Weekly roundup",
    target: 30,
    slots: [
      slot("Intro", 2),
      slot("Hot topics", 8, "Peter"),
      slot("Hot topics", 8),
      slot("Discussion", 10, "Peter"),
      slot("Outro", 2),
    ],
  },
  {
    id: "debate",
    title: "Two perspectives",
    target: 45,
    slots: [
      slot("Intro", 3),
      slot("Deep dive", 12, "Peter"),
      slot("Discussion", 18),
      slot("Practical", 10, "Peter"),
      slot("Outro", 2),
    ],
  },
];
const rundown = [
  [
    "Opening & introductions",
    "What would you want a local model to learn about your work?",
    "Welcome to System Prompt. Today we’re asking when it’s worth training a model of your own.",
  ],
  [
    "What’s new in local AI?",
    "Which recent releases make it easier to customize a model at home?",
    "Pick one release each. Compare hardware needs and who benefits.",
  ],
  [
    "How fine-tuning works",
    "What actually changes when you fine-tune a local model, and how is that different from giving it a better prompt?",
    "Val opens with a customer email example. Peter walks through the training loop. Compare the model’s answers before and after training, then hand off to the cost discussion.",
  ],
  [
    "Is it worth the effort?",
    "When would you invest in training instead of better prompts or retrieval?",
    "Each host makes a case. What evidence would change your mind?",
  ],
  [
    "A real-world use case",
    "How would a small business use a local model to sort customer emails?",
    "Outline the data, evaluation and privacy checks. Ask what the average user can do today.",
  ],
  [
    "Takeaways & sign-off",
    "What should listeners try first?",
    "Share one experiment each and a question for the next episode.",
  ],
];
export const archive: Topic[] = [
  {
    title: "AI software factories",
    cue: "What would a software factory change for an engineering team?",
    origin: "Episode 33",
    url: "https://devmesh.tech/podcast/ai-software-factories-the-future-of",
  },
  ...(
    [
      [68, "Coding agents vs. software factories"],
      [204, "Local implementation and frontier review"],
      [446, "Ten ways to keep the coder honest"],
      [716, "Specification drift and agent side quests"],
      [1228, "Software factories and AI ROI"],
      [1506, "Defining progress and convergence"],
      [2001, "From implementation to draft PR"],
      [2307, "Can factories be too restrictive?"],
      [2544, "The business economics of software factories"],
      [2944, "Running software factories locally"],
      [3071, "Who maintains AI-generated software?"],
    ] as const
  ).map(([start, title]) => ({
    title,
    cue:
      "What has changed since we covered " +
      title.toLowerCase().replace(/\?$/, "") +
      "?",
    origin: "Episode 35 · " + clock(start),
    url: "https://www.youtube.com/watch?v=D7xdbQ_SFpU&t=" + start + "s",
  })),
];
export function libraryTopics(show: Show): Topic[] {
  return [
    ...(show.imported || []),
    ...show.episodes.flatMap((episode) =>
      episode.story
        ? [
            {
              title: episode.story.brief.topic,
              cue: episode.story.debate.claim,
              url: episode.story.brief.link,
              origin: episode.title,
            },
          ]
        : episode.segments
            .filter((seg) => seg.title !== seg.kind || seg.cue || seg.url)
            .map((seg) => ({ ...topicOf(seg), origin: episode.title })),
    ),
    ...archive,
  ];
}
export function initialShow(): Show {
  return {
    formats: starterFormats,
    episodes: [
      {
        id: "fine-tuning",
        title: "Fine-tuning for everyday users",
        target: 60,
        complete: false,
        segments: rundown.map(([title, cue, script], i) => ({
          ...newSegment(slots[i], { title, cue, url: "" }),
          id: "draft-" + i,
          script,
        })),
      },
    ],
  };
}
export function details(s: Segment) {
  return JSON.stringify([
    s.title,
    s.cue,
    s.url,
    s.kind,
    s.lead,
    s.minutes,
    s.locked,
  ]);
}
export function timing(e: Episode) {
  return JSON.stringify([
    e.target,
    e.segments.map((s) => [s.id, s.minutes, s.locked]),
  ]);
}
export function takeKey(s: Segment, h: Host) {
  return JSON.stringify([s.takes[h]?.position, s.takes[h]?.summary]);
}
