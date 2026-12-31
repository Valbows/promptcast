import { z } from "zod";
import { publicCache } from "./public-cache";
import { RequestError } from "./studio";
import { country } from "./trends";

export function videoId(link: string) {
  const url = URL.parse(link);
  if (
    !url ||
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port
  )
    throw new RequestError("Enter a YouTube video link.");
  const parts = url.pathname.split("/");
  let id;
  if (url.hostname === "youtu.be" && parts.length === 2) id = parts[1];
  if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
    ].includes(url.hostname)
  ) {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    if (["shorts", "embed", "live"].includes(parts[1]) && parts.length === 3)
      id = parts[2];
  }
  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id))
    throw new RequestError("Enter a watch, Shorts or youtu.be video link.");
  return id as string;
}
export const videoUrl = (id: string) => "https://www.youtube.com/watch?v=" + id;
export async function youtube(
  endpoint: string,
  params: Record<string, string>,
  access?: string,
) {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!access && !key)
    throw new RequestError(
      "The server needs a YouTube API key for public searches.",
    );
  const response = await fetch(
    "https://www.googleapis.com/youtube/v3/" +
      endpoint +
      "?" +
      new URLSearchParams(params),
    {
      headers: access
        ? { Authorization: "Bearer " + access }
        : { "X-Goog-Api-Key": key! },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!response.ok)
    throw new RequestError(
      response.status === 403 || response.status === 429
        ? "Check YouTube access and daily quota. Try again later."
        : "YouTube is unavailable. Retry or reconnect.",
      502,
    );
  return response.json();
}
const video = z.object({
  id: z.string().regex(/^[\w-]{11}$/),
  snippet: z.object({
    title: z.string(),
    channelTitle: z.string(),
    publishedAt: z.string(),
    thumbnails: z
      .object({ medium: z.object({ url: z.string() }).optional() })
      .optional(),
    liveBroadcastContent: z.string().optional(),
  }),
  status: z.object({ privacyStatus: z.string(), uploadStatus: z.string() }),
  contentDetails: z.object({ duration: z.string() }),
  statistics: z.object({ viewCount: z.string().optional() }).optional(),
});
export async function publicVideos(ids: string[]) {
  if (!ids.length) return [];
  const res = await youtube("videos", {
    part: "snippet,contentDetails,status,statistics",
    id: ids.join(","),
  });
  const list = z.array(video).parse(res.items);
  return ids.flatMap((id) => {
    const v = list.find((v) => v.id === id);
    if (
      !v ||
      v.status.privacyStatus !== "public" ||
      ["failed", "rejected", "deleted"].includes(v.status.uploadStatus)
    )
      return [];
    return [
      {
        id,
        url: videoUrl(id),
        title: v.snippet.title,
        channel: v.snippet.channelTitle,
        published: v.snippet.publishedAt,
        image: v.snippet.thumbnails?.medium?.url,
        duration: v.contentDetails.duration,
        views: v.statistics?.viewCount,
        live: v.snippet.liveBroadcastContent,
      },
    ];
  });
}
export const searchParams = z.object({
  q: z.string().trim().min(1).max(200),
  order: z.enum(["relevance", "date", "viewCount"]),
  days: z.enum(["1", "7", "28"]),
  geo: country,
  lang: z.string().regex(/^[a-z]{2}$/),
  duration: z.enum(["any", "short"]),
  page: z.string().max(512).default(""),
  after: z.string().datetime().optional(),
});
export const searchYoutube = publicCache(900000, async (key) => {
  const { q, order, days, geo, lang, duration, page, after } =
    searchParams.parse(JSON.parse(key));
  const publishedAfter =
    page && after
      ? after
      : new Date(Date.now() - Number(days) * 86400000).toISOString();
  const data = await youtube("search", {
    part: "snippet",
    type: "video",
    q,
    order,
    regionCode: geo,
    relevanceLanguage: lang,
    videoDuration: duration,
    publishedAfter,
    maxResults: "25",
    ...(page ? { pageToken: page } : {}),
  });
  const ids = z
    .array(
      z.object({ id: z.object({ videoId: z.string().regex(/^[\w-]{11}$/) }) }),
    )
    .parse(data.items)
    .map((x) => x.id.videoId);
  const videos = await publicVideos(ids);
  return {
    videos,
    next: z.string().optional().parse(data.nextPageToken),
    after: publishedAfter,
  };
});
export type SearchPage = Awaited<ReturnType<typeof searchYoutube>>;
