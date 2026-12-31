"use client";
import { useEffect, useState, useRef } from "react";
import { TooltipProvider, setTheme } from "@devin/ds-kit";
import {
  AudioLines,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  Headphones,
  Layers,
  Library,
  Lock,
  LogIn,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Plus,
  Radio,
  Search,
  Settings2,
  Sparkles,
  SquareStack,
  Users,
  X,
  ArrowRight,
  ArrowLeft,
  Play,
  GripVertical,
} from "lucide-react";
import {
  libraryTopics,
  kinds,
  context,
  hosts,
  slotOf,
  balance,
  timing,
  minutes,
  clock,
  positions,
  slot,
  type Format,
  type Host,
  type Topic,
  type Snapshot,
  type Segment,
  type Episode,
} from "../lib/model";
import type { Finding } from "../lib/research";
import { Modal, Btn, Avatar, Kind, LinkOut, request } from "./ui";
import {
  submit,
  val,
  FormatEditor,
  NewEpisode,
  SegmentForm,
  TextEditor,
  TakeForm,
} from "./forms";
import { ImportChapters } from "./import";
import { rememberReader, resumeReader } from "../lib/reader";
import { LiveView } from "./live";
import { Discover } from "./discover";
import { StoryBuilder, StorySummary } from "./story";

