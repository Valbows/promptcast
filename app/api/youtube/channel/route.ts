import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireHost, token, failure, respond } from "../../../../lib/session";
import {
  channel,
  connect,
  disconnect,
  callback,
} from "../../../../lib/channel";
export async function POST(req: NextRequest) {
  try {
    await requireHost(req, true);
    const data = z
      .object({
        action: z.enum(["connect", "disconnect", "uploads"]),
        page: z.string().max(512).default(""),
      })
      .parse(await req.json());
    if (data.action === "connect") return respond(await connect(token(req)));
    if (data.action === "disconnect") return respond(await disconnect());
    return respond(await channel(data.page));
  } catch (e) {
    return failure(e);
  }
}
export async function GET(req: NextRequest) {
  try {
    await requireHost(req, true);
    const params = req.nextUrl.searchParams;
    await callback(
      token(req),
      params.get("state") || "",
      params.get("code") || "",
    );
    return NextResponse.redirect(
      new URL("/?channel=connected", process.env.GOOGLE_REDIRECT_URI),
      { headers: { "Referrer-Policy": "no-referrer" } },
    );
  } catch (e) {
    return failure(e);
  }
}
