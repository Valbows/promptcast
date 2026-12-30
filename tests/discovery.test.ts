import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareDiscovery } from "../lib/discovery";
import {
  context,
  initialShow,
  newSegment,
  slot,
  type Host,
} from "../lib/model";

const question = "Will this run offline?";
const links = [
  "https://youtu.be/D7xdbQ_SFpU",
  "https://www.youtube.com/shorts/D7xdbQ_SFpU",
];
async function setup() {
  const show = initialShow();
  const e = show.episodes[0],
    s = newSegment(slot("Hot topics", 8));
  e.segments.push(s);
  async function act(action: unknown, host: Host = "Val") {
    const commit = await prepareDiscovery(show, 1, action, host);
    return commit(show, 1);
  }
  const save = {
    type: "videos",
    source: "Manual link",
    format: "Unconfirmed",
    links,
    question,
  };
  await act(save);
  const pick = show.picks![0];
  const target = { episode: e.id, segment: s.id, revision: 1 };
  const selected = () => ({ id: pick.id, version: pick.version });
  const generate = {
    ...target,
    ...selected(),
    type: "generateAngles",
    question,
    openai: "fixture",
    perplexity: "fixture",
  };
  return { show, pick, act, save, generate, selected, target, s, e };
}
const quote = "The device completed every run offline.";
const treatment = {
  title: "Try it on a train",
  cue: "Can it work without Wi-Fi?",
  difference: "Test in transit",
  plan: [{ label: "Demo", minutes: 8 }],
  citations: [
    { claim: "It worked offline", quote, source: 0, relation: "Supports" },
  ],
};
function response(text: string) {
  return Response.json({
    output: [{ type: "message", content: [{ type: "output_text", text }] }],
  });
}
test("manual links deduplicate and direct library use preserves attribution", async () => {
  const { act, save, show, pick, selected, target } = await setup();
  assert.equal(show.picks!.length, 1);
  await assert.rejects(act(save, "Peter"), /Already/);
  await act({
    ...selected(),
    ...target,
    type: "useAngle",
    index: -1,
    destination: "library",
  });
  assert.equal(show.imported![0].url, pick.url);
  assert.match(show.imported![0].origin!, /unverified/);
});
test("two hosts vote independently, stale generation and duplicate fills cannot overwrite a choice", async (t) => {
  const { show, act, s, pick, selected, target, generate } = await setup();
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(String(init.body));
    if (url.includes("perplexity"))
      return Response.json({
        results: [
          {
            title: "Independent study",
            url: "https://example.org/research",
            snippet: quote,
          },
        ],
      });
    return response(
      JSON.stringify({
        items: [
          { ...treatment, plan: [{ label: "Over", minutes: 9 }] },
          {
            ...treatment,
            citations: [{ ...treatment.citations[0], source: 3 }],
          },
          {
            ...treatment,
            citations: [
              { ...treatment.citations[0], quote: "An unsupported passage" },
            ],
          },
          treatment,
          { ...treatment, title: "Where does the data go?" },
        ],
      }),
    );
  });
  const commit = await prepareDiscovery(show, 1, generate, "Val");
  assert.throws(() => commit(show, 2), /changed/);
  assert.equal(pick.angles.length, 0);
  await act(generate);
  assert.doesNotMatch(calls.join(" "), /D7xdbQ_SFpU|fixture|Manual link/);
  assert.equal(pick.angles.length, 2);
  await assert.rejects(act(generate), /changed/);
  const prefer = { type: "preferAngle", ...selected(), before: null };
  await act({ ...prefer, index: 0 });
  await act({ ...prefer, index: 1 }, "Peter");
  assert.deepEqual(pick.preferences, { Val: 0, Peter: 1 });
  const use = {
    ...target,
    ...selected(),
    type: "useAngle",
    index: 1,
    destination: "fill",
  };
  s.script = "Someone else's script";
  await assert.rejects(act(use), /changed/);
  s.script = "";
  await act(use);
  await assert.rejects(act({ ...use, index: 0 }, "Peter"), /changed/);
  assert.equal(s.title, pick.angles[1].title);
  assert.equal(s.url, pick.url);
  assert.equal(s.minutes, 8);
  assert.equal(s.script, treatment.plan[0].label);
  assert.equal(pick.angles[1].plan[0].minutes, 8);
  assert.equal(s.evidence[0].context, context(s));
  assert.equal(s.evidence[0].pinned, false);
  assert.notEqual(s.evidence[0].url, s.url);
});
test("provider errors preserve the pick, live recording blocks writes", async (t) => {
  const { act, pick, generate, e, show, selected, target } = await setup();
  const mock = t.mock.method(globalThis, "fetch", async () => {
    throw Error("timeout");
  });
  await assert.rejects(act(generate), /unavailable/);
  for (const broken of [
    Response.json({ output: [] }),
    response("invalid"),
    response('{"items":[]}'),
  ]) {
    mock.mock.mockImplementation(async (url: RequestInfo | URL) =>
      String(url).includes("perplexity")
        ? Response.json({
            results: [
              { title: "Study", url: "https://example.org", snippet: quote },
            ],
          })
        : broken,
    );
    await assert.rejects(act(generate), /research|Invalid|verifiable/);
  }
  assert.equal(pick.angles.length, 0);
  e.live = {
    controller: "Val",
    elapsed: 0,
    started: 0,
    index: 0,
    version: "1",
  };
  await assert.rejects(
    act({
      ...target,
      ...selected(),
      type: "useAngle",
      index: -1,
      destination: "add",
    }),
    /locked/,
  );
  assert.equal(show.picks!.length, 1);
});
