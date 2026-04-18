// src/lib/supabase/client.ts
// Browser-side Supabase client for use in Client Components
// This client runs in the browser and uses the public anon key

import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
