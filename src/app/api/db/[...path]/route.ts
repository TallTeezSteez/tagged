import { handle } from "@/backend";
import { BASE } from "@/lib/supabase/base";

// The app's own backend (src/backend): logins, rows, photos and live updates.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const answer = (request: Request) => handle(request, BASE);
export { answer as GET, answer as POST, answer as PUT, answer as PATCH, answer as DELETE };
