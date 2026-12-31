import { useState } from "react";
import {
  emptySlot,
  formats,
  hosts,
  type DiscoveryPick,
  type Episode,
  type Segment,
  type Snapshot,
  type Topic,
} from "../lib/model";
import type { Finding } from "../lib/research";
import { submit, val } from "./forms";
import { Btn, LinkOut, request } from "./ui";
import {
  OwnerChannel,
  StudioImport,
  Trends,
  VideoSearch,
  type Mutate,
  type Run,
} from "./sources";

type Props = {
  data: Snapshot;
  episode: Episode;
  segment: Segment;
  keys: { openai: string; perplexity: string };
  ready: boolean;
  settings: () => void;
  refresh: () => Promise<unknown>;
  add: (topic: Topic) => void;
  finish: (id?: string) => void;
};
type ReviewProps = Props & { pick: DiscoveryPick; run: Run; mutate: Mutate };
function Review({
  pick,
  run,
  mutate,
  data,
  episode,
  segment,
  ready,
  keys,
  settings,
}: ReviewProps) {
  const selected = { id: pick.id, version: pick.version };
  const target = {
    episode: episode.id,
    segment: segment.id,
    revision: data.revision,
  };
  const [confirmation, confirm] = useState<{
    index: number;
    revision: number;
  }>();
  const [remove, ask] = useState(false);
  const [draft, edit] = useState<{ question: string; version: string }>();
  const question = draft?.question ?? pick.question;
  const changed = question.trim() !== pick.question;
  const stale = changed && draft?.version !== pick.version;
  const locked = Boolean(episode.live);
  const matching =
    pick.minutes === segment.minutes && pick.kind === segment.kind;
  function choose(index: number) {
    if (confirmation?.index !== index)
      return (
        <Btn onClick={() => confirm({ index, revision: data.revision })}>
          {index === -1 ? "Use question directly" : "Choose this angle"}
        </Btn>
      );
    const disabled = locked || (index !== -1 && !matching);
    const commit = (destination: string) =>
      run("Saving selection…", () =>
        mutate({
          ...selected,
          ...target,
          revision: confirmation.revision,
          index,
          type: "useAngle",
          destination,
        }),
      );
    return (
      <div className="stack choice">
        <b>{index === -1 ? pick.question : pick.angles[index].title}</b>
        <p>
          {episode.title} · {segment.kind} · {segment.minutes} min ·{" "}
          {segment.lead}
        </p>
        {data.revision !== confirmation.revision ? (
          <p>The studio changed. Cancel and review before choosing again.</p>
        ) : (
          <>
            {disabled && (
              <p>
                {locked
                  ? "This episode is live."
                  : "Generate angles for this segment’s timing or select a matching slot."}
              </p>
            )}
            {!disabled && !episode.story && (
              <div className="group">
                {emptySlot(segment) && (
                  <Btn className="primary" onClick={() => commit("fill")}>
                    Fill selected slot
                  </Btn>
                )}
                <Btn onClick={() => commit("add")}>
                  Add segment (+{segment.minutes} min)
                </Btn>
              </div>
            )}
            <Btn onClick={() => commit("library")}>Save topic to library</Btn>
          </>
        )}
        <Btn className="plain" onClick={() => confirm(undefined)}>
          Cancel
        </Btn>
      </div>
    );
  }
  return (
    <div className="item stack">
      <div className="between">
        <LinkOut href={pick.url}>{pick.origin}</LinkOut>
        <small>
          {pick.host} ·{" "}
          {new Date(pick.published ?? pick.created).toLocaleString()}
        </small>
      </div>
      {pick.format && (
        <label>
          Host-confirmed format
          <select
            disabled={!!pick.chosen}
            value={pick.format}
            onChange={(e) =>
              run("Updating format…", () =>
                mutate({
                  ...selected,
                  type: "formatPick",
                  format: e.target.value,
                }),
              )
            }
          >
            {formats.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
      )}
      {pick.chosen ? (
        <p>Chosen · {pick.chosen}</p>
      ) : (
        <>
          <form
            onSubmit={submit((f) =>
              run("Finding evidence and drafting angles…", async () => {
                await mutate({
                  ...selected,
                  ...target,
                  ...keys,
                  type: "generateAngles",
                  question: val(f, "question"),
                });
                edit(undefined);
              }),
            )}
          >
            <label>
              Shared discussion question
              <textarea
                name="question"
                rows={2}
                required
                maxLength={500}
                value={question}
                onChange={(e) =>
                  edit({
                    question: e.target.value,
                    version: draft?.version ?? pick.version,
                  })
                }
              />
            </label>
            {stale && (
              <p>This pick changed. Latest question · {pick.question}</p>
            )}
            {changed && (
              <div className="group">
                <Btn onClick={() => edit(undefined)}>Use saved question</Btn>
                {stale ? (
                  <Btn
                    onClick={() => edit({ question, version: pick.version })}
                  >
                    Keep draft
                  </Btn>
                ) : (
                  !pick.angles.length && (
                    <Btn
                      disabled={!question.trim()}
                      onClick={() =>
                        run("Saving question…", async () => {
                          await mutate({
                            ...selected,
                            type: "editQuestion",
                            question,
                          });
                          edit(undefined);
                        })
                      }
                    >
                      Save question
                    </Btn>
                  )
                )}
              </div>
            )}
            <small>
              Perplexity and OpenAI receive the question. OpenAI also receives
              timing, previous topic titles and research excerpts.
            </small>
            {ready ? (
              <Btn type="submit" className="primary" disabled={locked || stale}>
                {pick.angles.length
                  ? "Replace angles and reset preferences"
                  : "Research and generate angles"}
              </Btn>
            ) : (
              <Btn onClick={settings}>Connect AI services</Btn>
            )}
          </form>
          {!changed && !pick.angles.length && choose(-1)}
        </>
      )}
      {!!pick.angles.length && (
        <b>
          {pick.kind} · {pick.minutes} min
        </b>
      )}
      {pick.angles.map((a, i) => (
        <div className="stack treatment" key={i}>
          <h3>{a.title}</h3>
          <p>{a.cue}</p>
          <p>{a.difference}</p>
          <div>
            {a.plan.map((beat, j) => (
              <p key={j}>
                {beat.minutes} min · {beat.label}
              </p>
            ))}
          </div>
          {a.evidence.map((source, j) => (
            <div key={j}>
              <small>
                {source.relation} ·{" "}
                <LinkOut href={source.url}>{source.title}</LinkOut>
              </small>
              <p>{source.claim}</p>
              <blockquote>{source.quote}</blockquote>
            </div>
          ))}
          <div className="group">
            {hosts
              .filter((h) => pick.preferences[h] === i)
              .map((h) => (
                <strong key={h}>{h}’s pick</strong>
              ))}
            {!pick.chosen && (
              <>
                <Btn
                  disabled={pick.preferences[data.me!] === i}
                  onClick={() =>
                    run("Saving preference…", () =>
                      mutate({
                        ...selected,
                        type: "preferAngle",
                        index: i,
                        before: pick.preferences[data.me!] ?? null,
                      }),
                    )
                  }
                >
                  Prefer this
                </Btn>
                {choose(i)}
              </>
            )}
          </div>
        </div>
      ))}
      {remove ? (
        <div className="group">
          <Btn
            className="danger"
            onClick={() =>
              run("Removing pick…", () =>
                mutate({ ...selected, type: "removePick" }),
              )
            }
          >
            Remove for both hosts
          </Btn>
          <Btn onClick={() => ask(false)}>Cancel</Btn>
        </div>
      ) : (
        <Btn className="plain" onClick={() => ask(true)}>
          Remove from shortlist
        </Btn>
      )}
    </div>
  );
}
export function Discover(props: Props) {
  const {
    data,
    episode,
    segment,
    ready,
    keys,
    settings,
    refresh,
    add,
    finish,
  } = props;
  const [tab, select] = useState("Google Trends");
  const [seed, search] = useState({ q: "local LLM", geo: "US" });
  const [focus, focusOn] = useState("");
  const [busy, work] = useState("");
  const [error, warn] = useState("");
  const [results, set] = useState<Finding[]>();
  const [active, view] = useState("");
  const options = data.discovery!;
  const picks = data.picks || [];
  const pick = picks.find((p) => p.id === active);
  function change(name: string) {
    select(name);
    warn("");
    view("");
  }
  const run: Run = async (message, task) => {
    if (busy) return;
    work(message);
    warn("");
    try {
      await task();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Try again.");
      await refresh();
    } finally {
      work("");
    }
  };
  const mutate: Mutate = async (action) => {
    const result = await request({ type: "discovery", action });
    await refresh();
    if (action.type === "query") return;
    if (action.type === "useAngle") {
      finish(result.id);
      return;
    }
    select("Shortlist");
    view(result.id || "");
  };
  const tabs = [
    "Google Trends",
    "YouTube",
    "Studio links",
    "Web leads",
    "Shortlist",
  ];
  if (data.me === "Val") tabs.push("My channel");
  return (
    <fieldset disabled={!!busy} className="stack discover">
      <div className="group">
        {tabs.map((name) => (
          <Btn
            key={name}
            className={tab === name ? "selected" : ""}
            onClick={() => change(name)}
          >
            {name}
            {name === "Shortlist" && data.picks
              ? " (" + picks.length + ")"
              : ""}
          </Btn>
        ))}
      </div>
      <small>
        {episode.title} · {segment.title} · {segment.minutes} min
      </small>
      <div className="discover-status" role="status">
        {error || busy}
      </div>
      {tab === "Google Trends" && (
        <Trends
          run={run}
          mutate={mutate}
          search={(q, geo) => {
            search({ q, geo });
            change("YouTube");
          }}
        />
      )}
      {tab === "YouTube" && (
        <VideoSearch
          run={run}
          mutate={mutate}
          available={options.youtube}
          seed={seed}
          queries={data.queries || []}
        />
      )}
      {tab === "Studio links" && <StudioImport run={run} mutate={mutate} />}
      {tab === "My channel" && (
        <OwnerChannel run={run} configured={options.oauth} />
      )}
      {tab === "Web leads" && (
        <>
          {ready ? (
            <form
              onSubmit={submit(() =>
                run("Finding web leads…", async () => {
                  const response = await request({
                    type: "discover",
                    focus,
                    episode: episode.id,
                    segment: segment.id,
                    ...keys,
                  });
                  set(response.findings);
                }),
              )}
            >
              <label>
                Web search focus
                <input
                  maxLength={500}
                  value={focus}
                  onChange={(e) => focusOn(e.target.value)}
                  placeholder="New local AI releases this week"
                />
              </label>
              <Btn type="submit" className="primary">
                Find topics
              </Btn>
            </form>
          ) : (
            <Btn onClick={settings}>Connect AI services</Btn>
          )}
          {results?.length === 0 && (
            <p>No verified excerpts. Try a different focus.</p>
          )}
          {results?.map((r, i) => (
            <div className="item stack" key={i}>
              <b>{r.title}</b>
              <p>{r.cue}</p>
              <blockquote>{r.quote}</blockquote>
              <LinkOut href={r.url}>{r.publisher}</LinkOut>
              <div className="group">
                <Btn
                  onClick={() =>
                    run("Saving lead…", () =>
                      mutate({
                        type: "web",
                        question: r.cue.slice(0, 500),
                        url: r.url,
                      }),
                    )
                  }
                >
                  Shortlist
                </Btn>
                <Btn
                  disabled={!!episode.live || !!episode.story}
                  onClick={() =>
                    add({
                      title: r.title,
                      cue: r.cue,
                      url: r.url,
                      origin: "Discovery",
                    })
                  }
                >
                  Add to rundown
                </Btn>
              </div>
            </div>
          ))}
        </>
      )}
      {tab === "Shortlist" && (
        <>
          {!data.picks ? (
            <p>Loading shared picks…</p>
          ) : pick ? (
            <>
              <Btn onClick={() => view("")}>All shared picks</Btn>
              <Review
                {...props}
                key={pick.id}
                pick={pick}
                run={run}
                mutate={mutate}
              />
            </>
          ) : (
            <>
              {!picks.length && (
                <p>Save a trend, video or web lead to review it together.</p>
              )}
              {picks.map((p) => (
                <div className="item stack" key={p.id}>
                  <small>
                    {p.host} · {p.origin} {p.format && " · " + p.format}
                  </small>
                  <h3>{p.question}</h3>
                  <div className="between">
                    <LinkOut href={p.url}>Open original</LinkOut>
                    <Btn onClick={() => view(p.id)}>
                      {p.chosen
                        ? "View choice"
                        : p.angles.length
                          ? "Compare angles"
                          : "Review pick"}
                    </Btn>
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
