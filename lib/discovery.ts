import { z } from "zod";
import {
  context,
  emptySlot,
  formats,
  newSegment,
  slot,
  type Show,
  type Host,
  type PickSource,
  type DiscoveryPick,
} from "./model";
import { conflict, RequestError } from "./studio";
import { generateAngles } from "./research";
import { country, trends } from "./trends";
import { publicVideos, videoId, videoUrl } from "./youtube";

const question = z.string().trim().min(1).max(500);
const id = z.string().min(1).max(100);
const selected = { id, version: id };
const target = { episode: id, segment: id, revision: z.number().int() };
const link = z.url({ protocol: /^https?$/ }).max(4000);
const actions = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("query"),
    query: z.string().trim().min(1).max(200),
    remove: z.boolean(),
  }),
  z.object({
    type: z.literal("videos"),
    links: z.array(link).min(1).max(10),
    source: z.enum([
      "Studio outlier",
      "Studio recent upload",
      "YouTube search",
      "Manual link",
    ]),
    format: z.enum(formats),
    question,
  }),
  z.object({
    type: z.literal("trend"),
    geo: country,
    query: z.string().max(200),
    published: z.number(),
    question,
  }),
  z.object({ type: z.literal("web"), url: link, question }),
  z.object({ type: z.literal("removePick"), ...selected }),
  z.object({ type: z.literal("editQuestion"), ...selected, question }),
  z.object({
    type: z.literal("formatPick"),
    ...selected,
    format: z.enum(formats),
  }),
  z.object({
    type: z.literal("generateAngles"),
    ...selected,
    ...target,
    question,
    openai: z.string().max(500),
    perplexity: z.string().max(500),
  }),
  z.object({
    type: z.literal("preferAngle"),
    ...selected,
    index: z.number().int(),
    before: z.number().int().nullable(),
  }),
  z.object({
    type: z.literal("useAngle"),
    ...selected,
    ...target,
    index: z.number().int().min(-1),
    destination: z.enum(["fill", "add", "library"]),
  }),
]);
type Mutation = (show: Show, revision: number) => string | undefined;
function getPick(show: Show, a: { id: string; version: string }) {
  const pick = show.picks?.find((p) => p.id === a.id);
  if (!pick || pick.version !== a.version) return conflict();
  return pick;
}
function editable(show: Show, a: { id: string; version: string }) {
  const pick = getPick(show, a);
  if (pick.chosen) return conflict();
  return pick;
}
function destination(
  show: Show,
  a: { episode: string; segment: string; revision: number },
  revision: number,
) {
  const episode = show.episodes.find((e) => e.id === a.episode);
  const segment = episode?.segments.find((s) => s.id === a.segment);
  if (!episode || !segment || a.revision !== revision) return conflict();
  if (episode.live)
    throw new RequestError("This script is locked during recording.");
  return { episode, segment };
}
function savePicks(
  sources: PickSource[],
  question: string,
  host: Host,
): Mutation {
  return (show) => {
    const picks = (show.picks ??= []);
    const fresh = sources.filter(
      (s) => !picks.some((p) => p.url === s.url && p.published === s.published),
    );
    if (!fresh.length)
      throw new RequestError("Already in the shared shortlist.");
    if (fresh.length + picks.length > 40)
      throw new RequestError(
        "Remove older picks to keep the shortlist under 40.",
      );
    const created = fresh.map((source): DiscoveryPick => ({
      ...source,
      question,
      host,
      id: crypto.randomUUID(),
      version: crypto.randomUUID(),
      created: Date.now(),
      angles: [],
      preferences: {},
    }));
    picks.unshift(...created);
    return created[0].id;
  };
}
// Do network work outside the transaction. Only the returned mutation runs under the studio lock.
export async function prepareDiscovery(
  show: Show,
  revision: number,
  input: unknown,
  host: Host,
): Promise<Mutation> {
  const a = actions.parse(input);
  switch (a.type) {
    case "query":
      return (current) => {
        const queries = (current.queries ??= []);
        if (a.remove) current.queries = queries.filter((q) => q !== a.query);
        else if (!queries.includes(a.query)) {
          if (queries.length >= 20)
            throw new RequestError("Remove a saved search first.");
          queries.push(a.query);
        }
        return undefined;
      };
    case "videos": {
      const ids = [...new Set(a.links.map(videoId))];
      const verify =
        Boolean(process.env.YOUTUBE_API_KEY?.trim()) &&
        a.source !== "Manual link";
      if (!verify && a.source === "YouTube search")
        throw new RequestError("Use a manual link.");
      if (verify && (await publicVideos(ids)).length !== ids.length)
        throw new RequestError(
          "One or more videos are unavailable or private. Check the links.",
        );
      return savePicks(
        ids.map((id) => ({
          url: videoUrl(id),
          origin: a.source + (verify ? "" : " · unverified"),
          format: a.format,
        })),
        a.question,
        host,
      );
    }
    case "trend": {
      const trend = (await trends(a.geo)).value.find(
        (t) => t.query === a.query && t.published === a.published,
      );
      if (!trend)
        throw new RequestError("This trend has left the feed. Refresh Trends.");
      return savePicks(
        [
          {
            url: trend.url,
            origin: "Google Trends · " + trend.geo + " · " + trend.query,
            published: trend.published,
          },
        ],
        a.question,
        host,
      );
    }
    case "web":
      return savePicks([{ url: a.url, origin: "Web lead" }], a.question, host);
    case "removePick":
      return (current) => {
        getPick(current, a);
        current.picks = current.picks?.filter((p) => p.id !== a.id);
        return undefined;
      };
    case "formatPick":
      return (current) => {
        const pick = editable(current, a);
        if (!pick.format) throw new RequestError("Select a video.");
        pick.format = a.format;
        pick.version = crypto.randomUUID();
        return pick.id;
      };
    case "editQuestion":
      return (current) => {
        const pick = editable(current, a);
        if (pick.angles.length) return conflict();
        pick.question = a.question;
        pick.version = crypto.randomUUID();
        return pick.id;
      };
    case "generateAngles": {
      editable(show, a);
      const {
        episode,
        segment: { minutes, kind },
      } = destination(show, a, revision);
      const angles = await generateAngles(
        show,
        episode,
        a.question,
        kind,
        minutes,
        a,
      );
      return (current, latest) => {
        destination(current, a, latest);
        const pick = editable(current, a);
        Object.assign(pick, {
          question: a.question,
          minutes,
          kind,
          angles,
          preferences: {},
          version: crypto.randomUUID(),
        });
        return pick.id;
      };
    }
    case "preferAngle":
      return (current) => {
        const pick = editable(current, a);
        if (
          !pick.angles[a.index] ||
          (pick.preferences[host] ?? null) !== a.before
        )
          return conflict();
        pick.preferences[host] = a.index;
        return pick.id;
      };
    case "useAngle":
      return (current, latest) => {
        const pick = editable(current, a);
        const angle = pick.angles[a.index];
        if (!angle && a.index !== -1) return conflict();
        const topic = {
          title: angle?.title || pick.question.slice(0, 180),
          cue: angle?.cue || pick.question,
          url: pick.url,
          origin: pick.origin,
        };
        if (a.revision !== latest) return conflict();
        let result;
        if (a.destination === "library") {
          current.imported = [topic, ...(current.imported || [])];
        } else {
          const { episode, segment } = destination(current, a, latest);
          if (episode.story)
            throw new RequestError(
              "Save this topic to the library or select a different episode.",
            );
          if (
            angle &&
            (segment.minutes !== pick.minutes || segment.kind !== pick.kind)
          )
            throw new RequestError(
              "Select a matching segment or regenerate for this timing.",
            );
          const fill = a.destination === "fill";
          if (fill && !emptySlot(segment)) return conflict();
          const dest = fill
            ? segment
            : newSegment(slot(segment.kind, segment.minutes, segment.lead));
          Object.assign(dest, topic);
          if (angle) {
            // Keep proposed durations on the angle. The rundown can be rebalanced later.
            dest.script = angle.plan.map((beat) => beat.label).join("\n");
            dest.evidence = angle.evidence.map((source) => ({
              ...source,
              id: crypto.randomUUID(),
              context: context(dest),
              pinned: false,
            }));
          }
          if (!fill) episode.segments.push(dest);
          episode.complete = false;
          result = dest.id;
        }
        pick.chosen = topic.title;
        pick.version = crypto.randomUUID();
        return result;
      };
  }
}
