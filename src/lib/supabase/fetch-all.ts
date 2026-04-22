// src/lib/supabase/fetch-all.ts
// Helper to paginate through Supabase queries that exceed the default
// 1,000-row limit. Without this, large tables like entities (~5,700 rows),
// relationships (~6,200 rows), and donations (~3,300 rows) get silently
// truncated, causing sector graphs and connection counts to appear empty.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchAll<T = any>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  pageSize = 1000,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const all: T[] = [];
  let from = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) return { data: all, error };
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return { data: all, error: null };
}
