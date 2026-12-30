import { SaxesParser } from "saxes";
import { RequestError } from "./studio";
import { publicCache } from "./public-cache";
import { z } from "zod";
export const country = z.enum([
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
]);
export type Trend = {
  query: string;
  traffic: string;
  published: number;
  geo: string;
  url: string;
};
export function parseFeed(xml: string, geo: string) {
  const trends: Trend[] = [];
  const parser = new SaxesParser();
  let current: Record<string, string> | undefined;
  let field = "";
  let depth = 0;
  parser.on("doctype", () => {
    throw Error("Unsupported document type");
  });
  parser.on("opentag", (tag) => {
    if (++depth > 32) throw Error("Invalid nesting");
    if (tag.name === "item") current = {};
    field = tag.name;
  });
  function append(value: string) {
    if (current && ["title", "pubDate", "ht:approx_traffic"].includes(field))
      current[field] = (current[field] || "") + value;
  }
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", (tag) => {
    depth--;
    field = "";
    if (tag.name !== "item" || !current) return;
    const query = current.title?.trim();
    const published = Date.parse(current.pubDate);
    if (
      query &&
      query.length <= 200 &&
      Number.isFinite(published) &&
      !trends.some((t) => t.query === query && t.published === published)
    ) {
      trends.push({
        query,
        geo,
        published,
        traffic: current["ht:approx_traffic"]?.trim().slice(0, 32) || "",
        url:
          "https://trends.google.com/trends/explore?" +
          new URLSearchParams({ geo, q: query, date: "now 7-d" }),
      });
    }
    current = undefined;
  });
  parser.write(xml).close();
  if (!trends.length && !xml.includes("<channel>")) throw Error("Invalid feed");
  return trends;
}
export const trends = publicCache(
  600000,
  async (geo) => {
    country.parse(geo);
    try {
      const res = await fetch(
        "https://trends.google.com/trending/rss?geo=" + geo,
        {
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(9000),
        },
      );
      if (!res.ok || !res.body) throw Error();
      const decoder = new TextDecoder();
      let xml = "",
        bytes = 0;
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 1000000) {
          await reader.cancel();
          throw Error();
        }
        xml += decoder.decode(value, { stream: true });
      }
      return parseFeed(xml + decoder.decode(), geo);
    } catch {
      throw new RequestError(
        "Google Trends is unavailable. Retry or try Web leads.",
        502,
      );
    }
  },
  true,
);
