import { useState, useEffect, useRef } from "react";
import { ArrowLeft, Sparkles, Plus } from "lucide-react";
import {
  hosts,
  type Episode,
  type Segment,
  type Topic,
  type Host,
  type Snapshot,
} from "../lib/model";
import {
  setupSchema,
  readStory,
  roles,
  storyLead,
  allocate,
  type Brief,
  type Draft,
} from "../lib/story";
import { Btn, LinkOut, request } from "./ui";
import { StoryEditor, Schedule, Debate, type Run } from "./story-editor";
import type { Save } from "./forms";

type Props = {
  data: Snapshot;
  episode: Episode;
  segment: Segment;
  topic?: Topic;
  keys: { openai: string; perplexity: string };
  configure: (keys: Props["keys"]) => void;
  save: Save;
};
type Choice = Pick<Draft, "title" | "debate">;

export function StorySummary({
  episode,
  segment,
}: {
  episode: Episode;
  segment: Segment;
}) {
  const part = segment.story!;
  const draft = readStory(episode);
  return (
    <div className="stack story-summary">
      <p className="choice">
        <b>Debate</b> · {draft.debate.claim}
      </p>
      <b>Talking points</b>
      <ul>
        {part.points.map((point, i) => (
          <li key={i}>{point}</li>
        ))}
      </ul>
      {hosts.map((host) => (
        <p key={host}>
          <b>{host} prepares</b> · {part[host]}
        </p>
      ))}
      {part.citations.map(({ source, quote }, i) => {
        const s = draft.brief.sources[source];
        return (
          <blockquote key={i}>
            “{quote}” {s.url && <LinkOut href={s.url}>Check source</LinkOut>}
          </blockquote>
        );
      })}
      {part.needs.map((need, i) => (
        <p key={i}>[FIND SOURCE: {need}]</p>
      ))}
      {part.handoff && (
        <p className="choice">
          <b>Handoff</b> · {part.handoff}
        </p>
      )}
      <details>
        <summary>Episode brief and alternatives</summary>
        <p>
          {draft.brief.topic} · {draft.brief.insight}
        </p>
        {draft.brief.link && (
          <LinkOut href={draft.brief.link}>Original topic</LinkOut>
        )}
        <Debate debate={draft.debate} />
        <b>Alternative claims</b>
        {draft.debate.alternatives.map((a) => (
          <p key={a}>{a}</p>
        ))}
      </details>
    </div>
  );
}

