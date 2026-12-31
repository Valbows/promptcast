import { z } from "zod";
import { hosts, type Host, type Episode, type Slot, minutes } from "./model";

export const roles = [
  "Cold open",
  "The question",
  "Opening positions",
  "Reality test",
  "Hardest challenge",
  "Verdict",
  "Outro",
] as const;
const weights = [5, 10, 18, 21, 23, 18, 5];
const presets: Record<number, number[]> = {
  30: [2, 3, 6, 6, 6, 5, 2],
  45: [2, 5, 8, 9, 10, 8, 3],
  60: [3, 6, 10, 13, 14, 11, 3],
};

// Allocate the remaining minutes to the largest rounding deficits. The
// one-minute floor can also leave a surplus on very short episodes.
export function allocate(
  runtime: number,
  fixed: (number | null)[] = roles.map(() => null),
) {
  if (!Number.isInteger(runtime) || runtime < 7 || runtime > 600) return null;
  const desired = presets[runtime] || weights;
  let available = runtime;
  let totalWeight = 0;
  const free: number[] = [];
  for (let i = 0; i < roles.length; i++) {
    const value = fixed[i];
    if (value === null) {
      free.push(i);
      totalWeight += desired[i];
    } else {
      if (!Number.isInteger(value) || value < 1) return null;
      available -= value;
    }
  }
  if (available < free.length || (!free.length && available)) return null;
  const exact = desired.map(
    (w, i) => fixed[i] ?? (available * w) / totalWeight,
  );
  const result = exact.map((n) => Math.max(1, Math.floor(n)));
  let delta = runtime - result.reduce((a, b) => a + b, 0);
  while (delta) {
    const step = Math.sign(delta);
    const options = free.filter((i) => step > 0 || result[i] > 1);
    const score = (i: number) => step * (exact[i] - result[i]);
    const next = options.reduce((best, i) =>
      score(i) > score(best) ? i : best,
    );
    result[next] += step;
    delta -= step;
  }
  return result;
}
export function storyLead(opening: Host, index: number): Slot["lead"] {
  if (index === 2 || index === 5) return "Both";
  if (index === 1 || index === 4) return opening === "Val" ? "Peter" : "Val";
  return opening;
}
const line = z
  .string()
  .trim()
  .min(1)
  .max(600)
  .regex(/^\S[^\r\n]*$/);
const url = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(4000)]);
export const sourceSchema = z.object({
  url,
  excerpt: z.string().trim().min(1).max(2500),
});
export const briefSchema = z.object({
  topic: z.string().trim().min(1).max(180),
  question: z.string().max(10000),
  link: url,
  insight: z.string().trim().min(1).max(1500),
  Peter: z.string().max(1000),
  Val: z.string().max(1000),
  past: z.string().max(2000),
  sources: z.array(sourceSchema).max(12),
});
const side = z.object({ position: line, reason: line, challenge: line });
export const debateSchema = z
  .object({
    claim: line,
    audience: line,
    sideA: side,
    sideB: side,
    alternatives: z.array(line).length(2),
    positions: z.string().trim().max(600),
    followUp: z.string().trim().max(600),
  })
  .refine(
    (d) =>
      new Set([d.claim, ...d.alternatives].map((s) => s.toLowerCase())).size ===
      3,
    "Choose three distinct claims.",
  );
export const handoffPattern = /^(But|So),?[ \t]+\S[^\n\r]*$/;
export const contentSchema = z.object({
  cue: line,
  points: z.array(line).min(2).max(4),
  Peter: line,
  Val: line,
  needs: z.array(line).max(5),
  citations: z
    .array(
      z.object({
        source: z.number().int().nonnegative(),
        quote: z.string().trim().min(12).max(600),
      }),
    )
    .max(3),
  handoff: z.string().trim().max(600),
});
export const segmentSchema = contentSchema.extend({
  minutes: z.number().int().min(1).max(600),
  locked: z.boolean(),
});
export const setupSchema = z.object({
  brief: briefSchema,
  runtime: z.number().int().min(7).max(600),
  opening: z.enum(hosts),
});
export const draftSchema = setupSchema
  .extend({
    title: z.string().trim().min(1).max(180),
    debate: debateSchema,
    segments: z.array(segmentSchema).length(7),
  })
  .superRefine((d, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (minutes(d.segments) !== d.runtime)
      issue("Balance the seven segments to the runtime.");
    if (d.brief.past.trim() && !d.debate.followUp)
      issue("Name the related episode and the new angle.");
    for (const [i, s] of d.segments.entries()) {
      if (
        i === 6
          ? s.handoff !== ""
          : !handoffPattern.test(s.handoff)
      )
        issue(
          roles[i] + ": use a single But or So handoff, except for the outro.",
        );
      if (
        s.citations.some(
          (c) => !d.brief.sources[c.source]?.excerpt.includes(c.quote),
        )
      )
        issue(
          roles[i] + ": check the quoted excerpt against the selected source.",
        );
    }
  });
export type Brief = z.infer<typeof briefSchema>;
export type Draft = z.infer<typeof draftSchema>;
export type StoryPart = Draft["segments"][number];
export type StoryNotes = Omit<StoryPart, "minutes" | "locked" | "cue">;
export type StoryInfo = Pick<Draft, "debate" | "brief" | "opening"> & {
  version: string;
};
export function readStory(e: Episode): Draft {
  const { opening, brief, debate } = e.story!;
  return structuredClone({
    opening,
    brief,
    debate,
    title: e.title,
    runtime: e.target,
    segments: e.segments.map((s) => ({
      ...s.story!,
      minutes: s.minutes,
      locked: s.locked,
      cue: s.cue,
    })),
  });
}
export function missingSources(d: Draft) {
  const needs = d.segments.flatMap((s) => [
    ...s.needs.map((n) => markers(n)[0] || n),
    ...[s.cue, ...s.points, s.Peter, s.Val, s.handoff].flatMap(markers),
  ]);
  const debate = d.debate;
  const more = [
    d.title,
    debate.claim,
    debate.audience,
    debate.positions,
    debate.followUp,
    ...debate.alternatives,
    ...Object.values(debate.sideA),
    ...Object.values(debate.sideB),
  ];
  return [
    ...new Set(
      [...needs, ...more.flatMap(markers)].map((s) => s.trim()).filter(Boolean),
    ),
  ];
}
function markers(text: string) {
  return Array.from(
    text.matchAll(/\[FIND SOURCE:\s*([^\]]+)\]/gi),
    (m) => m[1],
  );
}
