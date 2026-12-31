import { NextRequest } from "next/server";
import {
  cookie,
  hash,
  identity,
  sql,
  token,
  previewOnly,
  respond,
  failure,
  discoveryEnabled,
} from "../../../lib/session";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { initialShow, hosts, type Host, type Show } from "../../../lib/model";
import { apply, conflict, RequestError } from "../../../lib/studio";
import { research } from "../../../lib/research";
import { storyResearch } from "../../../lib/story-research";
import { prepareDiscovery } from "../../../lib/discovery";
import { configured } from "../../../lib/channel";

const derive = promisify(scrypt);
const random = () => randomBytes(32).toString("hex");
const inviteOnly =
  process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
const failures = new Map<string, number[]>();
async function online(): Promise<Host[]> {
  const active =
    await sql`select distinct host from promptcast.sessions where seen>now()-interval '15 seconds' and expires>now()`;
  return active.map((row) => row.host);
}
async function load() {
  let [row] = await sql`select * from promptcast.studio`;
  if (!row) {
    await sql`insert into promptcast.studio(body) values (${JSON.stringify(initialShow())}::text::jsonb) on conflict do nothing`;
    [row] = await sql`select * from promptcast.studio`;
  }
  return { show: row.body as Show, revision: row.revision as number };
}
async function invite(me: Host) {
  const host = me === "Val" ? "Peter" : "Val";
  const code = randomBytes(16).toString("base64url");
  const created = await sql`
    insert into promptcast.invitations(host,code_hash,expires)
    select ${host}, ${hash(code)}, now() + interval '24 hours'
    where not exists (select 1 from promptcast.hosts where host=${host})
    on conflict (host) do update set code_hash=excluded.code_hash, expires=excluded.expires
    returning host`;
  if (!created.length)
    throw new RequestError("Your cohost already has a profile.");
  return respond({ code, host });
}
async function login(data: unknown) {
  const { host, password, register, code } = z
    .object({
      host: z.enum(hosts),
      password: z.string().min(8).max(200),
      register: z.boolean(),
      code: z.string().trim().max(100).default(""),
    })
    .parse(data);
  const recent = (failures.get(host) || []).filter(
    (t) => t > Date.now() - 60000,
  );
  if (recent.length >= 8)
    throw new RequestError("Try signing in again in one minute.", 429);
  failures.set(host, [...recent, Date.now()]);
  const [record] = await sql`select * from promptcast.hosts where host=${host}`;
  const salt = record?.salt || random();
  const key = (await derive(password, salt, 64)) as Buffer;
  if (
    !register &&
    (!record || !timingSafeEqual(key, Buffer.from(record.password_hash, "hex")))
  ) {
    throw new RequestError("Check your host and password.", 401);
  }
  const secret = random();
  await sql.begin(async (tx) => {
    if (register) {
      if (inviteOnly) {
        const redeemed = await tx`
          delete from promptcast.invitations
          where host=${host} and code_hash=${hash(code)} and expires > now()
          returning host`;
        if (!redeemed.length)
          throw new RequestError(
            "Check your invitation code or request a new one.",
            403,
          );
      }
      const created =
        await tx`insert into promptcast.hosts(host,salt,password_hash) values (${host},${salt},${key.toString("hex")}) on conflict do nothing returning host`;
      if (!created.length)
        throw new RequestError("This profile already exists. Sign in instead.");
    }
    await tx`insert into promptcast.sessions(token_hash,host) values(${hash(secret)},${host})`;
  });
  failures.delete(host);
  const reply = respond({ ok: true });
  reply.cookies.set(cookie, secret, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 2592000,
    secure: process.env.NODE_ENV === "production",
  });
  return reply;
}
export async function GET(req: NextRequest) {
  try {
    const me = previewOnly ? null : await identity(req);
    const registered = previewOnly
      ? []
      : (await sql`select host from promptcast.hosts`).map((x) => x.host);
    if (!me)
      return respond({
        ...initialShow(),
        me,
        previewOnly,
        registered,
        inviteOnly,
        notes: {},
        online: [],
        revision: -1,
        now: Date.now(),
        ai: false,
      });
    const { show, revision } = await load();
    const notes =
      await sql`select segment,body from promptcast.notes where host=${me}`;
    return respond({
      ...show,
      picks:
        discoveryEnabled && req.nextUrl.searchParams.has("discovery")
          ? show.picks || []
          : undefined,
      discovery: discoveryEnabled
        ? {
            youtube: Boolean(process.env.YOUTUBE_API_KEY?.trim()),
            oauth: me === "Val" && configured(),
          }
        : undefined,
      revision,
      me,
      registered,
      inviteOnly,
      notes: Object.fromEntries(notes.map((n) => [n.segment, n.body])),
      online: await online(),
      now: Date.now(),
      ai: Boolean(
        process.env.OPENAI_API_KEY?.trim() &&
        process.env.PERPLEXITY_API_KEY?.trim(),
      ),
    });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: NextRequest) {
  try {
    if (previewOnly) throw new RequestError("This preview is read-only.", 503);
    if (req.headers.get("x-promptcast") !== "1")
      throw new RequestError("Invalid request", 403);
    const raw = await req.text();
    if (raw.length > 200000) throw new RequestError("Request too large.");
    const data = JSON.parse(raw);
    if (data.type === "login") return await login(data);
    const me = await identity(req);
    if (!me) throw new RequestError("Sign in to continue.", 401);
    if (data.type === "invite") return await invite(me);
    if (data.type === "logout") {
      await sql`delete from promptcast.sessions where token_hash=${token(req)}`;
      const res = respond({ ok: true });
      res.cookies.delete(cookie);
      return res;
    }
    if (data.type === "storyResearch")
      return respond(await storyResearch(data));
    if (data.type === "discover" || data.type === "research") {
      const { show } = await load();
      return respond(await research(show, data));
    }
    const discovery = data.type === "discovery" && discoveryEnabled;
    const snapshot = discovery ? await load() : null;
    const mutate = snapshot
      ? await prepareDiscovery(
          snapshot.show,
          snapshot.revision,
          data.action,
          me,
        )
      : undefined;
    if (mutate && (await identity(req)) !== me)
      throw new RequestError("Sign in to continue.", 401);
    const active = await online();
    const id = await sql.begin(async (tx) => {
      const [row] = await tx`select * from promptcast.studio for update`;
      const show: Show = row.body;
      if (data.type === "notes") {
        const { segment, value, before } = z
          .object({
            segment: z.string(),
            value: z.string().max(10000),
            before: z.string(),
          })
          .parse(data);
        if (
          !show.episodes.some((e) => e.segments.some((s) => s.id === segment))
        )
          throw new RequestError("Segment unavailable.");
        const [old] =
          await tx`select body from promptcast.notes where host=${me} and segment=${segment}`;
        if ((old?.body ?? "") !== before) conflict();
        await tx`insert into promptcast.notes(host,segment,body) values(${me},${segment},${value}) on conflict(host,segment) do update set body=excluded.body`;
        return;
      }
      const result = mutate
        ? mutate(show, row.revision)
        : apply(show, data, me, active, row.revision);
      await tx`update promptcast.studio set revision=revision+1,body=${JSON.stringify(show)}::text::jsonb`;
      return result;
    });
    return respond({ ok: true, id });
  } catch (error) {
    return failure(error);
  }
}
