import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChapters } from "../lib/chapters";
import { initialShow } from "../lib/model";
import { apply } from "../lib/studio";

const url = "https://youtu.be/D7xdbQ_SFpU?si=2fpPe6kAiJxJWhsJ";
test("Spotify shares replace the original playback time and deduplicate tracked links", () => {
  const episode = "https://open.spotify.com/episode/6AMpYsZQF3lSTc8tLME2ua";
  const chapters = "00:00 Intro\n01:08 Discussion";
  const { topics } = parseChapters(
    "Episode",
    episode + "?si=share&t=5",
    chapters,
  );
  assert.deepEqual(
    topics.map((t) => t.url),
    [episode + "?t=0", episode + "?t=68"],
  );
  assert.equal(parseChapters("Episode", episode, chapters, topics).skipped, 2);
  const legacy = [{ ...topics[1], url: episode + "?t=5&si=old#t=68" }];
  assert.equal(parseChapters("Episode", episode, chapters, legacy).skipped, 1);
});
const lines =
  "00:00 Introducing AI Software Factories\n01:08 Coding Agents vs. Software Factories\n[01:02:03] — Aftershow";

test("share links become chapter links, including hour marks and duplicate checks", () => {
  const { topics, errors, skipped } = parseChapters("Episode 35", url, lines);
  assert.deepEqual(errors, []);
  assert.equal(skipped, 1);
  assert.deepEqual(
    topics.map((t) => t.title),
    ["Introducing AI Software Factories", "Aftershow"],
  );
  assert.equal(
    topics[1].url,
    "https://www.youtube.com/watch?v=D7xdbQ_SFpU&t=3723s",
  );
});

test("a host can select chapters once without changing any active episode", () => {
  const show = initialShow();
  const before = structuredClone(show.episodes);
  const action = {
    type: "import",
    title: "Episode 35",
    url,
    lines,
    excluded: [parseChapters("Episode 35", url, lines).topics[1].url],
  };
  apply(show, action, "Peter", [], 1);
  assert.equal(show.imported?.length, 1);
  assert.throws(() => apply(show, action, "Val", [], 2), /already/);
  assert.deepEqual(show.episodes, before);
});

test("malformed times and non-web links fail before any topics are saved", () => {
  const show = initialShow();
  const action = {
    type: "import",
    title: "Test",
    url,
    lines: "00:00 Intro\n00:90 Invalid",
    excluded: [],
  };
  assert.throws(() => apply(show, action, "Peter", [], 1), /line 2/);
  assert.equal(show.imported, undefined);
  assert.equal(parseChapters("Test", "file:///etc", lines).topics.length, 0);
});
