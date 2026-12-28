import { P1, P2 } from "@/lib/people";
import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/api-auth";
import { authUrl, GoogleError } from "@/lib/google";

// Starts connecting a Google account: GET /api/google/connect?owner=one
// Sends you to Google, which sends you back to /api/google/callback.
export async function GET(request: NextRequest) {
  if (!(await isLoggedIn())) return NextResponse.redirect(new URL("/login", request.url));
  const owner = request.nextUrl.searchParams.get("owner");
  if (owner !== P1 && owner !== P2) return new Response("Bad owner", { status: 400 });

  // A random value that has to come back unchanged, so nobody else can finish this for you.
  const state = crypto.randomUUID();
  let url: string;
  try {
    url = authUrl(request.nextUrl.origin, state);
  } catch (e) {
    const message = e instanceof GoogleError ? e.message : "Couldn't start connecting Google.";
    return NextResponse.redirect(new URL(`/settings?s=calendar&google=${encodeURIComponent(message)}#google`, request.url));
  }
  const response = NextResponse.redirect(url);
  response.cookies.set("google_connect", `${state}.${owner}`, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/api/google",
  });
  return response;
}
