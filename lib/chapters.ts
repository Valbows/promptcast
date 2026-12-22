import { archive, type Topic } from "./model";

function chapterUrl(source: URL, seconds: number) {
  const host = source.hostname.replace(/^(www|m)\./, "");
  if (host === "open.spotify.com") {
    const episode = source.pathname.match(
      /^\/(?:intl-[^/]+\/)?episode\/([a-zA-Z0-9]+)\/?$/,
    );
    if (episode)
      return "https://open.spotify.com/episode/" + episode[1] + "?t=" + seconds;
  }
  let video: string | undefined;
  if (host === "youtu.be") video = source.pathname.split("/")[1];
  if (host === "youtube.com") {
    video = source.searchParams.get("v") || undefined;
    if (/^\/(live|shorts|embed)\//.test(source.pathname))
      video = source.pathname.split("/")[2];
  }
  if (video && /^[a-zA-Z0-9_-]{11}$/.test(video)) {
    return "https://www.youtube.com/watch?v=" + video + "&t=" + seconds + "s";
  }
  const url = new URL(source);
  url.hash = "t=" + seconds;
  return url.href;
}

function existingChapterUrl(topic: Topic) {
  // Earlier Spotify imports saved the chapter time in the fragment.
  const stamp = topic.url.match(/#t=(\d+)$/);
  if (stamp && topic.url.includes("open.spotify.com/")) {
    return chapterUrl(new URL(topic.url), Number(stamp[1]));
  }
  return topic.url;
}

export function parseChapters(
  episode: string,
  link: string,
  lines: string,
  existing: Topic[] = [],
) {
  const topics: Topic[] = [];
  const errors: string[] = [];
  const known = new Set([...archive, ...existing].map(existingChapterUrl));
  let skipped = 0;
  let source: URL;
  try {
    source = new URL(link);
  } catch {
    return { topics, errors: ["Enter a valid public episode URL."], skipped };
  }
  if (
    !["http:", "https:"].includes(source.protocol) ||
    source.username ||
    source.password
  ) {
    return { topics, errors: ["Enter a valid public episode URL."], skipped };
  }
  for (const [index, line] of lines.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const match = line
      .trim()
      .match(
        /^(?:[-*•]\s*)?\[?(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\]?\s*(?:[-–—:|]\s*|\s+)(.+)$/,
      );
    if (
      !match ||
      (match[1] && +match[2] > 59) ||
      !match[4].trim() ||
      match[4].trim().length > 180
    ) {
      errors.push(
        "Check line " +
          (index + 1) +
          ". Use a timestamp and a title of up to 180 characters.",
      );
      continue;
    }
    const seconds =
      Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    const url = chapterUrl(source, seconds);
    if (known.has(url)) {
      skipped++;
      continue;
    }
    known.add(url);
    const title = match[4].trim();
    const stamp = [match[1], match[2], match[3]].filter(Boolean).join(":");
    topics.push({
      title,
      url,
      origin: episode.trim() + " · " + stamp,
      cue:
        "What has changed since we covered " + title.replace(/\?$/, "") + "?",
    });
  }
  if (!topics.length && !skipped && !errors.length)
    errors.push("Paste at least one chapter.");
  if (topics.length > 100) errors.push("Import up to 100 chapters at a time.");
  return { topics, errors, skipped };
}
