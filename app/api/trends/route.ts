import type { NextRequest } from "next/server";
import { failure, requireHost, respond } from "../../../lib/session";
import { country, trends } from "../../../lib/trends";
export async function GET(req: NextRequest) {
  try {
    await requireHost(req);
    return respond(
      await trends(country.parse(req.nextUrl.searchParams.get("geo"))),
    );
  } catch (e) {
    return failure(e);
  }
}