function BriefForm({
  brief,
  change,
  run,
  perplexity,
  episode,
  data,
  segment,
  library,
}: {
  brief: Brief;
  change: (patch: Partial<Brief>) => void;
  run: Run;
  perplexity: string;
  episode: Episode;
  data: Snapshot;
  segment: Segment;
  library: boolean;
}) {
  const [query, setQuery] = useState(
    (brief.question || brief.topic).slice(0, 700),
  );
  const [results, setResults] = useState<Brief["sources"]>([]);
  const suggested = [
    ...new Set([
      ...data.episodes.filter((e) => e.id !== episode.id).map((e) => e.title),
      ...(data.imported || []).flatMap((t) => (t.origin ? [t.origin] : [])),
    ]),
  ];
  const sources = brief.sources;
  const add = (source: Brief["sources"][number]) =>
    change({ sources: [...sources, source] });
  const existing = library
    ? []
    : segment.evidence
        .filter((s) => s.quote)
        .map((s) => ({ url: s.url, excerpt: s.quote.slice(0, 2500) }));
  return (
    <>
      <label>
        YouTube Studio audience insight
        <textarea
          value={brief.insight}
          maxLength={1500}
          rows={3}
          placeholder="What are your viewers trying to decide? Summarize it in your own words."
          onChange={(e) => change({ insight: e.target.value })}
        />
      </label>
      <div className="source-grid">
        {hosts.map((host) => (
          <label key={host}>
            {host}’s position (optional)
            <textarea
              value={brief[host]}
              maxLength={1000}
              placeholder="Leave unassigned"
              onChange={(e) => change({ [host]: e.target.value })}
            />
            {!library && segment.takes[host] && (
              <button
                className="textbutton"
                onClick={() => {
                  const take = segment.takes[host]!;
                  change({
                    [host]: [take.position, take.summary]
                      .filter(Boolean)
                      .join(" — ")
                      .slice(0, 1000),
                  });
                }}
              >
                Use shared take
              </button>
            )}
          </label>
        ))}
      </div>
      <label>
        Related past episodes (optional)
        <textarea
          maxLength={2000}
          value={brief.past}
          onChange={(e) => change({ past: e.target.value })}
          placeholder="Name the episode and what you already covered."
        />
      </label>
      <select
        aria-label="Add related episode"
        value=""
        onChange={(e) =>
          change({
            past: [brief.past, e.target.value]
              .filter(Boolean)
              .join("\n")
              .slice(0, 2000),
          })
        }
      >
        <option value="">Add from episode history…</option>
        {suggested.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      <section className="stack treatment">
        <h3>Review sources (optional)</h3>
        <label>
          Perplexity search
          <input
            maxLength={700}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <Btn
          disabled={!query.trim()}
          onClick={() =>
            run("Searching for support and counterexamples…", async () => {
              const response = await request({
                type: "storyResearch",
                step: "search",
                query,
                perplexity,
              });
              setResults(response.sources);
              if (!response.sources.length)
                throw Error(
                  "No usable excerpts. Try another search or continue.",
                );
            })
          }
        >
          Search for evidence
        </Btn>
        {[...existing, ...results].map((source, i) => {
          const added = sources.some(
            (s) => s.url === source.url && s.excerpt === source.excerpt,
          );
          return (
            <details key={i} className="item">
              <summary>
                {i < existing.length ? "From Research" : "Search result"} ·{" "}
                {source.url}
              </summary>
              <p className="preserve">{source.excerpt}</p>
              <div className="between">
                <LinkOut href={source.url}>Check original</LinkOut>
                <Btn
                  disabled={added || sources.length >= 12}
                  onClick={() => add(source)}
                >
                  {added ? "Selected" : "Use excerpt"}
                </Btn>
              </div>
            </details>
          );
        })}
        {sources.map((s, i) => {
          const update = (patch: Partial<typeof s>) =>
            change({
              sources: sources.map((item, j) =>
                i === j ? { ...s, ...patch } : item,
              ),
            });
          return (
            <div key={i} className="stack item">
              <div className="between">
                <b>Selected source {i + 1}</b>
                <button
                  className="textbutton"
                  onClick={() =>
                    change({ sources: sources.filter((_, j) => j !== i) })
                  }
                >
                  Remove
                </button>
              </div>
              <label>
                Source URL (optional)
                <input
                  type="url"
                  value={s.url}
                  onChange={(e) => update({ url: e.target.value })}
                />
              </label>
              <label>
                Excerpt or supplied facts
                <textarea
                  rows={4}
                  maxLength={2500}
                  value={s.excerpt}
                  onChange={(e) => update({ excerpt: e.target.value })}
                />
              </label>
            </div>
          );
        })}
        <Btn
          disabled={sources.length >= 12}
          onClick={() => add({ url: "", excerpt: "" })}
        >
          <Plus />
          Add source manually
        </Btn>
      </section>
    </>
  );
}

export function StoryBuilder({
  episode,
  segment,
  topic,
  keys,
  configure,
  data,
  save,
}: Props) {
  const editing = !!episode.story && !topic;
  const source = topic || segment;
  const [id] = useState(() => crypto.randomUUID());
  const [setup, setSetup] = useState({
    brief: {
      topic: source.title,
      question: source.cue,
      link: source.url,
      insight: "",
      Peter: "",
      Val: "",
      past: "",
      sources: [],
    } as Brief,
    opening:
      episode.segments[0].lead === "Both"
        ? ("Val" as const)
        : episode.segments[0].lead,
    runtime: episode.target,
  });
  const [choices, setChoices] = useState<Choice[]>();
  const [draft, setDraft] = useState<Draft | undefined>(() =>
    editing ? readStory(episode) : undefined,
  );
  const [busy, working] = useState("");
  const [error, warn] = useState("");
  const current = data.episodes.find((e) => e.id === episode.id)!;
  const run: Run = async (message, operation) => {
    working(message);
    warn("");
    try {
      await operation();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Retry this step.");
    } finally {
      working("");
    }
  };
  const times = allocate(setup.runtime);
  const step = draft
    ? "Review seven segments"
    : choices
      ? "Choose the debate"
      : "Episode brief";
  const container = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    container.current?.closest("dialog")?.scrollTo(0, 0);
  }, [step]);
  const back = () => {
    if (
      draft &&
      !window.confirm(
        "Discard this outline and its edits? Choosing a claim will generate a new outline.",
      )
    )
      return;
    warn("");
    if (draft) setDraft(undefined);
    else setChoices(undefined);
  };
  return (
    <fieldset
      ref={container}
      disabled={!!busy || !!current.live}
      className="discover stack story"
    >
      <div className="between">
        <b>{step}</b>
        {!editing && (draft || choices) && (
          <Btn className="plain" onClick={back}>
            <ArrowLeft />
            {draft ? "Back to claims" : "Back to brief"}
          </Btn>
        )}
      </div>
      {current.live && <p>This episode is live. Editing is locked.</p>}
      {busy && (
        <p className="discover-status" role="status">
          {busy}
        </p>
      )}
      {error && (
        <p className="discover-status" role="alert">
          {error}
        </p>
      )}
      {!data.ai && (
        <details className="item">
          <summary>
            AI settings ·{" "}
            {keys.openai ? "OpenAI key entered" : "OpenAI required to generate"}
          </summary>
          <div className="stack">
            <p>Personal keys stay in this tab until refresh or sign-out.</p>
            <label>
              OpenAI API key
              <input
                type="password"
                autoComplete="off"
                value={keys.openai}
                onChange={(e) =>
                  configure({ ...keys, openai: e.target.value.trim() })
                }
              />
            </label>
            <label>
              Perplexity API key (optional)
              <input
                type="password"
                autoComplete="off"
                value={keys.perplexity}
                onChange={(e) =>
                  configure({ ...keys, perplexity: e.target.value.trim() })
                }
              />
            </label>
          </div>
        </details>
      )}
      {draft ? (
        <StoryEditor
          initial={draft}
          editing={editing}
          episode={episode}
          current={current}
          selected={editing ? episode.segments.indexOf(segment) : 0}
          run={run}
          openai={keys.openai}
          commit={(value, version) =>
            save(
              editing
                ? {
                    type: "editStory",
                    episode: episode.id,
                    version,
                    draft: value,
                  }
                : {
                    type: "createStory",
                    episode: episode.id,
                    segment: topic ? undefined : segment.id,
                    id,
                    draft: value,
                  },
            )
          }
        />
      ) : choices ? (
        <>
          {choices.map(({ title, debate }, i) => (
            <section key={i} className="stack item">
              <small>
                {i ? "Alternative " + i : "Suggested"} · {title}
              </small>
              <Debate debate={debate} />
              <Btn
                className="primary"
                onClick={() =>
                  run("Building the seven-segment story…", async () => {
                    const { segments } = await request({
                      type: "storyResearch",
                      step: "outline",
                      openai: keys.openai,
                      ...setup,
                      debate,
                    });
                    setDraft({ ...setup, title, debate, segments });
                  })
                }
              >
                Use this claim
              </Btn>
            </section>
          ))}
        </>
      ) : (
        <>
          <div className="choice">
            <h3>{source.title}</h3>
            <p>{source.cue}</p>
            {source.url && <LinkOut href={source.url}>Original topic</LinkOut>}
          </div>
          <Schedule
            {...setup}
            update={(patch) => setSetup({ ...setup, ...patch })}
          />
          {times ? (
            <details>
              <summary>Preview timing and leads</summary>
              {roles.map((role, i) => (
                <p key={role}>
                  {i + 1}. {role} · {times[i]} min ·{" "}
                  {storyLead(setup.opening, i)}
                </p>
              ))}
            </details>
          ) : (
            <p>Choose 7–600 whole minutes.</p>
          )}
          <BriefForm
            brief={setup.brief}
            change={(patch) =>
              setSetup({ ...setup, brief: { ...setup.brief, ...patch } })
            }
            run={run}
            perplexity={keys.perplexity}
            episode={episode}
            data={data}
            segment={segment}
            library={!!topic}
          />
          <p className="muted">
            OpenAI receives this brief and selected excerpts. Both hosts can see
            the brief, links and story when you create the separate draft.
          </p>
          <Btn
            className="primary"
            onClick={() =>
              run("Finding three debate claims…", async () => {
                const checked = setupSchema.safeParse(setup);
                if (!checked.success)
                  throw Error(
                    "Enter the audience insight, a runtime of 7–600 whole minutes and an excerpt for each selected source. Check any URLs.",
                  );
                const response = await request({
                  type: "storyResearch",
                  step: "debate",
                  ...checked.data,
                  openai: keys.openai,
                });
                setChoices(response.choices);
              })
            }
          >
            <Sparkles />
            Find the debate
          </Btn>
        </>
      )}
    </fieldset>
  );
}
