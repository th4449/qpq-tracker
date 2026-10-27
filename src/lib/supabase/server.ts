// src/lib/supabase/server.ts
// Server-side Supabase client for use in Server Components, Route Handlers,
// and Server Actions. Uses @supabase/ssr with cookie handling for auth state.
// IMPORTANT: Never expose the service role key to the browser.

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Standard server client using the anon key with cookie-based auth
// Use this for all normal data fetching in server components
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // setAll is called from a Server Component where cookies
            // cannot be set. This is safe to ignore if middleware
            // is refreshing user sessions.
          }
        },
      },
    }
  );
}

// Admin client using the service role key
// Use this ONLY in server-side scripts (data ingestion, migrations)
// This bypasses Row Level Security -- handle with extreme care
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export function createServiceClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

// Anonymous client without cookies, for public reads on cached pages.
// createClient() reads cookies, and reading cookies makes the whole route
// render on every request, which is what kept the home page uncached.
export function createPublicClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
