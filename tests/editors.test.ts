import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SegmentForm, TextEditor } from "../app/forms";
import { initialShow } from "../lib/model";

const disabledSubmit = /<button(?=[^>]* type="submit")[^>]* disabled=""/;

test("segment review tracks the edited ID across reorders and compares only shared fields", () => {
  const episode = initialShow().episodes[0];
  const original = episode.segments[1];
  const latestEpisode = structuredClone(episode);
  const edited = latestEpisode.segments[1];
  latestEpisode.segments.reverse();
  const render = () =>
    renderToStaticMarkup(
      createElement(SegmentForm, {
        episode,
        original,
        latestEpisode,
        selected: original.id,
        save: async () => {},
        move: () => {},
        remove: () => {},
      }),
    );
  edited.takes.Peter = { position: "Exploring", summary: "A separate edit" };
  assert.doesNotMatch(render(), /changed on another device/);
  assert.doesNotMatch(render(), disabledSubmit);
  edited.cue = "Should we run this locally?";
  edited.minutes += 2;
  const comparison = render();
  assert.match(comparison, /Discussion question changed/);
  assert.match(comparison, /Minutes changed/);
  assert.ok(comparison.includes(edited.cue));
  assert.doesNotMatch(comparison, /A separate edit/);
  assert.match(comparison, disabledSubmit);
  latestEpisode.segments = latestEpisode.segments.filter(
    (s) => s.id !== original.id,
  );
  assert.match(render(), /segment was removed/);
});

test("a cleared script still shows both versions and blocks a stale save", () => {
  const html = renderToStaticMarkup(
    createElement(TextEditor, {
      initial: "Hand off to Val",
      latest: "",
      label: "Shared production script",
      action: "script",
      save: async () => {},
    }),
  );
  assert.match(html, /Hand off to Val/);
  assert.match(html, /Empty/);
  assert.match(html, /Use saved/);
  assert.match(html, /Keep draft/);
  assert.match(html, disabledSubmit);
});
