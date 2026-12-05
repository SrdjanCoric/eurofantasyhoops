// The sign-in service. The two settings are public by design (the project address and its public
// key); every secret stays in the Supabase dashboard, never in this code or its settings.
import type { SupabaseClient, SupabaseClientOptions } from "@supabase/supabase-js";

export type SupabaseSettings = { url: string; anonKey: string };

/**
 * The project's address and public key, or null when either is missing, which means sign-in is
 * not set up on this build. Each setting is named in full so the build writes its value into the
 * site's scripts.
 */
export function supabaseSettings(): SupabaseSettings | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return url && anonKey ? { url, anonKey } : null;
}

/**
 * PKCE: a returned address carries only a one-time code, which the library exchanges for a session
 * using the secret this browser kept when the sign-in started. With this flow the library refuses a
 * session handed over in the address itself.
 */
export const AUTH_OPTIONS = {
  flowType: "pkce",
  detectSessionInUrl: true,
  persistSession: true,
  autoRefreshToken: true,
} as const satisfies SupabaseClientOptions<"public">["auth"];

let client: Promise<SupabaseClient> | null = null;

/** The one client of this page, loaded on first use; null when sign-in is not set up. */
export function getSupabase(): Promise<SupabaseClient> | null {
  const settings = supabaseSettings();
  if (settings === null) return null;
  // A failed download is not kept, so the next press tries again.
  client ??= import("@supabase/supabase-js")
    .then(({ createClient }) => createClient(settings.url, settings.anonKey, { auth: AUTH_OPTIONS }))
    .catch((error) => {
      client = null;
      throw error;
    });
  return client;
}
