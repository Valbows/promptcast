import { notesHidden, setNotesHidden } from "../lib/reader";
import { useState, useEffect } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Radio,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  clock,
  context,
  hosts,
  type Episode,
  type Snapshot,
} from "../lib/model";
import { Btn, LinkOut } from "./ui";

export function LiveView({
  episode: e,
  state,
  offset,
  offline,
  back,
  act,
}: {
  episode: Episode;
  state: Snapshot;
  offset: number;
  offline: boolean;
  back: () => void;
  act: (cmd: string) => void;
}) {
  const l = e.live!;
  const [browse, setBrowse] = useState<number | null>(null);
  const [now, tick] = useState(Date.now());
  const [hide, setHide] = useState(() => notesHidden(state.me!));
  const [size, resize] = useState(20);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const i = browse ?? l.index;
  const s = e.segments[i];
  const lead = l.controller === state.me;
  const elapsed =
    l.elapsed + (l.started ? Math.max(0, now + offset - l.started) : 0);
  const left = e.segments[l.index].minutes * 60 - Math.floor(elapsed / 1000);
  const next = e.segments[i + 1];
  return (
    <div className="live">
      <div className="between">
        <Btn onClick={back}>
          <ArrowLeft />
          Planner
        </Btn>
        <strong className="group">
          <Radio /> {l.controller} controls the script
        </strong>
        <div className="group">
          <Btn onClick={() => resize(Math.max(16, size - 2))}>A−</Btn>
          <Btn onClick={() => resize(Math.min(36, size + 2))}>A+</Btn>
          <Btn
            onClick={() => {
              setNotesHidden(state.me!, !hide);
              setHide(!hide);
            }}
          >
            {hide ? <Eye /> : <EyeOff />}
            {hide ? "Show notes" : "Hide notes"}
          </Btn>
        </div>
      </div>
      <div className="panel livecard" style={{ fontSize: size }}>
        <div className="between">
          <small>
            {browse === null ? "ON AIR" : "BROWSING"} · {i + 1} /{" "}
            {e.segments.length} ·{" "}
            {s.lead === "Both" ? "Both lead" : s.lead + " leads"}
          </small>
          <b className={left < 0 ? "over time" : "time"}>
            {l.started ? "" : "Paused · "}
            {clock(left)}
          </b>
        </div>
        <h1>{s.title}</h1>
        {e.story && (
          <p>
            <b>Debate</b> · {e.story.debate.claim}
          </p>
        )}
        <p>{s.cue}</p>
        {s.story && (
          <ul>
            {s.story.points.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        )}
        {s.story && (
          <details>
            <summary>Host prep and source needs</summary>
            {hosts.map((h) => (
              <p key={h}>
                <b>{h}</b> · {s.story![h]}
              </p>
            ))}
            {s.story.needs.map((need, i) => (
              <p key={i}>[FIND SOURCE: {need}]</p>
            ))}
          </details>
        )}
        <p className="preserve">{s.script}</p>
        {hosts.map(
          (h) =>
            s.takes[h] && (
              <p key={h}>
                <b>
                  {h} · {s.takes[h]?.position}
                </b>
                <br />
                {s.takes[h]?.summary}
              </p>
            ),
        )}
        {s.evidence
          .filter((x) => x.pinned && x.context === context(s))
          .map((x) => (
            <p key={x.id}>
              {x.claim} <LinkOut href={x.url}>{x.title}</LinkOut>
            </p>
          ))}
        {!hide && state.notes[s.id] && (
          <p className="personal preserve">
            <b>My notes</b>
            <br />
            {state.notes[s.id]}
          </p>
        )}
        {s.story?.handoff && (
          <p>
            <b>Handoff</b> · {s.story.handoff}
          </p>
        )}
        {next && (
          <p className="muted">
            Up next · {next.lead} — {next.title}
          </p>
        )}
        <div className="group">
          <Btn disabled={!i} onClick={() => setBrowse(i - 1)}>
            Read previous
          </Btn>
          {browse !== null && (
            <Btn onClick={() => setBrowse(null)}>Follow live</Btn>
          )}
          <Btn disabled={!next} onClick={() => setBrowse(i + 1)}>
            Read ahead
          </Btn>
        </div>
      </div>
      <fieldset className="group controls" disabled={offline}>
        {lead ? (
          <>
            <Btn disabled={l.index === 0} onClick={() => act("back")}>
              <ChevronLeft />
              Back
            </Btn>
            <Btn onClick={() => act(l.started ? "pause" : "resume")}>
              {l.started ? <Pause /> : <Play />}
              {l.started ? "Pause" : "Resume"}
            </Btn>
            <Btn
              className="primary"
              disabled={l.index === e.segments.length - 1}
              onClick={() => {
                setBrowse(null);
                act("next");
              }}
            >
              Next segment
              <ChevronRight />
            </Btn>
            <Btn onClick={() => act("handoff")}>
              Hand off to {state.me === "Val" ? "Peter" : "Val"}
            </Btn>
            <Btn
              className="danger"
              onClick={() => {
                if (confirm("End this recording session for both hosts?"))
                  act("end");
              }}
            >
              End session
            </Btn>
          </>
        ) : !state.online.includes(l.controller) ? (
          <Btn onClick={() => act("takeover")}>Take control</Btn>
        ) : (
          <span>
            Following {l.controller} · {e.segments[l.index].title}
          </span>
        )}
      </fieldset>
    </div>
  );
}
