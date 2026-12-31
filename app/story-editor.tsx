import { useState } from "react";
import { Sparkles } from "lucide-react";
import { hosts, minutes, type Episode, type Host } from "../lib/model";
import {
  allocate,
  draftSchema,
  readStory,
  missingSources,
  roles,
  storyLead,
  type Draft,
  type StoryPart,
} from "../lib/story";
import { Btn, LinkOut, request } from "./ui";
export type Run = (message: string, operation: () => Promise<void>) => void;
export function Debate({ debate: d }: { debate: Draft["debate"] }) {
  return (
    <div className="story-debate stack">
      <div>
        <small>Debate claim</small>
        <h3>{d.claim}</h3>
      </div>
      <p>
        <b>Why this audience cares</b> · {d.audience}
      </p>
      <div className="source-grid">
        {[d.sideA, d.sideB].map((side, i) => (
          <div key={i} className="item">
            <small>Side {i === 0 ? "A" : "B"}</small>
            <p>
              <b>{side.position}</b>
            </p>
            <p>{side.reason}</p>
            <p>
              <b>Strongest challenge</b> · {side.challenge}
            </p>
          </div>
        ))}
      </div>
      <p>{d.positions || "Both sides are unassigned."}</p>
      {d.followUp && (
        <p>
          <b>Follow-up</b> · {d.followUp}
        </p>
      )}
    </div>
  );
}

