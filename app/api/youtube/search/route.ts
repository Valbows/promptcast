import type { NextRequest } from "next/server";
import { failure, requireHost, respond } from "../../../../lib/session";
import { searchParams, searchYoutube } from "../../../../lib/youtube";
export async function POST(req: NextRequest) {
  try {
    await requireHost(req);
    const params = searchParams.parse(await req.json());
    return respond(await searchYoutube(JSON.stringify(params)));
  } catch (e) {
    return failure(e);
  }
}
