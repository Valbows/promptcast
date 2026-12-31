import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { z } from "zod";
import { sql, hash } from "./session";
import { RequestError } from "./studio";
import { videoUrl, youtube } from "./youtube";

export function redirectUri() {
  return process.env.GOOGLE_REDIRECT_URI?.trim() || "";
}
function channelId() {
  return process.env.YOUTUBE_CHANNEL_ID?.trim() || "";
}
function tokenKey() {
  return process.env.GOOGLE_TOKEN_KEY?.trim() || "";
}
export function configured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
    process.env.GOOGLE_CLIENT_SECRET?.trim() &&
    redirectUri() &&
    /^UC[\w-]{22}$/.test(channelId()) &&
    /^[a-f0-9]{64}$/i.test(tokenKey()),
  );
}
function credentials() {
  if (!configured())
    throw new RequestError(
      "Configure Google OAuth and the System Prompt channel ID on the server.",
    );
  return {
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
  };
}
function encryptionKey() {
  credentials();
  return Buffer.from(tokenKey(), "hex");
}
export function seal(refresh: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(refresh, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function unseal(value: string) {
  const data = Buffer.from(value, "base64");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    data.subarray(0, 12),
  );
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
export async function connect(session: string) {
  const { client_id } = credentials();
  const state = randomBytes(32).toString("base64url");
  await sql`insert into promptcast.youtube_connection(host,generation,state_hash,session_hash,expires)
 values ('Val',${randomUUID()},${hash(state)},${session},now()+interval '10 minutes')
 on conflict(host) do update set generation=excluded.generation,state_hash=excluded.state_hash,session_hash=excluded.session_hash,expires=excluded.expires`;
  return {
    url:
      "https://accounts.google.com/o/oauth2/v2/auth?" +
      new URLSearchParams({
        client_id,
        redirect_uri: redirectUri(),
        response_type: "code",
        scope: "https://www.googleapis.com/auth/youtube.readonly",
        access_type: "offline",
        prompt: "consent select_account",
        state,
      }),
  };
}
async function exchange(params: Record<string, string>, encrypted?: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ ...credentials(), ...params }),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  if (!response.ok) {
    if (result.error === "invalid_grant" && encrypted) {
      await sql`delete from promptcast.youtube_connection where host='Val' and encrypted_refresh=${encrypted}`;
    }
    throw new RequestError(
      "Google authorization expired or was declined. Reconnect your channel.",
    );
  }
  return z
    .object({ access_token: z.string(), refresh_token: z.string().optional() })
    .parse(result);
}
export async function channelFor(access: string) {
  const data = await youtube(
    "channels",
    { mine: "true", part: "snippet,contentDetails" },
    access,
  );
  const channels = z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({ title: z.string() }),
        contentDetails: z.object({
          relatedPlaylists: z.object({ uploads: z.string() }),
        }),
      }),
    )
    .parse(data.items);
  const channel = channels.find((c) => c.id === channelId());
  if (!channel)
    throw new RequestError(
      "Choose the configured System Prompt channel or its Brand Account.",
      403,
    );
  return channel;
}
export async function callback(session: string, state: string, code: string) {
  const [flow] =
    await sql`update promptcast.youtube_connection set state_hash=null,expires=null,session_hash=null
 where host='Val' and session_hash=${session} and state_hash=${hash(state)} and expires>now() returning generation`;
  if (!flow || !code)
    throw new RequestError(
      "Google sign-in expired or was canceled. Connect again.",
    );
  const result = await exchange({
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(),
  });
  const channel = await channelFor(result.access_token);
  if (!result.refresh_token)
    throw new RequestError("Reconnect and grant offline access.");
  const saved =
    await sql`update promptcast.youtube_connection set encrypted_refresh=${seal(result.refresh_token)},channel_id=${channel.id}
 where generation=${flow.generation} and exists(select 1 from promptcast.sessions where token_hash=${session} and expires>now()) returning host`;
  if (!saved.length) throw new RequestError("Connection changed. Try again.");
}
export async function disconnect() {
  const [row] =
    await sql`delete from promptcast.youtube_connection where host='Val' returning encrypted_refresh`;
  if (!row?.encrypted_refresh) return { revoked: true };
  try {
    const result = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      body: new URLSearchParams({ token: unseal(row.encrypted_refresh) }),
      signal: AbortSignal.timeout(8000),
    });
    return { revoked: result.ok };
  } catch {
    return { revoked: false };
  }
}
export async function channel(page: string) {
  const [row] =
    await sql`select * from promptcast.youtube_connection where host='Val'`;
  if (!row?.encrypted_refresh) return null;
  if (row.channel_id !== channelId())
    throw new RequestError("Channel configuration changed. Disconnect first.");
  const result = await exchange(
    {
      grant_type: "refresh_token",
      refresh_token: unseal(row.encrypted_refresh),
    },
    row.encrypted_refresh,
  );
  const owner = await channelFor(result.access_token);
  const data = await youtube(
    "playlistItems",
    {
      part: "snippet",
      playlistId: owner.contentDetails.relatedPlaylists.uploads,
      maxResults: "25",
      ...(page ? { pageToken: page } : {}),
    },
    result.access_token,
  );
  const items = z
    .array(
      z.object({
        snippet: z.object({
          title: z.string(),
          resourceId: z.object({ videoId: z.string() }),
        }),
      }),
    )
    .parse(data.items);
  const [active] =
    await sql`select host from promptcast.youtube_connection where generation=${row.generation}`;
  if (!active) return null;
  return {
    title: owner.snippet.title,
    id: owner.id,
    uploads: items.map(({ snippet }) => ({
      title: snippet.title,
      url: videoUrl(snippet.resourceId.videoId),
    })),
    next: z.string().optional().parse(data.nextPageToken),
  };
}
export type Channel = Awaited<ReturnType<typeof channel>>;
