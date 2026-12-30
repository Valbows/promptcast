import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed, country } from "../lib/trends";
import { publicCache } from "../lib/public-cache";
import { matchesTopic } from "../app/sources";

test("RSS preserves distinct occurrences, escapes queries and rejects declarations", () => {
  const entry =
    "<item><title>AI &amp; news</title><pubDate>Tue, 29 Dec 2026 22:30:00 -0800</pubDate></item>";
  const data = parseFeed(
    "<rss><channel>" +
      entry +
      entry +
      entry.replace("22:30", "22:40") +
      "</channel></rss>",
    "US",
  );
  assert.equal(data.length, 2);
  assert.equal(data[0].traffic, "");
  assert.equal(new URL(data[0].url).searchParams.get("q"), "AI & news");
  assert.throws(() => parseFeed("<!DOCTYPE rss><rss/>", "US"));
  assert.throws(() => parseFeed("<rss>", "US"));
  assert.throws(() => country.parse("../"));
  assert.equal(matchesTopic("train times", "AI"), false);
  assert.equal(matchesTopic("Latest local LLM releases", "AI,local LLM"), true);
});
test("cache coalesces refreshes, marks outages and expires old results", async (t) => {
  let time = 0,
    calls = 0;
  t.mock.method(Date, "now", () => time);
  const load = publicCache(
    1000,
    async () => {
      calls++;
      if (time) throw Error("timeout");
      return 42;
    },
    true,
  );
  await Promise.all([load("US"), load("US")]);
  assert.equal(calls, 1);
  time = 2000;
  assert.equal((await load("US")).stale, true);
  time = 4000000;
  await assert.rejects(load("US"), /timeout/);
});
