import { NextRequest, NextResponse } from "next/server";
import postgres from "postgres";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Host } from "./model";
import { RequestError } from "./studio";
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const databaseUrl = process.env.DATABASE_URL?.trim();
const ca = process.env.SUPABASE_CA_CERT;
export const sql = postgres(databaseUrl!, {
  ...(ca && { ssl: { ca, rejectUnauthorized: true } }),
  max: 5,
  prepare: false,
  idle_timeout: 20,
});
export const cookie = "promptcast_session";
export const previewOnly = !databaseUrl;
export const token = (req: NextRequest) =>
  hash(req.cookies.get(cookie)?.value || "");
export async function identity(req: NextRequest): Promise<Host | null> {
  const [session] =
    await sql`update promptcast.sessions set seen=now() where token_hash=${token(req)} and expires>now() returning host`;
  return session?.host ?? null;
}
export function respond(data: unknown) {
  return NextResponse.json(data, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function failure(error: unknown) {
  if (error instanceof RequestError)
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  if (error instanceof z.ZodError)
    return NextResponse.json(
      { error: "Check the fields, lengths and web addresses." },
      { status: 400 },
    );
  return NextResponse.json(
    { error: "Studio temporarily unavailable. Please retry." },
    { status: 503 },
  );
}
export const discoveryEnabled = process.env.DISCOVERY_ENABLED !== "false";
export async function requireHost(req: NextRequest, owner = false) {
  if (previewOnly || !discoveryEnabled)
    throw new RequestError("Discovery unavailable.", 503);
  if (req.method === "POST" && req.headers.get("x-promptcast") !== "1")
    throw new RequestError("Invalid request.", 403);
  const me = await identity(req);
  if (!me || (owner && me !== "Val"))
    throw new RequestError("Sign in with the correct host profile.", 403);
  return me;
}
