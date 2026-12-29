import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { BASE, COOKIE, NOBODY } from "@/lib/supabase/base";
import { HERE, here } from "@/lib/supabase/direct";

// Runs before every page: keeps the login session fresh and
// sends anyone who isn't logged in to /login.
export async function proxy(request: NextRequest) {
  // The calendar feed is protected by its own secret token instead of a login.
  if (request.nextUrl.pathname.startsWith("/feed/")) return NextResponse.next();
  // Inbox capture (iPhone Shortcut, Brave bookmark) uses each person's private capture key.
  if (request.nextUrl.pathname === "/api/capture") return NextResponse.next();
  // Reminders sync (iPhone Shortcut) uses the same private key (checked in the route). /api/tick is the timer's knock.
  if (["/api/reminders", "/api/tick"].includes(request.nextUrl.pathname)) return NextResponse.next();
  // The home server's nightly receipt copy and Excel export use Finance's home server key
  // (checked in the route). The Export button itself still goes through the login.
  if (request.nextUrl.pathname === "/api/finance/receipts") return NextResponse.next();
  // The home server's nightly photo backup uses the same key (checked in the route).
  if (request.nextUrl.pathname === "/api/backup/photos") return NextResponse.next();
  if (request.nextUrl.pathname === "/api/finance/export" && request.nextUrl.searchParams.has("key")) return NextResponse.next();
  // The privacy policy and terms are public, because Google asks for them.
  if (["/privacy", "/terms"].includes(request.nextUrl.pathname)) return NextResponse.next();
  // /tagged3-gallery is a local-only test page (fake data, no login); it 404s itself
  // outside development, so this is just a login bypass, not a real route to protect.
  if (["/tagged3-gallery"].includes(request.nextUrl.pathname) && process.env.NODE_ENV === "development") {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    HERE + BASE,
    NOBODY,
    {
      cookieOptions: COOKIE,
      global: { fetch: here(false) },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const loggedIn = !!data?.claims;
  const onLogin = request.nextUrl.pathname === "/login";

  if (!loggedIn && !onLogin) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (loggedIn && onLogin) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return response;
}

export const config = {
  // Skip static files and images, and the backend (src/backend), which checks the login itself on every request.
  matcher: [
    "/((?!api/db/|_next/static|_next/image|manifest.webmanifest|sw\\.js$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2)$).*)",
  ],
};
