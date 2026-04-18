import { createClient } from "@supabase/supabase-js";
const c = createClient(
  "https://nutvmlnldtsvpqamrurt.supabase.co",
  "sb_publishable_pMHO7e2qNWJPY-t6ppn8lQ_990bKb7s"
);
try {
  const r = await c.from("entities").select("*", { count: "exact", head: true });
  console.log(JSON.stringify({ count: r.count, error: r.error?.message ?? null, status: r.status }));
} catch (e) {
  console.log("threw", e.message, e.cause?.message ?? "");
}