const nav = [
  ["Episodes", Headphones],
  ["Topic library", Library],
  ["Formats", SquareStack],
] as const;
const tabs = [
  ["Story", Sparkles],
  ["Host takes", Users],
  ["Research", Search],
  ["Script", FileText],
] as const;
type Popup = {
  name: string;
  s: Segment;
  e: Episode;
  topic?: Topic;
  format?: Format;
  position?: string;
  host?: Host;
  note: string;
  invitation?: { host: Host; code: string };
};
export default function Page() {
  return (
    <TooltipProvider>
      <Studio />
    </TooltipProvider>
  );
}
function Studio() {
  const [state, set] = useState<Snapshot>();
  const [offline, disconnect] = useState(false);
  const [view, go] = useState("planner");
  const [tab, selectTab] = useState("Host takes");
  const [eid, setEid] = useState("");
  const [sid, setSid] = useState("draft-2");
  const [modal, setModal] = useState<Popup>();
  const discovering = useRef(false);
  discovering.current = modal?.name === "Discover topics";
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const [profile, chooseHost] = useState<Host>("Val");
  const [search, filter] = useState("");
  const [keys, configure] = useState({ openai: "", perplexity: "" });
  const [results, findings] = useState<Finding[] | null>(null);
  const offset = useRef(0);
  const sequence = useRef(0);
  const previous = useRef<Host | null | undefined>(undefined);
  const detail = useRef<HTMLDivElement>(null);
  const drag = useRef("");
  async function refresh() {
    const id = ++sequence.current;
    try {
      const res = await fetch(
        discovering.current ? "/api/studio?discovery=1" : "/api/studio",
        {
          cache: "no-store",
          signal: AbortSignal.timeout(7000),
        },
      );
      if (!res.ok) throw Error();
      const snapshot: Snapshot = await res.json();
      if (id !== sequence.current) return;
      if (previous.current !== undefined && previous.current !== snapshot.me) {
        setModal(undefined);
        go("planner");
        configure({ openai: "", perplexity: "" });
        findings(null);
      }
      if (previous.current !== snapshot.me) {
        const resume =
          previous.current === undefined && snapshot.me
            ? resumeReader(snapshot.me, snapshot.episodes)
            : undefined;
        if (resume) go("live");
        const active =
          resume ||
          snapshot.episodes.find((item) => item.live) ||
          snapshot.episodes[0];
        setEid(active.id);
        selectTab(active.story ? "Story" : "Host takes");
        if (snapshot.me === "Val" && location.search === "?channel=connected") {
          history.replaceState(null, "", "/");
          warn(
            "System Prompt channel connected. Open Discover topics → My channel to check uploads.",
          );
        }
        setSid(active.id === "fine-tuning" ? "draft-2" : active.segments[0].id);
      }
      previous.current = snapshot.me;
      offset.current = snapshot.now - Date.now();
      set(snapshot);
      disconnect(false);
      return snapshot;
    } catch {
      if (id === sequence.current) disconnect(true);
    }
  }
  useEffect(() => {
    setTheme("light");
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const snapshot = await refresh();
      if (!stop && !snapshot?.previewOnly) timer = setTimeout(poll, 2000);
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);
  const currentRecording = state?.episodes.find((item) => item.id === eid)?.live
    ?.recording;
  useEffect(() => {
    if (state?.me)
      rememberReader(state.me, view === "live" ? currentRecording : undefined);
  }, [view, state?.me, currentRecording]);
  if (!state)
    return (
      <main className="loading">
        {offline ? (
          <Btn onClick={refresh}>Studio unavailable · Retry</Btn>
        ) : (
          "Opening Promptcast…"
        )}
      </main>
    );
  const data = state;
  const e = data.episodes.find((x) => x.id === eid) || data.episodes[0];
  const s = e.segments.find((x) => x.id === sid) || e.segments[0];
  const me = data.me;
  const total = minutes(e.segments);
  const diff = total - e.target;
  const ready = data.ai || Boolean(keys.openai && keys.perplexity);
  const current = { episode: e.id, segment: s.id };
  const close = () => {
    setModal(undefined);
    warn("");
    findings(null);
  };
  function open(name: string, attrs: Partial<Popup> = {}) {
    warn("");
    findings(null);
    if (!me) {
      chooseHost(attrs.host || "Val");
      name = "Host sign in";
    }
    setModal({ name, e, s, note: data.notes[s.id] || "", ...attrs });
  }
  function pick(seg: Segment) {
    setSid(seg.id);
    selectTab(seg.story ? "Story" : "Host takes");
    if (window.innerWidth < 800)
      detail.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function save(action: Record<string, unknown>) {
    if (busy) return;
    working(true);
    warn("");
    try {
      const res = await request(action);
      if (action.type === "invite") {
        setModal((current) =>
          current?.name === "Account"
            ? { ...current, invitation: res }
            : current,
        );
        return;
      }
      if (action.type === "research" || action.type === "discover") {
        findings(res.findings);
        return;
      }
      await refresh();
      close();
      if (action.type === "createStory" || action.type === "editStory") {
        setEid(res.id);
        if (action.type === "createStory") setSid("");
        go("planner");
        selectTab("Story");
      }
      if (action.type === "import") filter("");
      if (action.type === "format") go("Formats");
      if (action.type === "create") {
        setEid(res.id);
        setSid("");
        go("planner");
        selectTab("Host takes");
      }
      if (action.type === "add" || action.type === "edit") {
        setEid(String(action.episode));
        setSid(res.id || String(action.segment));
        go("planner");
        selectTab("Host takes");
      }
      if (action.type === "live")
        go(action.command === "end" ? "planner" : "live");
    } catch (err) {
      warn(err instanceof Error ? err.message : "Unable to save. Retry.");
      await refresh();
    } finally {
      working(false);
    }
  }
  function live(command: string) {
    return save({
      type: "live",
      episode: e.id,
      version: e.live?.version || "",
      revision: data.revision,
      command,
    });
  }
  function searchAI(discover: boolean) {
    if (discover && data.discovery) return open("Discover topics");
    open(
      ready
        ? discover
          ? "Discover topics"
          : "Research positions"
        : "AI settings",
    );
  }
  function switchEpisode(item: Episode) {
    setEid(item.id);
    setSid(item.segments[0].id);
    selectTab(item.story ? "Story" : "Host takes");
    go("planner");
    close();
  }
  const base = modal && { episode: modal.e.id, segment: modal.s.id };
  const balanced = modal && balance(modal.e.segments, modal.e.target);
  function overlay(m: Popup) {
    const d = m.s;
    const ep = m.e;
    const latestEpisode = data.episodes.find((item) => item.id === ep.id);
    if (!latestEpisode) return <p>This episode is no longer available.</p>;
    const discover = m.name === "Discover topics";
    switch (m.name) {
      case "Build story episode":
      case "Edit story":
        return (
          <StoryBuilder
            data={data}
            episode={ep}
            segment={d}
            topic={m.topic}
            keys={keys}
            configure={configure}
            save={save}
          />
        );
      case "Import chapters":
        return <ImportChapters existing={data.imported || []} save={save} />;
      case "Host sign in": {
        if (data.previewOnly)
          return (
            <p>
              This is a read-only preview. Host sign-in and editing will be
              available once the studio database is connected.
            </p>
          );
        const registered = data.registered.includes(profile);
        return (
          <form
            onSubmit={submit((f) =>
              save({
                type: "login",
                register: !registered,
                host: profile,
                password: String(f.get("password")),
                code: f.get("code") || "",
              }),
            )}
          >
            <p>
              Choose your System Prompt profile to open the shared studio.
              Personal notes are visible only to you.
            </p>
            <div className="group">
              {hosts.map((h) => (
                <Btn
                  key={h}
                  className={h === profile ? "selected" : ""}
                  onClick={() => chooseHost(h)}
                >
                  <Avatar host={h} />
                  {h}
                </Btn>
              ))}
            </div>
            {!registered && data.inviteOnly && (
              <label>
                Invitation code for {profile}
                <input
                  key={profile}
                  name="code"
                  required
                  maxLength={100}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </label>
            )}
            <label>
              {registered ? "Password" : "Create your password"}
              <input
                key={profile}
                required
                type="password"
                minLength={8}
                maxLength={200}
                autoComplete={registered ? "current-password" : "new-password"}
                placeholder="At least 8 characters"
                name="password"
              />
            </label>
            <Btn type="submit" className="primary">
              {registered ? "Sign in as " : "Set up profile for "}
              {profile}
            </Btn>
          </form>
        );
      }
      case "Account":
        return (
          <div className="stack">
            <p>Signed in as {me}.</p>
            {hosts.map((h) => (
              <div key={h} className="group">
                <Avatar host={h} active={data.online.includes(h)} />
                {h} · {data.online.includes(h) ? "Online" : "Away"}
              </div>
            ))}
            {data.inviteOnly && data.registered.length === 1 && (
              <>
                {m.invitation && (
                  <label>
                    Share this code privately with {m.invitation.host}. It
                    expires in 24 hours.
                    <input
                      readOnly
                      value={m.invitation.code}
                      onFocus={(event) => event.target.select()}
                    />
                  </label>
                )}
                <Btn onClick={() => save({ type: "invite" })}>
                  {m.invitation
                    ? "Replace invitation code"
                    : "Invite " + (me === "Val" ? "Peter" : "Val")}
                </Btn>
              </>
            )}
            <Btn onClick={() => open("AI settings")}>AI settings</Btn>
            <Btn onClick={() => save({ type: "logout" })}>Sign out</Btn>
          </div>
        );
      case "New episode":
        return (
          <NewEpisode formats={data.formats} format={m.format} save={save} />
        );
      case "Save format":
        return (
          <FormatEditor
            base={
              m.format || {
                id: "",
                title: "",
                target: ep.target,
                slots: ep.segments.map(slotOf),
              }
            }
            save={save}
          />
        );
      case "Edit episode":
        return (
          <form
            onSubmit={submit((f) =>
              save({
                type: "episode",
                episode: ep.id,
                title: val(f, "title"),
                target: Number(val(f, "target")),
                before: JSON.stringify([ep.title, ep.target]),
              }),
            )}
          >
            <label>
              Episode title
              <input
                name="title"
                required
                maxLength={180}
                defaultValue={ep.title}
              />
            </label>
            <label>
              Target minutes
              <input
                name="target"
                type="number"
                min="1"
                max="600"
                required
                defaultValue={ep.target}
              />
            </label>
            <Btn className="primary" type="submit">
              Save episode
            </Btn>
          </form>
        );
      case "Edit segment":
      case "Add segment":
        return (
          <SegmentForm
            episode={ep}
            latestEpisode={latestEpisode}
            original={m.name === "Edit segment" ? d : undefined}
            topic={m.topic}
            selected={m.s.id}
            save={save}
            move={(delta) =>
              save({ ...base, type: "move", delta, before: timing(ep) })
            }
            remove={() => {
              if (confirm("Remove this segment and its takes?"))
                save({ ...base, type: "remove", before: JSON.stringify(d) });
            }}
          />
        );
      case "Rebalance timing":
        return (
          <div className="stack">
            {balanced ? (
              <>
                {ep.segments.map((x, i) => (
                  <div className="between" key={x.id}>
                    <span>{x.title}</span>
                    <b>
                      {x.locked ? "Fixed · " : x.minutes + " → "}
                      {balanced[i]} min
                    </b>
                  </div>
                ))}
                <Btn
                  className="primary"
                  onClick={() =>
                    save({
                      type: "balance",
                      episode: ep.id,
                      before: timing(ep),
                    })
                  }
                >
                  Apply {ep.target} min schedule
                </Btn>
              </>
            ) : (
              <p>
                Increase the target or unlock a segment to fit all fixed cues.
              </p>
            )}
          </div>
        );
      case "Your take":
        return (
          <TakeForm
            segment={d}
            host={me!}
            save={(action) => save({ ...base, ...action })}
            initial={m.position}
          />
        );
      case "Private notes":
      case "Edit script": {
        const privateNote = m.name === "Private notes";
        const latest = latestEpisode.segments.find((item) => item.id === d.id);
        let blocked;
        if (!latest)
          blocked = "This segment was removed. You can still copy your draft.";
        else if (!privateNote && latestEpisode.live)
          blocked =
            "Recording in progress. Editing resumes when recording ends.";
        return (
          <TextEditor
            action={privateNote ? "notes" : "script"}
            label={
              privateNote
                ? "Only visible to " + me + " during prep and recording"
                : "Shared production script"
            }
            initial={privateNote ? m.note : d.script}
            latest={
              privateNote ? data.notes[d.id] || "" : (latest?.script ?? "")
            }
            blocked={blocked}
            save={(action) => save({ ...base, ...action })}
          />
        );
      }
      case "AI settings":
        return (
          <form
            onSubmit={submit((f) => {
              configure({
                openai: val(f, "openai"),
                perplexity: val(f, "perplexity"),
              });
              close();
            })}
          >
            <p>
              {data.ai
                ? "Server keys are connected. "
                : "Story drafts use OpenAI. Add Perplexity for source search. Discovery and fact checks use both. "}
              Personal keys stay in this tab’s memory until refresh or sign-out.
              The server uses them only for your requests.
            </p>
            <label>
              OpenAI API key
              <input
                name="openai"
                type="password"
                autoComplete="off"
                defaultValue={keys.openai}
              />
            </label>
            <label>
              Perplexity API key
              <input
                name="perplexity"
                type="password"
                autoComplete="off"
                defaultValue={keys.perplexity}
              />
            </label>
            <Btn type="submit" className="primary">
              Apply settings
            </Btn>
            <Btn
              onClick={() => {
                configure({ openai: "", perplexity: "" });
                close();
              }}
            >
              Clear personal keys
            </Btn>
          </form>
        );
      case "Discover topics":
      case "Research positions":
        if (discover && data.discovery) {
          const latest = latestEpisode.segments.find(
            (item) => item.id === d.id,
          );
          if (!latest)
            return (
              <p>
                The selected segment was removed. Reopen Discover on another
                segment.
              </p>
            );
          return (
            <Discover
              data={data}
              episode={latestEpisode}
              segment={latest}
              keys={keys}
              ready={ready}
              settings={() => open("AI settings")}
              refresh={refresh}
              add={(topic) => open("Add segment", { topic })}
              finish={(id) => {
                close();
                if (!id) {
                  filter("");
                  go("Topic library");
                  return;
                }
                setEid(ep.id);
                setSid(id);
                go("planner");
                selectTab("Research");
              }}
            />
          );
        }
        return (
          <div className="stack">
            <form
              onSubmit={submit((f) =>
                save({
                  ...base,
                  ...keys,
                  type: discover ? "discover" : "research",
                  focus: val(f, "focus"),
                }),
              )}
            >
              <label>
                {discover
                  ? d.kind + " · " + d.minutes + " min · topic focus"
                  : d.title + " · research focus"}
                <input
                  maxLength={500}
                  name="focus"
                  placeholder={
                    discover
                      ? "e.g. Model releases this week"
                      : "Optional question or claim"
                  }
                />
              </label>
              <Btn type="submit" className="primary">
                <Sparkles />
                {busy
                  ? "Searching…"
                  : discover
                    ? "Find topics"
                    : "Find evidence"}
              </Btn>
            </form>
            {results?.length === 0 && (
              <p>No verifiable passages returned. Try a narrower search.</p>
            )}
            {results?.map((r, i) => (
              <div key={i} className="item stack">
                <b>{r.title}</b>
                <p>{r.cue}</p>
                <blockquote>{r.quote}</blockquote>
                <LinkOut href={r.url}>{r.publisher}</LinkOut>
                {context(s) !== r.context && (
                  <strong>Earlier version · Review before use</strong>
                )}
                {discover && ep.story ? (
                  <p>Choose a regular rundown to add a discovered topic.</p>
                ) : discover ? (
                  <Btn
                    onClick={() =>
                      open("Add segment", {
                        topic: {
                          title: r.title,
                          cue: r.cue,
                          url: r.url,
                          origin: "Discovery",
                        },
                      })
                    }
                  >
                    Add to rundown
                  </Btn>
                ) : (
                  <Btn
                    onClick={() =>
                      save({ ...base, type: "source", ...r, claim: r.cue })
                    }
                  >
                    Save {r.relation.toLowerCase()} evidence
                  </Btn>
                )}
              </div>
            ))}
          </div>
        );
      case "Add source":
        return (
          <form
            onSubmit={submit((f) =>
              save({
                ...base,
                type: "source",
                title: val(f, "title"),
                url: val(f, "url"),
                claim: val(f, "claim"),
                quote: val(f, "quote"),
                relation: val(f, "relation"),
                date: new Date().toISOString().slice(0, 10),
                context: context(d),
              }),
            )}
          >
            <label>
              Source name
              <input name="title" required maxLength={180} />
            </label>
            <label>
              URL
              <input name="url" type="url" required placeholder="https://" />
            </label>
            <label>
              Claim
              <textarea name="claim" rows={2} required />
            </label>
            <label>
              Supporting passage
              <textarea name="quote" rows={3} required />
            </label>
            <label>
              Relation
              <select name="relation">
                <option>Supports</option>
                <option>Challenges</option>
                <option>Context</option>
              </select>
            </label>
            <Btn className="primary" type="submit">
              Add evidence
            </Btn>
          </form>
        );
      case "Start live session":
        return (
          <div className="stack">
            <p>
              Start the timer for both hosts and lock this episode’s shared
              script until the session ends. Your microphone and camera stay
              off.
            </p>
            <p>
              {ep.segments.length} segments · {minutes(ep.segments)} minutes ·{" "}
              {me} controls the script
            </p>
            <Btn className="primary" onClick={() => live("start")}>
              <Play />
              Start session
            </Btn>
          </div>
        );
    }
  }

  const locked = !!e.live;
  const topics = libraryTopics(data);
  const episodeNavigation = (
    <Btn className="plain" onClick={() => go("Episodes")}>
      <ArrowLeft />
      All episodes
    </Btn>
  );
  const alert = error && (
    <p role="alert" className="alert">
      {error}
      <Btn className="icon" onClick={() => warn("")}>
        <X />
      </Btn>
    </p>
  );
  const menu = (
    <header>
      <div className="navrow">
        <button className="brand" onClick={() => go("planner")}>
          <span>
            <AudioLines size={23} strokeWidth={2.6} />
          </span>
          Promptcast
        </button>
        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              onClick={() => {
                filter("");
                go(name);
              }}
              className={
                view === name ||
                (name === "Episodes" && ["planner", "live"].includes(view))
                  ? "current"
                  : ""
              }
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="group user">
          <Btn
            className="icon"
            title="AI settings"
            onClick={() => open("AI settings")}
          >
            <Settings2 />
          </Btn>
          <span className="vertical" />
          {me ? (
            <button className="group" onClick={() => open("Account")}>
              <Avatar host={me} active />
              {me}
              <ChevronDown size={15} />
            </button>
          ) : (
            <Btn onClick={() => open("Host sign in")}>
              <LogIn />
              {data.previewOnly ? "Read-only preview" : "Host sign in"}
            </Btn>
          )}
        </div>
      </div>
    </header>
  );
  const matchingTopics = topics.filter((t) =>
    [t.title, t.origin, t.cue]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const planner = (
    <>
      <div className="between overline">
        <div className="group crumb">
          <button onClick={() => go("Episodes")}>System Prompt</button>
          <ChevronRight size={14} />
          Episode planner
        </div>
        {me && (
          <small className="group">
            <Check size={15} /> {offline ? "Disconnected" : "Synced"}
          </small>
        )}
      </div>
      <div className="between titlebar">
        <div>
          <div className="group">
            <h1>{e.title}</h1>
            {!locked && (
              <Btn
                className="icon"
                aria-label="Edit episode"
                onClick={() => open(e.story ? "Edit story" : "Edit episode")}
              >
                <Pencil />
              </Btn>
            )}
          </div>
          <div className="group meta">
            <span className={"status " + (locked ? "air" : "")}>
              <i />
              {locked ? "Live" : e.complete ? "Completed" : "Draft"}
            </span>
            <span>
              <Clock3 />
              {e.target} min
            </span>
            <span>
              <Layers />
              {e.segments.length} segments
            </span>
            <span className="duo">
              {hosts.map((h) => (
                <Avatar key={h} host={h} active={data.online.includes(h)} />
              ))}
            </span>{" "}
            Peter &amp; Val
          </div>
        </div>
        <div className="group actions">
          <Btn onClick={() => open("New episode")}>
            <Plus />
            New episode
          </Btn>
          <Btn
            className="primary"
            onClick={() => (locked ? go("live") : open("Start live session"))}
          >
            <Radio />
            {locked ? "Join live" : "Go live"}
          </Btn>
        </div>
      </div>
      <div className="columns">
        <section className="panel rundown">
          <div className="pad">
            <div className="between">
              <h2>Rundown</h2>
              <button
                className={diff ? "over" : "muted"}
                disabled={locked}
                onClick={() =>
                  open(
                    e.story
                      ? "Edit story"
                      : diff
                        ? "Rebalance timing"
                        : "Edit episode",
                  )
                }
              >
                {total} / {e.target} min{" "}
                {diff ? " · " + (diff > 0 ? "+" : "") + diff : ""}
              </button>
            </div>
            <div className="timeline">
              {e.segments.map((x) => (
                <button
                  key={x.id}
                  className={"c" + kinds.indexOf(x.kind)}
                  style={{ flex: x.minutes }}
                  aria-label={x.title + " " + x.minutes + " minutes"}
                  title={x.title + " · " + x.minutes + " min"}
                  onClick={() => pick(x)}
                />
              ))}
            </div>
          </div>
          <div className="segments">
            {e.segments.map((x, i) => (
              <div
                key={x.id}
                className={"seg " + (x.id === s.id ? "chosen" : "")}
                draggable={!!me && !locked && !e.story}
                onDragStart={() => (drag.current = x.id)}
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={(ev) => {
                  ev.preventDefault();
                  const from = e.segments.findIndex(
                    (z) => z.id === drag.current,
                  );
                  if (from >= 0 && from !== i && !locked && !e.story)
                    save({
                      episode: e.id,
                      segment: drag.current,
                      type: "move",
                      delta: i - from,
                      before: timing(e),
                    });
                  drag.current = "";
                }}
              >
                {!e.story && <GripVertical className="grip" size={15} />}
                <button className="seginner" onClick={() => pick(x)}>
                  <Kind kind={x.kind} />
                  <span className="segtext">
                    <b>{x.title}</b>
                    <small>
                      {clock(minutes(e.segments.slice(0, i)) * 60)} <em>·</em>{" "}
                      {x.lead}
                    </small>
                  </span>
                  <span className="duration">
                    {x.locked && <Lock size={11} />}
                    {x.minutes} min
                  </span>
                </button>
                <button
                  className="more"
                  title="Segment options"
                  aria-label={"Edit " + x.title}
                  disabled={locked}
                  onClick={() =>
                    open(e.story ? "Edit story" : "Edit segment", { s: x })
                  }
                >
                  <MoreHorizontal size={16} />
                </button>
              </div>
            ))}
          </div>
          {!locked && (
            <div className="pad stack">
              {e.story ? (
                <Btn onClick={() => open("Edit story")}>
                  <Pencil />
                  Edit story
                </Btn>
              ) : (
                <Btn className="dashed" onClick={() => open("Add segment")}>
                  <Plus />
                  Add segment
                </Btn>
              )}
              <div className="between smallactions">
                <button onClick={() => searchAI(true)}>
                  <Sparkles />
                  Discover topics
                </button>
                <button onClick={() => open("Save format")}>
                  <SquareStack />
                  Save format
                </button>
              </div>
            </div>
          )}
        </section>
        <div ref={detail} className="stack detail">
          <section className="panel">
            <div className="pad intro">
              <div className="between">
                <div className="group">
                  <span className="type">{s.kind}</span>
                  <span className="muted">
                    {s.minutes} min ·{" "}
                    {s.lead === "Both" ? "Both lead" : s.lead + " leads"}
                  </span>
                </div>
                {!locked && (
                  <Btn
                    className="icon"
                    title="Edit segment"
                    onClick={() =>
                      open(e.story ? "Edit story" : "Edit segment")
                    }
                  >
                    <Pencil />
                  </Btn>
                )}
              </div>
              <h2>{s.title}</h2>
              {s.cue ? (
                <p className="question">{s.cue}</p>
              ) : (
                <Btn
                  className="plain"
                  disabled={locked}
                  onClick={() => open("Edit segment")}
                >
                  Add a discussion question
                </Btn>
              )}
              {s.url && (
                <LinkOut href={s.url}>{s.origin || "Original source"}</LinkOut>
              )}
              {!locked &&
                !e.story &&
                (s.title !== s.kind || s.cue || s.url) && (
                  <Btn
                    className="story-start"
                    onClick={() => open("Build story episode")}
                  >
                    <Sparkles />
                    Build story episode
                  </Btn>
                )}
            </div>
            <div className="tabs">
              {tabs
                .filter(([label]) => label !== "Story" || e.story)
                .map(([label, Icon]) => (
                  <button
                    key={label}
                    className={tab === label ? "current" : ""}
                    onClick={() => selectTab(label)}
                  >
                    <Icon />
                    {label}
                    {label === "Research" && s.evidence.length > 0 && (
                      <small>{s.evidence.length}</small>
                    )}
                  </button>
                ))}
            </div>
            <div className="pad stack">
              {tab === "Story" && s.story && (
                <StorySummary episode={e} segment={s} />
              )}
              {tab === "Host takes" &&
                hosts.map((h) => {
                  const t = s.takes[h];
                  const editAllowed = (!me || me === h) && !locked;
                  function edit(position?: string) {
                    open("Your take", { position, host: h });
                  }
                  return (
                    <div className="hostcard" key={h}>
                      <div className="between">
                        <div className="group">
                          <Avatar host={h} active={data.online.includes(h)} />
                          <strong>{h}</strong>
                          {me === h && <small>You</small>}
                          {t && <span className="type">{t.position}</span>}
                        </div>
                        {editAllowed && (
                          <button className="textbutton" onClick={() => edit()}>
                            {t ? <Pencil /> : <Plus />}
                            {t ? "Edit" : "Add take"}
                          </button>
                        )}
                      </div>
                      {t ? (
                        <p className="preserve">
                          {t.summary || "Position selected"}
                        </p>
                      ) : editAllowed ? (
                        <div className="group choices">
                          {positions.map((p) => (
                            <button key={p} onClick={() => edit(p)}>
                              {p}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="muted">No take shared yet.</p>
                      )}
                    </div>
                  );
                })}
              {tab === "Script" && (
                <>
                  <div className="between">
                    <strong>Production script</strong>
                    {!locked && (
                      <Btn onClick={() => open("Edit script")}>
                        <Pencil />
                        Edit
                      </Btn>
                    )}
                  </div>
                  <p className="preserve">
                    {s.script || "Add a cue, a transition or a closing line."}
                  </p>
                  {hosts.map(
                    (h) =>
                      s.takes[h] && (
                        <p key={h}>
                          <b>
                            {h} · {s.takes[h]?.position}
                          </b>{" "}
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
                </>
              )}
              {tab === "Research" && (
                <>
                  {!locked && (
                    <div className="group">
                      <Btn className="primary" onClick={() => searchAI(false)}>
                        <Sparkles />
                        Research positions
                      </Btn>
                      <Btn onClick={() => open("Add source")}>
                        <Plus />
                        Add source
                      </Btn>
                    </div>
                  )}
                  {!s.evidence.length && (
                    <p className="muted">
                      Find evidence for both sides, review the original sources
                      and pin verified claims to the script.
                    </p>
                  )}
                  {s.evidence.map((x) => (
                    <article key={x.id} className="item stack">
                      <b>
                        {x.relation} · <LinkOut href={x.url}>{x.title}</LinkOut>{" "}
                        {x.date}
                      </b>
                      <p>{x.claim}</p>
                      <blockquote>{x.quote}</blockquote>
                      {x.context !== context(s) ? (
                        <strong className="over">
                          Earlier position · Research again before use
                        </strong>
                      ) : (
                        <Btn
                          disabled={locked}
                          onClick={() =>
                            save({
                              ...current,
                              type: "pin",
                              id: x.id,
                              pinned: !x.pinned,
                            })
                          }
                        >
                          {x.pinned
                            ? "Unpin from script"
                            : "Verified · Pin to script"}
                        </Btn>
                      )}
                    </article>
                  ))}
                </>
              )}
            </div>
          </section>
          <section className="panel personal">
            <div className="between">
              <div className="group">
                <NotebookPen size={18} />
                <b>My notes</b>
                <span className="group muted">
                  <Lock size={12} />
                  Private
                </span>
              </div>
              <button
                className="textbutton"
                onClick={() => open("Private notes")}
              >
                <Pencil />
                {data.notes[s.id] ? "Edit" : "Add notes"}
              </button>
            </div>
            <p className="preserve">
              {data.notes[s.id] ||
                "Keep personal talking points here to reference on air."}
            </p>
          </section>
        </div>
      </div>
    </>
  );
  const library = (
    <>
      {episodeNavigation}
      <div className="between titlebar">
        <h1>Topic library</h1>
        <div className="group">
          <Btn onClick={() => open("Import chapters")}>
            <Plus />
            Import chapters
          </Btn>
          <Btn className="primary" onClick={() => searchAI(true)}>
            <Sparkles />
            Discover topics
          </Btn>
        </div>
      </div>
      <div className="stack">
        <p>
          {e.story ? (
            "Choose a topic to build a separate story episode."
          ) : (
            <>
              Add a topic to <strong>{e.title}</strong> with fresh host takes.
            </>
          )}
        </p>
        <input
          placeholder="Search topics or episodes"
          value={search}
          onChange={(ev) => filter(ev.target.value)}
        />
        {!matchingTopics.length && (
          <p>No matching topics. Try another search.</p>
        )}
        {matchingTopics.map((t, i) => (
          <div key={i} className="panel entry between">
            <div>
              <small>
                {t.url ? <LinkOut href={t.url}>{t.origin}</LinkOut> : t.origin}
              </small>
              <h3>{t.title}</h3>
              <p>{t.cue}</p>
            </div>
            <div className="group">
              <Btn
                disabled={locked}
                onClick={() => open("Build story episode", { topic: t })}
              >
                <Sparkles />
                Build story episode
              </Btn>
              {!e.story && (
                <Btn
                  disabled={locked}
                  onClick={() => open("Add segment", { topic: t })}
                >
                  <Plus />
                  Use topic
                </Btn>
              )}
            </div>
          </div>
        ))}
        {locked && <p>Choose a draft episode to add topics.</p>}
      </div>
    </>
  );
  const listing = (
    <>
      <div className="between titlebar">
        <h1>{view}</h1>
        <Btn
          className="primary"
          onClick={() =>
            view === "Episodes"
              ? open("New episode")
              : open("Save format", {
                  format: {
                    id: "",
                    title: "",
                    target: 30,
                    slots: [
                      slot("Intro", 3),
                      slot("Discussion", 24),
                      slot("Outro", 3),
                    ],
                  },
                })
          }
        >
          <Plus />
          {view === "Episodes" ? "New episode" : "New format"}
        </Btn>
      </div>
      <div className="stack">
        {view === "Episodes"
          ? data.episodes.map((x) => (
              <button
                key={x.id}
                className="panel entry between"
                onClick={() => switchEpisode(x)}
              >
                <div>
                  <small>
                    {x.live ? "Live" : x.complete ? "Completed" : "Draft"}
                  </small>
                  <h3>{x.title}</h3>
                  <p>
                    {x.target} min · {x.segments.length} segments
                  </p>
                </div>
                <ArrowRight />
              </button>
            ))
          : data.formats.map((f) => (
              <div key={f.id} className="panel entry between">
                <div>
                  <small>{f.target} min</small>
                  <h3>{f.title}</h3>
                  <p>
                    {f.slots
                      .map((x) => x.kind + " (" + x.minutes + "m)")
                      .join(" · ")}
                  </p>
                </div>
                <div className="group">
                  <Btn
                    onClick={() =>
                      open("Save format", {
                        format: { ...f, title: f.title + " copy" },
                      })
                    }
                  >
                    Customize
                  </Btn>
                  <Btn onClick={() => open("New episode", { format: f })}>
                    Use format
                  </Btn>
                </div>
              </div>
            ))}
      </div>
    </>
  );
  return (
    <>
      {menu}
      <main>
        {offline && (
          <p className="alert">
            Connection lost. Showing the last saved version. Reconnecting…
          </p>
        )}
        {!modal && alert}
        {view === "live" && e.live ? (
          <LiveView
            key={e.live.recording || e.id}
            episode={e}
            state={data}
            offset={offset.current}
            offline={offline || busy}
            back={() => go("planner")}
            act={live}
          />
        ) : view === "planner" || view === "live" ? (
          planner
        ) : view === "Topic library" ? (
          library
        ) : (
          listing
        )}
      </main>
      {modal && (
        <Modal
          key={modal.name}
          title={modal.name}
          close={() => {
            if (!busy) close();
          }}
        >
          <fieldset disabled={busy}>{overlay(modal)}</fieldset>
          {alert}
        </Modal>
      )}
    </>
  );
}
