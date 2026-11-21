import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { getStoredMatch } from "@/lib/matches";
import { getMatchTimeline } from "@/lib/timeline";

/** Timeline digest of a stored match (JSON). Session required, like every page. */
export async function GET(_req: Request, ctx: RouteContext<"/api/partidas/[id]/timeline">) {
  if (!(await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const match = await getStoredMatch(decodeURIComponent(id));
  if (!match) return NextResponse.json({ error: "not found" }, { status: 404 });
  const result = await getMatchTimeline(match);
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
