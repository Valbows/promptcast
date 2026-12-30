import { useState } from "react";
import type { SearchPage } from "../lib/youtube";
import type { Trend } from "../lib/trends";
import type { Channel } from "../lib/channel";
import { formats } from "../lib/model";
import { Btn, LinkOut } from "./ui";
import { submit, val } from "./forms";

export type Run = (message: string, task: () => Promise<void>) => void;
export type Mutate = (action: Record<string, unknown>) => Promise<void>;
export async function read<T>(path: string, data?: unknown): Promise<T> {
  const res = await fetch(
    path,
    data
      ? {
          method: "POST",
          headers: { "content-type": "application/json", "x-promptcast": "1" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const body = await res.json();
  if (!res.ok) throw Error(body.error);
  return body;
}
function Region({ geo, change }: { geo: string; change: (g: string) => void }) {
  return (
    <label>
      Region
      <select value={geo} onChange={(e) => change(e.target.value)}>
        {[
          "US",
          "GB",
          "CA",
          "AU",
          "IN",
          "DE",
          "FR",
          "JP",
          "BR",
          "ZA",
          "NZ",
          "MX",
          "ES",
          "NG",
          "SG",
        ].map((code) => (
          <option value={code} key={code}>
            {new Intl.DisplayNames(["en"], { type: "region" }).of(code)}
          </option>
        ))}
      </select>
    </label>
  );
}
function Format() {
  return (
    <label>
      Format
      <select name="format">
        {formats.map((f) => (
          <option key={f}>{f}</option>
        ))}
      </select>
    </label>
  );
}
export function Question({ initial = "" }: { initial?: string }) {
  return (
    <label>
      Shared discussion question
      <textarea
        rows={2}
        name="question"
        maxLength={500}
        required
        defaultValue={initial}
        placeholder="What would this change for someone running a model at home?"
      />
    </label>
  );
}
type SourceProps = { run: Run; mutate: Mutate };
export function StudioImport({ run, mutate }: SourceProps) {
  return (
    <form
      onSubmit={submit((f) =>
        run("Saving links…", () =>
          mutate({
            type: "videos",
            source: val(f, "source"),
            format: val(f, "format"),
            links: val(f, "links").split(/\s+/),
            question: val(f, "question"),
          }),
        ),
      )}
    >
      <p>
        In <LinkOut href="https://studio.youtube.com/">YouTube Studio</LinkOut>,
        open Research and copy public video links. Only share videos both hosts
        can access.
      </p>
      <label>
        One link per line · up to 10
        <textarea
          name="links"
          placeholder="https://youtu.be/…"
          rows={3}
          required
        />
      </label>
      <div className="source-grid">
        <label>
          Source
          <select name="source">
            <option>Studio outlier</option>
            <option>Studio recent upload</option>
            <option>Manual link</option>
          </select>
        </label>
        <Format />
      </div>
      <Question />
      <Btn type="submit" className="primary">
        Save to shortlist
      </Btn>
    </form>
  );
}
type Feed = { value: Trend[]; fetched: number; stale: boolean };
const date = (n: number | string) => new Date(n).toLocaleString();
export function matchesTopic(query: string, terms: string) {
  const words =
    " " + query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  return terms
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .some((term) =>
      words.includes(" " + term.replace(/[^\p{L}\p{N}]+/gu, " ") + " "),
    );
}
export function Trends({
  run,
  mutate,
  search,
}: { search: (q: string, geo: string) => void } & SourceProps) {
  const [geo, setGeo] = useState("US");
  const [terms, edit] = useState(
    "AI, artificial intelligence, LLM, ChatGPT, Claude, Gemini, OpenAI, Anthropic, Grok, DeepSeek, Ollama",
  );
  const [feed, setFeed] = useState<Feed>();
  const [order, sort] = useState("Newest");
  const [all, show] = useState(false);
  const rows = feed?.value
    .filter((t) => all || matchesTopic(t.query, terms))
    .sort((a, b) =>
      order === "Newest" ? b.published - a.published : traffic(b) - traffic(a),
    );
  function traffic(t: Trend) {
    return Number(t.traffic.replace(/\D/g, ""));
  }
  return (
    <>
      <div className="source-grid">
        <Region
          geo={geo}
          change={(v) => {
            setGeo(v);
            setFeed(undefined);
          }}
        />
        <label>
          Sort by
          <select value={order} onChange={(e) => sort(e.target.value)}>
            <option>Newest</option>
            <option>Approximate traffic</option>
          </select>
        </label>
      </div>
      <label>
        Match any term · comma separated
        <textarea
          rows={2}
          value={terms}
          onChange={(e) => {
            edit(e.target.value);
            show(false);
          }}
        />
      </label>
      <div className="between">
        <Btn
          className="primary"
          onClick={() =>
            run("Checking Google Trends…", async () => {
              setFeed(await read<Feed>("/api/trends?geo=" + geo));
            })
          }
        >
          {feed ? "Refresh trends" : "Find trending searches"}
        </Btn>
        <LinkOut href={"https://trends.google.com/trending?geo=" + geo}>
          Trending now
        </LinkOut>
      </div>
      {feed && (
        <>
          <div className="between">
            <small>
              {feed.stale ? "Stale feed · last successful refresh" : "Fetched"}{" "}
              {date(feed.fetched)}
            </small>
            <Btn onClick={() => show(!all)}>
              {all ? "Filter by terms" : "Show all searches"}
            </Btn>
          </div>
          {!rows?.length && (
            <p>
              No matching searches in this regional feed. Try broader terms or
              Web leads.
            </p>
          )}
          {rows?.map((t) => (
            <div className="item stack" key={t.url + t.published}>
              <div className="between">
                <LinkOut href={t.url}>{t.query}</LinkOut>
                <small>
                  {t.geo} · {date(t.published)}{" "}
                  {t.traffic && " · ~" + t.traffic + " searches"}
                </small>
              </div>
              <div className="group">
                <Btn onClick={() => search(t.query, t.geo)}>Search YouTube</Btn>
              </div>
              <details>
                <summary>Shortlist this trend</summary>
                <form
                  onSubmit={submit((f) =>
                    run("Saving trend…", () =>
                      mutate({
                        type: "trend",
                        geo,
                        query: t.query,
                        published: t.published,
                        question: val(f, "question"),
                      }),
                    ),
                  )}
                >
                  <Question />
                  <Btn type="submit">Save to shortlist</Btn>
                </form>
              </details>
            </div>
          ))}
        </>
      )}
    </>
  );
}
export function VideoSearch({
  run,
  mutate,
  available,
  queries,
  seed,
}: {
  available: boolean;
  queries: string[];
  seed: { q: string; geo: string };
} & SourceProps) {
  const [params, set] = useState({
    ...seed,
    days: "7",
    order: "relevance",
    lang: "en",
    duration: "any",
  });
  const [page, setPage] = useState<SearchPage>();
  function change(key: string, value: string) {
    set({ ...params, [key]: value });
    setPage(undefined);
  }
  function search(next = false) {
    run("Searching YouTube…", async () => {
      const query = new URLSearchParams(params);
      if (next && page?.value.next) {
        query.set("page", page.value.next);
        query.set("after", page.value.after);
      }
      const result = await read<SearchPage>("/api/youtube/search?" + query);
      setPage(result);
    });
  }
  const saved = queries.includes(params.q.trim());
  return (
    <>
      <form onSubmit={submit(() => search())}>
        {queries.length > 0 && (
          <div className="group">
            {queries.map((q) => (
              <Btn key={q} onClick={() => change("q", q)}>
                {q}
              </Btn>
            ))}
          </div>
        )}
        <label>
          Search YouTube
          <input
            required
            maxLength={200}
            value={params.q}
            onChange={(e) => change("q", e.target.value)}
          />
        </label>
        <div className="source-grid">
          <label>
            Sort by
            <select
              value={params.order}
              onChange={(e) => change("order", e.target.value)}
            >
              <option value="relevance">Most relevant</option>
              <option value="date">Newest</option>
              <option value="viewCount">Most viewed recent uploads</option>
            </select>
          </label>
          <label>
            Uploaded within
            <select
              value={params.days}
              onChange={(e) => change("days", e.target.value)}
            >
              <option value="1">24 hours</option>
              <option value="7">7 days</option>
              <option value="28">28 days</option>
            </select>
          </label>
          <label>
            Duration
            <select
              value={params.duration}
              onChange={(e) => change("duration", e.target.value)}
            >
              <option value="any">All videos</option>
              <option value="short">Under 4 minutes</option>
            </select>
          </label>
          <Region geo={params.geo} change={(g) => change("geo", g)} />
          <label>
            Language code
            <input
              required
              pattern="[a-z]{2}"
              maxLength={2}
              value={params.lang}
              onChange={(e) => change("lang", e.target.value)}
            />
          </label>
        </div>
        <small>
          Short videos can include regular uploads. Confirm Shorts when you
          save. View counts cover the video’s lifetime.
        </small>
        <div className="group">
          <Btn type="submit" className="primary" disabled={!available}>
            Search YouTube
          </Btn>
          <Btn
            disabled={!params.q.trim()}
            onClick={() =>
              run("Updating searches…", () =>
                mutate({ type: "query", query: params.q, remove: saved }),
              )
            }
          >
            {saved ? "Forget search" : "Save search"}
          </Btn>
        </div>
        {!available && (
          <p>
            YouTube search needs a server API key. Use Studio links to add
            videos manually.
          </p>
        )}
      </form>
      {page && (
        <>
          <small>YouTube · {date(page.fetched)}</small>
          {!page.value.videos.length && (
            <p>No public results. Try a wider time window.</p>
          )}
          {page.value.videos.map((v) => (
            <div className="item stack" key={v.id}>
              <div className="video-row">
                {v.image && (
                  <a href={v.url} target="_blank" rel="noreferrer">
                    <img alt="" src={v.image} />
                  </a>
                )}
                <div>
                  <LinkOut href={v.url}>{v.title}</LinkOut>
                  <p>{v.channel}</p>
                  <small>
                    {date(v.published)} ·{" "}
                    {v.live !== "none" && v.live
                      ? v.live
                      : v.duration.replace(/^PT/, "").toLowerCase()}{" "}
                    {v.views &&
                      " · " + Number(v.views).toLocaleString() + " views"}
                  </small>
                </div>
              </div>
              <details>
                <summary>Shortlist this video</summary>
                <form
                  onSubmit={submit((f) =>
                    run("Checking video…", () =>
                      mutate({
                        type: "videos",
                        links: [v.url],
                        source: "YouTube search",
                        format: val(f, "format"),
                        question: val(f, "question"),
                      }),
                    ),
                  )}
                >
                  <Format />
                  <Question />
                  <Btn type="submit">Save to shortlist</Btn>
                </form>
              </details>
            </div>
          ))}
          {page.value.next && <Btn onClick={() => search(true)}>Next page</Btn>}
        </>
      )}
    </>
  );
}
export function OwnerChannel({
  run,
  configured,
}: {
  run: Run;
  configured: boolean;
}) {
  const [owner, set] = useState<Channel>();
  const [notice, notify] = useState("");
  const endpoint = "/api/youtube/channel";
  function uploads(page = "") {
    run("Checking channel…", async () =>
      set(await read<Channel>(endpoint, { action: "uploads", page })),
    );
  }
  return (
    <>
      <p>
        Review your channel’s uploads privately for previous coverage. Only Val
        can access this view. Google will ask for read-only YouTube access.
        Choose System Prompt when selecting your account.
      </p>
      <p>
        <LinkOut href="/privacy">Privacy and deletion</LinkOut> ·{" "}
        <LinkOut href="https://www.youtube.com/t/terms">YouTube terms</LinkOut>
      </p>
      {!configured && (
        <p>
          Set up Google OAuth and the expected channel ID on the server to
          connect.
        </p>
      )}
      <div className="group">
        <Btn disabled={!configured} onClick={() => uploads()}>
          Check uploads
        </Btn>
        <Btn
          disabled={!configured}
          onClick={() =>
            run("Opening Google…", async () => {
              const r = await read<{ url: string }>(endpoint, {
                action: "connect",
              });
              location.assign(r.url);
            })
          }
        >
          Connect Google
        </Btn>
        <Btn
          onClick={() =>
            run("Disconnecting…", async () => {
              const result = await read<{ revoked: boolean }>(endpoint, {
                action: "disconnect",
              });
              set(undefined);
              notify(
                result.revoked
                  ? "Channel disconnected."
                  : "Local connection deleted. Remove access in your Google Account too.",
              );
            })
          }
        >
          Disconnect and delete
        </Btn>
      </div>
      {notice && (
        <p>
          {notice}{" "}
          <LinkOut href="https://myaccount.google.com/connections">
            Manage Google access
          </LinkOut>
        </p>
      )}
      {owner === null && <p>Connect your channel to view its uploads.</p>}
      {owner && (
        <>
          <h3>{owner.title}</h3>
          <small>{owner.id} · Private to Val</small>
          {owner.uploads.map((v) => (
            <LinkOut key={v.url} href={v.url}>
              {v.title}
            </LinkOut>
          ))}
          {owner.next && (
            <Btn onClick={() => uploads(owner.next)}>Next uploads</Btn>
          )}
        </>
      )}
    </>
  );
}
