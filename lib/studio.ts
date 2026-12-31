import { parseChapters } from "./chapters";
import { isDeepStrictEqual } from "node:util";
import { details, takeKey, timing } from "./model";
import { z } from "zod";
import { draftSchema, roles, storyLead, type Draft } from "./story";
import {
  balance,
  context,
  hosts,
  leads,
  libraryTopics,
  type Episode,
  minutes,
  newSegment,
  topicOf,
  type Show,
  type Host,
} from "./model";

export class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const id = z.string().min(1).max(100);
const label = z.string().trim().min(1).max(180);
const text = z.string().max(10000);
const url = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(4000)]);
const duration = z.number().int().min(1).max(600);
const slot = z.object({
  kind: label,
  lead: z.enum(leads),
  minutes: duration,
  locked: z.boolean(),
});
const topic = z.object({
  title: label,
  cue: text,
  url,
  origin: z.string().max(240).optional(),
});
const item = { episode: id, segment: id };
const actions = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("createStory"),
    id: z.uuid(),
    episode: id,
    segment: id.optional(),
    draft: draftSchema,
  }),
  z.object({
    type: z.literal("editStory"),
    episode: id,
    version: id,
    draft: draftSchema,
  }),
  z.object({
    type: z.literal("import"),
    title: label,
    url: url.refine(Boolean),
    lines: z.string().max(25000),
    excluded: z.array(url).max(100),
  }),
  z.object({
    type: z.literal("create"),
    title: label,
    target: duration,
    slots: z.array(slot).min(1).max(60),
  }),
  z.object({
    type: z.literal("format"),
    title: label,
    target: duration,
    slots: z.array(slot).min(1).max(60),
  }),
  z.object({
    type: z.literal("episode"),
    episode: id,
    title: label,
    target: duration,
    before: text,
  }),
  z.object({ type: z.literal("add"), episode: id, slot, topic }),
  z.object({
    type: z.literal("edit"),
    ...item,
    slot,
    topic,
    before: z.string(),
    fill: z.boolean().optional(),
  }),
  z.object({ type: z.literal("script"), ...item, value: text, before: text }),
  z.object({
    type: z.literal("move"),
    ...item,
    delta: z.number().int(),
    before: text,
  }),
  z.object({ type: z.literal("remove"), ...item, before: z.string() }),
  z.object({ type: z.literal("balance"), episode: id, before: text }),
  z.object({
    type: z.literal("take"),
    ...item,
    position: z.string().trim().max(180),
    summary: text,
    before: z.string(),
  }),
  z.object({
    type: z.literal("source"),
    ...item,
    title: label,
    url: url.refine(Boolean),
    claim: text,
    quote: text,
    relation: label,
    date: z.string().max(100),
    context: z.string(),
  }),
  z.object({ type: z.literal("pin"), ...item, id, pinned: z.boolean() }),
  z.object({
    type: z.literal("live"),
    episode: id,
    command: z.enum([
      "start",
      "pause",
      "resume",
      "next",
      "back",
      "handoff",
      "takeover",
      "end",
    ]),
    version: z.string(),
    revision: z.number(),
  }),
]);
export function conflict(): never {
  throw new RequestError(
    "This changed on another device. Your draft is still here. Review the latest version before saving again.",
    409,
  );
}
function writeStory(e: Episode, d: Draft) {
  const { brief, opening, debate } = d;
  const prior = e.story?.debate;
  const changedDebate =
    prior &&
    (prior.claim !== debate.claim ||
      prior.positions !== debate.positions ||
      !isDeepStrictEqual(prior.sideA, debate.sideA) ||
      !isDeepStrictEqual(prior.sideB, debate.sideB));
  e.story = { brief, opening, debate, version: crypto.randomUUID() };
  e.target = d.runtime;
  e.title = d.title;
  e.complete = false;
  e.segments = d.segments.map(({ minutes, locked, cue, ...story }, i) => {
    const kind = roles[i];
    const slot = { minutes, locked, kind, lead: storyLead(opening, i) };
    const segment = e.segments[i] ?? newSegment(slot);
    if (
      changedDebate ||
      segment.cue !== cue ||
      !isDeepStrictEqual(segment.story, story)
    ) {
      segment.evidenceVersion = crypto.randomUUID();
      for (const evidence of segment.evidence) evidence.pinned = false;
    }
    return { ...segment, ...slot, title: kind, cue, story };
  });
}
export function apply(
  show: Show,
  input: unknown,
  host: Host,
  online: Host[],
  revision: number,
  now = Date.now(),
) {
  const a = actions.parse(input);
  if (a.type === "createStory") {
    const existing = show.episodes.find((e) => e.id === a.id);
    if (existing) {
      if (!existing.story) return conflict();
      return existing.id;
    }
    const parent = show.episodes.find((e) => e.id === a.episode);
    if (!parent || parent.live) return conflict();
    const topics = a.segment
      ? parent.segments.filter(
          (s) =>
            s.id === a.segment &&
            !s.story &&
            (s.title !== s.kind || s.cue || s.url),
        )
      : libraryTopics(show);
    const { topic, question, link } = a.draft.brief;
    if (
      !topics.some(
        (t) => t.title.trim() === topic && t.cue === question && t.url === link,
      )
    )
      return conflict();
    const episode: Episode = {
      id: a.id,
      title: a.draft.title,
      target: a.draft.runtime,
      complete: false,
      segments: [],
    };
    writeStory(episode, a.draft);
    show.episodes.unshift(episode);
    return episode.id;
  }
  if (a.type === "import") {
    const { topics, errors } = parseChapters(
      a.title,
      a.url,
      a.lines,
      show.imported,
    );
    if (errors.length) throw new RequestError(errors[0]);
    const selected = topics.filter((t) => !a.excluded.includes(t.url));
    if (!selected.length)
      throw new RequestError("These chapters are already in the library.");
    show.imported = [...selected, ...(show.imported || [])];
    return;
  }
  if (a.type === "format" || a.type === "create") {
    const id = crypto.randomUUID();
    const base = { id, title: a.title, target: a.target };
    if (a.type === "format") {
      if (minutes(a.slots) !== a.target)
        throw new RequestError("Balance the format first.");
      show.formats.push({ ...base, slots: a.slots });
    } else
      show.episodes.unshift({
        ...base,
        segments: a.slots.map((s) => newSegment(s)),
        complete: false,
      });
    return id;
  }
  const e = show.episodes.find((row) => row.id === a.episode);
  if (!e) throw new RequestError("Episode unavailable.");
  if (a.type === "live") {
    const l = e.live;
    if (a.command === "start") {
      if (l || a.revision !== revision) conflict();
      e.live = {
        recording: crypto.randomUUID(),
        controller: host,
        started: now,
        index: 0,
        elapsed: 0,
        version: crypto.randomUUID(),
      };
      e.complete = false;
      return;
    }
    if (!l || l.version !== a.version) return conflict();
    if (a.command === "takeover") {
      if (online.includes(l.controller))
        throw new RequestError("The controller is still connected.");
      l.controller = host;
    } else {
      if (l.controller !== host)
        throw new RequestError("Only the current controller can do that.", 403);
      switch (a.command) {
        case "end":
          delete e.live;
          e.complete = true;
          return;
        case "pause":
          if (l.started !== null) l.elapsed += now - l.started;
          l.started = null;
          break;
        case "resume":
          l.started ??= now;
          break;
        case "handoff":
          l.controller = host === "Val" ? "Peter" : "Val";
          break;
        case "next":
        case "back":
          l.index = Math.max(
            0,
            Math.min(
              e.segments.length - 1,
              l.index + (a.command === "next" ? 1 : -1),
            ),
          );
          l.elapsed = 0;
          if (l.started !== null) l.started = now;
      }
    }
    l.version = crypto.randomUUID();
    return;
  }
  if (e.live) throw new RequestError("This script is locked during recording.");
  if (a.type === "editStory") {
    if (
      e.story?.version !== a.version ||
      !isDeepStrictEqual(e.story.brief, a.draft.brief)
    )
      return conflict();
    writeStory(e, a.draft);
    return e.id;
  }
  if (
    e.story &&
    ["episode", "edit", "add", "remove", "balance", "move"].includes(a.type)
  )
    throw new RequestError(
      "Use Edit story to change this seven-segment draft.",
    );
  e.complete = false;
  if (a.type === "episode") {
    if (a.before !== JSON.stringify([e.title, e.target])) conflict();
    e.title = a.title;
    e.target = a.target;
    return;
  }
  if (a.type === "add") {
    const s = newSegment(a.slot, a.topic);
    e.segments.push(s);
    return s.id;
  }
  if (a.type === "balance") {
    if (a.before !== timing(e)) conflict();
    const result = balance(e.segments, e.target);
    if (!result)
      throw new RequestError("Unlock more time or increase the target.");
    e.segments.forEach((s, i) => (s.minutes = result[i]));
    return;
  }
  const index = e.segments.findIndex((s) => s.id === a.segment);
  const s = e.segments[index];
  if (!s) throw new RequestError("Segment was removed.");
  switch (a.type) {
    case "move": {
      if (a.before !== timing(e)) conflict();
      const next = index + a.delta;
      if (next >= 0 && next < e.segments.length) {
        e.segments.splice(index, 1);
        e.segments.splice(next, 0, s);
      }
      break;
    }
    case "remove":
      if (a.before !== JSON.stringify(s)) conflict();
      if (e.segments.length < 2)
        throw new RequestError("Keep at least one segment.");
      e.segments.splice(index, 1);
      break;
    case "edit":
      if (a.before !== details(s)) conflict();
      if (
        a.fill &&
        (s.script || s.evidence.length || Object.keys(s.takes).length)
      )
        conflict();
      Object.assign(s, a.slot, topicOf(a.topic));
      break;
    case "script":
      if (a.before !== s.script) conflict();
      s.script = a.value;
      break;
    case "take":
      if (a.before !== takeKey(s, host)) conflict();
      s.takes[host] = { position: a.position, summary: a.summary };
      break;
    case "source":
      if (
        !s.evidence.some(
          (x) =>
            x.url === a.url && x.context === a.context && x.claim === a.claim,
        )
      ) {
        s.evidence.push({
          id: crypto.randomUUID(),
          url: a.url,
          title: a.title,
          quote: a.quote,
          claim: a.claim,
          context: a.context,
          relation: a.relation,
          date: a.date,
          pinned: false,
        });
      }
      break;
    case "pin": {
      const source = s.evidence.find((x) => x.id === a.id);
      if (!source || source.context !== context(s)) return conflict();
      source.pinned = a.pinned;
    }
  }
}
