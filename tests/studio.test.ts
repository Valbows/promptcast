import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balance,
  context,
  details,
  initialShow,
  minutes,
  newSegment,
  slot,
  takeKey,
  timing,
} from "../lib/model";
import { apply } from "../lib/studio";
import { research } from "../lib/research";

test("a reviewed draft link replaces the attribution of a concurrently filled slot", () => {
  const show = initialShow();
  const episode = show.episodes[0];
  const timingSlot = slot("Discussion", 5);
  const segment = newSegment(timingSlot);
  episode.segments.push(segment);
  const edit = {
    type: "edit",
    episode: episode.id,
    segment: segment.id,
    slot: timingSlot,
    before: details(segment),
  };
  const chapter = {
    title: "A chapter",
    cue: "",
    url: "https://example.com/chapter",
    origin: "Episode 35",
  };
  apply(show, { ...edit, topic: chapter, fill: true }, "Peter", [], 0);
  assert.equal(segment.origin, chapter.origin);
  const topic = { title: "My draft", cue: "", url: "https://example.com/new" };
  assert.throws(() => apply(show, { ...edit, topic }, "Val", [], 1));
  apply(show, { ...edit, before: details(segment), topic }, "Val", [], 1);
  assert.equal(segment.url, topic.url);
  assert.equal(segment.origin, undefined);
});

test("timing preview honors locked slots and leaves the template alone", () => {
  const show = initialShow(),
    e = show.episodes[0];
  e.segments[2].minutes += 2;
  assert.equal(minutes(e.segments), 62);
  assert.equal(balance(e.segments, 10), null);
  apply(
    show,
    { type: "balance", episode: e.id, before: timing(e) },
    "Peter",
    [],
    0,
  );
  assert.equal(minutes(e.segments), 60);
  assert.equal(e.segments[0].minutes, 3);
  assert.equal(e.segments.at(-1)?.minutes, 5);
  assert.equal(show.formats[0].slots[2].minutes, 18);
});

test("new position makes evidence stale, repeat inserts are idempotent", () => {
  const show = initialShow(),
    e = show.episodes[0],
    s = e.segments[0];
  const base = { episode: e.id, segment: s.id };
  const source = {
    ...base,
    type: "source",
    title: "Paper",
    relation: "Context",
    date: "",
    context: context(s),
    quote: "sample",
    claim: "For review",
    url: "https://example.org",
  };
  for (let i = 0; i < 2; i++) apply(show, source, "Val", [], 0);
  assert.equal(s.evidence.length, 1);
  apply(
    show,
    {
      ...base,
      type: "take",
      before: takeKey(s, "Val"),
      position: "Exploring",
      summary: "First try prompts",
    },
    "Val",
    [],
    0,
  );
  assert.notEqual(context(s), s.evidence[0].context);
  assert.throws(() =>
    apply(
      show,
      { ...base, type: "pin", pinned: true, id: s.evidence[0].id },
      "Peter",
      [],
      0,
    ),
  );
});

test("stale controller cannot advance after takeover", () => {
  const show = initialShow(),
    e = show.episodes[0];
  const base = { type: "live", episode: e.id, revision: 0, version: "" };
  apply(show, { ...base, command: "start" }, "Peter", [], 0);
  const version = e.live!.version;
  apply(show, { ...base, version, command: "takeover" }, "Val", ["Val"], 1);
  assert.throws(() =>
    apply(show, { ...base, version, command: "next" }, "Peter", [], 2),
  );
  assert.equal(e.live?.index, 0);
});
test("only exact excerpts from returned search results are reviewable", async (t) => {
  const show = initialShow(),
    e = show.episodes[0];
  const source = {
    url: "https://example.org",
    title: "Experiment",
    snippet: "The results were mixed across datasets.",
  };
  const item = {
    title: "Mixed outcomes",
    cue: "Outcomes varied",
    source: 0,
    quote: "mixed across datasets",
    relation: "Challenges",
  };
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    const body = JSON.parse(String(opts.body));
    if (url.includes("perplexity")) {
      assert.equal(body.query.length, 2);
      return Response.json({ results: [source] });
    }
    assert.equal(body.text.format.type, "json_schema");
    const text = JSON.stringify({
      items: [
        item,
        { ...item, title: "Wrong source", source: 9 },
        { ...item, title: "Unmatched", quote: "all tasks performed better" },
      ],
    });
    return Response.json({
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
    });
  });
  const res = await research(show, {
    type: "research",
    episode: e.id,
    segment: e.segments[1].id,
    focus: "",
    openai: "test",
    perplexity: "test",
  });
  assert.equal(res.findings.length, 1);
  assert.equal(res.findings[0].relation, "Challenges");
});

test("discovery keeps the active rundown in a large library", async (t) => {
  const show = initialShow();
  const episode = show.episodes[0];
  show.imported = Array.from({ length: 100 }, (_, i) => ({
    title: "Chapter " + i,
    url: "",
    cue: "",
  }));
  let previous: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    if (url.includes("perplexity")) {
      return Response.json({
        results: [
          {
            url: "https://example.org",
            title: "Study",
            snippet: "Study results",
          },
        ],
      });
    }
    previous = JSON.parse(JSON.parse(String(opts.body)).input).brief.previous;
    return Response.json({
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: '{"items":[]}' }],
        },
      ],
    });
  });
  await research(show, {
    type: "discover",
    episode: episode.id,
    segment: episode.segments[0].id,
    focus: "",
    openai: "test",
    perplexity: "test",
  });
  assert.equal(previous.length, 100);
  assert.ok(previous.includes("Chapter 0"));
  for (const segment of episode.segments)
    assert.ok(previous.includes(segment.title));
});

test("the same tab resumes only its host's current recording and keeps private notes hidden", async (t) => {
  const { rememberReader, resumeReader, notesHidden, setNotesHidden } =
    await import("../lib/reader");
  const storage = new Map<string, string>();
  const mock = {
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  };
  Object.defineProperty(globalThis, "window", {
    value: mock,
    configurable: true,
  });
  t.after(() => Reflect.deleteProperty(globalThis, "window"));
  const show = initialShow(),
    e = show.episodes[0];
  const command = (command: string) =>
    apply(
      show,
      {
        type: "live",
        episode: e.id,
        revision: 0,
        version: e.live?.version || "",
        command,
      },
      "Val",
      [],
      0,
    );
  command("start");
  rememberReader("Val", e.live?.recording);
  setNotesHidden("Val", true);
  command("next");
  assert.equal(resumeReader("Val", show.episodes)?.live?.index, 1);
  assert.equal(resumeReader("Peter", show.episodes), undefined);
  assert.equal(notesHidden("Val"), true);
  assert.equal(notesHidden("Peter"), false);
  command("end");
  command("start");
  assert.equal(resumeReader("Val", show.episodes), undefined);
});
