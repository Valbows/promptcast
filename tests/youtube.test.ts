import { test } from "node:test";
import { NextRequest } from "next/server";
import * as searchRoute from "../app/api/youtube/search/route";

test("YouTube searches require an explicit Promptcast request", async () => {
  assert.equal("GET" in searchRoute, false);
  const res = await searchRoute.POST(
    new NextRequest("https://example.com/api/youtube/search", {
      method: "POST",
    }),
  );
  assert.ok([403, 503].includes(res.status));
});
import assert from "node:assert/strict";
import { videoId, searchYoutube, publicVideos } from "../lib/youtube";
import {
  channelFor,
  configured,
  redirectUri,
  seal,
  unseal,
} from "../lib/channel";

const id = "D7xdbQ_SFpU";
test("canonical public video IDs and safe hosts", () => {
  for (const url of [
    "youtu.be/" + id + "?t=11",
    "youtube.com/shorts/" + id,
    "www.youtube.com/watch?v=" + id + "&t=1",
  ])
    assert.equal(videoId("https://" + url), id);
  for (const url of [
    "https://youtube.com.example/watch?v=" + id,
    "https://youtube.com/playlist?list=" + id,
    "bad",
  ])
    assert.throws(() => videoId(url));
});
test("all sorts use the upload window and page cursor, excluding private videos", async (t) => {
  process.env.YOUTUBE_API_KEY = "fixture";
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const u = new URL(url);
    calls.push(u);
    if (u.pathname.endsWith("search"))
      return Response.json({
        nextPageToken: "next",
        items: [{ id: { videoId: id } }, { id: { videoId: "abcdefghijk" } }],
      });
    return Response.json({
      items: [id, "abcdefghijk"].map((videoId) => ({
        id: videoId,
        snippet: {
          title: "Original title",
          channelTitle: "Creator",
          publishedAt: "2026-01-01",
        },
        status: {
          privacyStatus: videoId === id ? "public" : "private",
          uploadStatus: "processed",
        },
        contentDetails: { duration: "PT1M30S" },
      })),
    });
  });
  for (const order of ["date", "viewCount", "relevance"]) {
    const params = {
      order,
      q: "local LLM",
      geo: "US",
      lang: "en",
      days: "7",
      duration: "short",
    };
    const key = JSON.stringify(params);
    const [first] = await Promise.all([searchYoutube(key), searchYoutube(key)]);
    const search = calls.at(-2)!.searchParams;
    assert.equal(search.get("order"), order);
    assert.equal(search.get("videoDuration"), "short");
    assert.ok(
      Math.abs(Date.parse(first.value.after) - Date.now() + 604800000) < 10000,
    );
    assert.equal(first.value.videos.length, 1);
    assert.equal(first.value.videos[0].title, "Original title");
    assert.equal("format" in first.value.videos[0], false);
    await searchYoutube(
      JSON.stringify({
        ...params,
        page: first.value.next,
        after: first.value.after,
      }),
    );
    assert.equal(calls.at(-2)!.searchParams.get("pageToken"), "next");
    assert.equal(
      calls.at(-2)!.searchParams.get("publishedAfter"),
      first.value.after,
    );
  }
  assert.equal(calls.length, 12);
});
test("quota failures and mismatched owner are rejected", async (t) => {
  process.env.YOUTUBE_API_KEY = "fixture";
  const fake = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 403 }),
  );
  await assert.rejects(publicVideos([id]), /quota/);
  fake.mock.mockImplementation(async () => Response.json({ items: [] }));
  await assert.rejects(channelFor("fixture"), /Brand Account/);
});
test("channel tokens use randomized authenticated encryption", () => {
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: "fixture",
    GOOGLE_CLIENT_SECRET: "fixture",
    GOOGLE_REDIRECT_URI: "https://example.org",
    YOUTUBE_CHANNEL_ID: "UC" + "a".repeat(22),
    GOOGLE_TOKEN_KEY: "ab".repeat(32),
  });
  const value = seal("example");
  assert.notEqual(value, seal("example"));
  assert.equal(unseal(value), "example");
  const tampered = Buffer.from(value, "base64");
  tampered[20] ^= 1;
  assert.throws(() => unseal(tampered.toString("base64")));
});

test("pasted Google settings tolerate surrounding whitespace only", async (t) => {
  const channelId = "UC" + "a".repeat(22);
  const key = "ab".repeat(32);
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: " fixture ",
    GOOGLE_CLIENT_SECRET: "fixture\n",
    GOOGLE_REDIRECT_URI: " https://example.org/callback\r\n",
    YOUTUBE_CHANNEL_ID: " " + channelId + "\n",
    GOOGLE_TOKEN_KEY: "\t" + key + "\n",
  });
  assert.equal(configured(), true);
  assert.equal(redirectUri(), "https://example.org/callback");
  const encrypted = seal("example");
  process.env.GOOGLE_TOKEN_KEY = key;
  assert.equal(unseal(encrypted), "example");
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      items: [
        {
          id: channelId,
          snippet: { title: "System Prompt" },
          contentDetails: { relatedPlaylists: { uploads: "uploads" } },
        },
      ],
    }),
  );
  assert.equal((await channelFor("fixture")).id, channelId);
  process.env.GOOGLE_TOKEN_KEY = key.slice(0, 32) + " " + key.slice(32);
  assert.equal(configured(), false);
});