export function Schedule({
  runtime,
  opening,
  update,
}: {
  runtime: number;
  opening: Host;
  update: (patch: Partial<Pick<Draft, "runtime" | "opening">>) => void;
}) {
  return (
    <div className="source-grid">
      <label>
        Runtime in minutes
        <input
          type="number"
          min={7}
          max={600}
          value={runtime || ""}
          onChange={(e) => update({ runtime: Number(e.target.value) })}
        />
      </label>
      <label>
        Opening host
        <select
          value={opening}
          onChange={(e) => update({ opening: e.target.value as Host })}
        >
          {hosts.map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

type Props = {
  initial: Draft;
  editing: boolean;
  episode: Episode;
  current: Episode;
  selected: number;
  run: Run;
  openai: string;
  commit: (draft: Draft, version?: string) => Promise<void>;
};
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join("\n");
  if (typeof value === "object" && value)
    return Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, field]) => name + " · " + text(field))
      .join("\n");
  return String(value);
}
function compare(before: Draft, after: Draft) {
  const changes: { name: string; old: string; next: string }[] = [];
  function check(group: string, left: object, right: object) {
    for (const [key, value] of Object.entries(left)) {
      const other = right[key as keyof typeof right];
      if (text(value) !== text(other))
        changes.push({
          name: group + " · " + key,
          old: text(value),
          next: text(other),
        });
    }
  }
  const { segments, brief, debate, ...header } = before;
  check("Episode", header, after);
  check("Debate", debate, after.debate);
  segments.forEach((s, i) => check(roles[i], s, after.segments[i]));
  return changes;
}
function Changes({ before, after }: { before: Draft; after: Draft }) {
  return (
    <div className="stack">
      <small>Before → Proposed</small>
      {compare(before, after).map((c) => (
        <div key={c.name}>
          <b>{c.name}</b>
          <div className="source-grid">
            <p className="preserve muted">{c.old || "Empty"}</p>
            <p className="preserve choice">{c.next || "Empty"}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
function EditorLine({
  label,
  value,
  update,
}: {
  label: string;
  value: string;
  update: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <textarea
        rows={2}
        value={value}
        maxLength={600}
        onChange={(e) => update(e.target.value)}
      />
    </label>
  );
}
function Frame({
  draft,
  update,
}: {
  draft: Draft;
  update: (v: Draft) => void;
}) {
  const d = draft.debate;
  const set = (patch: Partial<typeof d>) =>
    update({ ...draft, debate: { ...d, ...patch } });
  return (
    <details className="item">
      <summary>Debate and audience · {d.claim}</summary>
      <div className="stack">
        <p>
          <b>{draft.brief.topic}</b> · {draft.brief.insight}
        </p>
        {draft.brief.link && (
          <LinkOut href={draft.brief.link}>Original topic</LinkOut>
        )}
        {hosts.map(
          (h) =>
            draft.brief[h] && (
              <p key={h}>
                {h} supplied · {draft.brief[h]}
              </p>
            ),
        )}
        <EditorLine
          label="Debate claim"
          value={d.claim}
          update={(claim) => set({ claim })}
        />
        <EditorLine
          label="Why this audience cares"
          value={d.audience}
          update={(audience) => set({ audience })}
        />
        <div className="source-grid">
          {(["sideA", "sideB"] as const).map((side, i) => (
            <div key={side} className="stack">
              <b>Side {i === 0 ? "A" : "B"}</b>
              {(["position", "reason", "challenge"] as const).map(
                (field, j) => (
                  <EditorLine
                    key={field}
                    label={
                      [
                        "Position",
                        "Strongest reason",
                        "Evidence that hurts it most",
                      ][j]
                    }
                    value={d[side][field]}
                    update={(v) => set({ [side]: { ...d[side], [field]: v } })}
                  />
                ),
              )}
            </div>
          ))}
        </div>
        <EditorLine
          label="Host positions (blank means unassigned)"
          value={d.positions}
          update={(positions) => set({ positions })}
        />
        {draft.brief.past && <p>Related coverage · {draft.brief.past}</p>}
        <EditorLine
          label="Previous episode and new angle"
          value={d.followUp}
          update={(followUp) => set({ followUp })}
        />
        {d.alternatives.map((a, i) => (
          <EditorLine
            key={i}
            label={"Alternative claim " + (i + 1)}
            value={a}
            update={(v) =>
              set({
                alternatives: d.alternatives.map((value, j) =>
                  i === j ? v : value,
                ),
              })
            }
          />
        ))}
        {draft.brief.sources.map((s, i) => (
          <blockquote key={i}>
            {s.excerpt} {s.url && <LinkOut href={s.url}>Original</LinkOut>}
          </blockquote>
        ))}
      </div>
    </details>
  );
}
function PartEditor({
  part,
  index,
  draft,
  patch,
  revise,
}: {
  part: StoryPart;
  index: number;
  draft: Draft;
  patch: (v: Partial<StoryPart>) => void;
  revise: (message: string) => void;
}) {
  const [instruction, setInstruction] = useState("");
  return (
    <div className="stack">
      <div className="source-grid">
        <label>
          Minutes
          <input
            type="number"
            min={1}
            max={600}
            value={part.minutes || ""}
            onChange={(e) =>
              patch({ minutes: Number(e.target.value), locked: true })
            }
          />
        </label>
        <label className="group">
          <input
            type="checkbox"
            checked={part.locked}
            onChange={(e) => patch({ locked: e.target.checked })}
          />
          Fixed when rebalancing
        </label>
      </div>
      <EditorLine
        label="Discussion question"
        value={part.cue}
        update={(cue) => patch({ cue })}
      />
      <label>
        Talking points · 2–4, one per line
        <textarea
          rows={5}
          value={part.points.join("\n")}
          onChange={(e) => patch({ points: e.target.value.split("\n") })}
        />
      </label>
      <div className="source-grid">
        <EditorLine
          label="Peter prepares"
          value={part.Peter}
          update={(Peter) => patch({ Peter })}
        />
        <EditorLine
          label="Val prepares"
          value={part.Val}
          update={(Val) => patch({ Val })}
        />
      </div>
      {part.citations.map((c, i) => {
        const source = draft.brief.sources[c.source];
        return (
          <blockquote key={i}>
            “{c.quote}”{" "}
            {source.url && <LinkOut href={source.url}>Check original</LinkOut>}
            <Btn
              className="plain"
              onClick={() =>
                patch({ citations: part.citations.filter((_, j) => i !== j) })
              }
            >
              Remove excerpt
            </Btn>
          </blockquote>
        );
      })}
      <label>
        Sources needed · one per line
        <textarea
          rows={2}
          value={part.needs.join("\n")}
          placeholder="What should you look for?"
          onChange={(e) =>
            patch({ needs: e.target.value ? e.target.value.split("\n") : [] })
          }
        />
      </label>
      {index !== 6 && (
        <EditorLine
          label="Handoff to next segment · start with But or So"
          value={part.handoff}
          update={(handoff) => patch({ handoff })}
        />
      )}
      <details>
        <summary>Request a change to {roles[index]}</summary>
        <div className="stack">
          <label>
            What should change in this segment?
            <textarea
              maxLength={1200}
              placeholder="Replace the demo with a cost comparison."
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </label>
          <Btn
            disabled={!instruction.trim()}
            onClick={() => revise(instruction)}
          >
            <Sparkles />
            Preview edit and handoffs
          </Btn>
        </div>
      </details>
    </div>
  );
}

function validate(draft: Draft) {
  const parsed = draftSchema.safeParse(draft);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  if (issue.code === "custom") throw Error(issue.message);
  const path = issue.path.map((p) => String(p));
  const label =
    path[0] === "segments"
      ? roles[Number(path[1])] + " · " + path[2]
      : path.join(" · ");
  throw Error(
    "Check " +
      label +
      ". Use one line per field and 2–4 talking points. " +
      issue.message,
  );
}
export function StoryEditor({
  initial,
  editing,
  current,
  episode,
  selected,
  run,
  commit,
  openai,
}: Props) {
  const [base, setBase] = useState(episode);
  const [draft, setDraft] = useState(initial);
  const [preview, show] = useState<Draft>();
  const [full, setFull] = useState(false);
  const [review, reviewChanges] = useState(false);
  const original = editing ? readStory(base) : initial;
  const stale = editing && current.story?.version !== base.story?.version;
  const total = minutes(draft.segments);
  const needs = missingSources(draft);
  const balanced = allocate(
    draft.runtime,
    draft.segments.map((s) => (s.locked ? s.minutes : null)),
  );
  const update = (index: number, patch: Partial<StoryPart>) =>
    setDraft({
      ...draft,
      segments: draft.segments.map((s, i) =>
        index === i ? { ...s, ...patch } : s,
      ),
    });
  function revise(index: number, instruction: string) {
    run("Updating this segment and its handoffs…", async () => {
      const value = validate(draft);
      const { part, incoming, timing } = await request({
        type: "storyResearch",
        step: "revise",
        draft: value,
        index,
        instruction,
        openai,
      });
      value.segments[index] = part;
      if (timing) value.segments.forEach((s, i) => (s.minutes = timing[i]));
      if (index > 0) value.segments[index - 1].handoff = incoming;
      show(value);
      setFull(false);
    });
  }
  function rebalance() {
    if (!balanced) return;
    show({
      ...draft,
      segments: draft.segments.map((s, i) => ({ ...s, minutes: balanced[i] })),
    });
    setFull(false);
  }
  if (preview)
    return (
      <>
        <h3>Proposed changes</h3>
        <Changes before={draft} after={preview} />
        <label className="group">
          <input
            type="checkbox"
            checked={full}
            onChange={(e) => setFull(e.target.checked)}
          />
          Show full template
        </label>
        {full && (
          <div className="stack">
            <h3>{preview.title}</h3>
            <Debate debate={preview.debate} />
            <b>Alternative claims</b>
            {preview.debate.alternatives.map((claim, i) => (
              <p key={i}>{claim}</p>
            ))}
            {preview.segments.map((s, i) => (
              <div className="item" key={i}>
                <b>
                  {i + 1}. {roles[i]} · {s.minutes} min ·{" "}
                  {storyLead(preview.opening, i)}
                </b>
                <p>{s.cue}</p>
                <ul>
                  {s.points.map((p, j) => (
                    <li key={j}>{p}</li>
                  ))}
                </ul>
                <p>Peter prepares · {s.Peter}</p>
                <p>Val prepares · {s.Val}</p>
                {s.needs.map((n, j) => (
                  <p key={j}>[FIND SOURCE: {n}]</p>
                ))}
                <p>{s.handoff}</p>
              </div>
            ))}
            <b>Total minutes · {minutes(preview.segments)}</b>
            <b>Sources still to find</b>
            {missingSources(preview).map((n) => (
              <p key={n}>[FIND SOURCE: {n}]</p>
            ))}
          </div>
        )}
        <div className="between">
          <Btn onClick={() => show(undefined)}>Discard proposal</Btn>
          <Btn
            className="primary"
            onClick={() => {
              setDraft(preview);
              show(undefined);
            }}
          >
            Apply to preview
          </Btn>
        </div>
      </>
    );
  return (
    <>
      {stale && (
        <section className="stack item">
          <strong>
            The story changed. Compare the latest save (left) with your draft
            (right).
          </strong>
          <Changes before={readStory(current)} after={draft} />
          <div className="group">
            <Btn
              onClick={() => {
                setDraft(readStory(current));
                setBase(current);
              }}
            >
              Use latest save
            </Btn>
            <Btn
              onClick={() => {
                setBase(current);
                reviewChanges(true);
              }}
            >
              Keep my draft for review
            </Btn>
          </div>
        </section>
      )}
      <label>
        Episode title
        <input
          value={draft.title}
          maxLength={180}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        />
      </label>
      <Schedule
        runtime={draft.runtime}
        opening={draft.opening}
        update={(patch) => setDraft({ ...draft, ...patch })}
      />
      <Frame draft={draft} update={setDraft} />
      {draft.segments.map((part, i) => (
        <details key={i} className="item" open={selected === i}>
          <summary>
            {i + 1}. {roles[i]} · {part.minutes} min · Lead:{" "}
            {storyLead(draft.opening, i)}
          </summary>
          <PartEditor
            part={part}
            index={i}
            draft={draft}
            patch={(v) => update(i, v)}
            revise={(message) => revise(i, message)}
          />
        </details>
      ))}
      <div className="between">
        <strong>
          Total minutes · {total} / {draft.runtime}
        </strong>
        {total !== draft.runtime && (
          <Btn disabled={!balanced} onClick={rebalance}>
            Preview rebalance
          </Btn>
        )}
      </div>
      {!balanced && (
        <p>
          Check the runtime and fixed minutes. Allow at least one minute per
          segment or unlock another segment.
        </p>
      )}
      <div>
        <b>Sources still to find</b>
        {needs.length ? (
          needs.map((n) => <p key={n}>[FIND SOURCE: {n}]</p>)
        ) : (
          <p>No outstanding requests.</p>
        )}
      </div>
      {editing && review && <Changes before={original} after={draft} />}
      <div className="between">
        {editing ? (
          <Btn onClick={() => reviewChanges(!review)}>
            {review ? "Hide changes" : "Compare changes"}
          </Btn>
        ) : (
          <p>Creates a separate episode for both hosts.</p>
        )}
        <Btn
          className="primary"
          disabled={stale || !balanced || total !== draft.runtime}
          onClick={() =>
            run("Saving story…", () =>
              commit(validate(draft), base.story?.version),
            )
          }
        >
          {editing ? "Save story" : "Create episode draft"}
        </Btn>
      </div>
    </>
  );
}
