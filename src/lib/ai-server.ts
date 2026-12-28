import type { AiProvider } from "@/lib/ai";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Server only: the AI routes' shared lookup.

/** The logged-in person, their AI choice and their key for it. */
export async function aiContext() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub as string | undefined;
  if (!uid) return null;
  const { data: s } = await supabase.from("ai_settings").select("provider,model,ollama_url").eq("user_id", uid).maybeSingle();
  const provider = ((s?.provider as AiProvider) ?? "gemini") as AiProvider;
  const key =
    provider === "ollama" ? null : ((await createAdminClient().rpc("ai_key_for", { p_user: uid, p_provider: provider })).data as string | null);
  return { uid, provider, model: (s?.model as string) ?? "", key };
}

