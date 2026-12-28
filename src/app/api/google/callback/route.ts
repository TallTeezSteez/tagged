import { P1, P2 } from "@/lib/people";
import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/api-auth";
import { connectAccount, GoogleError } from "@/lib/google";
import type { Person } from "@/lib/types";

// Google sends you back here after you allow access.
export async function GET(request: NextRequest) {
  const back = (message: string) => {
    const response = NextResponse.redirect(
      new URL(`/settings?s=calendar&google=${encodeURIComponent(message)}#google`, request.url),
    );
    response.cookies.delete({ name: "google_connect", path: "/api/google" });
    return response;
  };

  if (!(await isLoggedIn())) return NextResponse.redirect(new URL("/login", request.url));
  const params = request.nextUrl.searchParams;
  if (params.get("error")) return back("Google wasn't connected.");

  const [state, owner] = (request.cookies.get("google_connect")?.value ?? "").split(".");
  const code = params.get("code");
  if (!code || !state || state !== params.get("state") || (owner !== P1 && owner !== P2)) {
    return back("That took too long or was started somewhere else. Try connecting again.");
  }

  try {
    await connectAccount(owner as Person, code, request.nextUrl.origin);
  } catch (e) {
    console.error("Google connect failed", e);
    return back(e instanceof GoogleError ? e.message : "Google wasn't connected. Try again.");
  }
  return back("connected");
}
