// src/lib/supabase/fetch-all.ts
// Helper to paginate through Supabase queries that exceed PostgREST's
// 1,000-row response cap. Without it, large tables get silently truncated and
// sector graphs, connection counts and API totals come out understated.
//
// Two things this deliberately does NOT do:
//
//   1. It does not return a partial result. The previous version returned
//      `{ data: whatWasReadSoFar, error }`, and a caller that destructured
//      only `data` — as /api/v1/elections did — served understated donation
//      totals with a 200. Short reads now throw, so one cannot be ignored by
//      accident.
//   2. It does not assume a short page means the end of the data. That is
//      indistinguishable from the server hitting its row cap, which is what
//      truncated an earlier ingest loader to exactly 1,000 rows.
//
// `.range()` also makes Postgres re-walk every preceding row, so deep pages
// slow down until they hit the statement timeout — and the tables here are
// large enough for that to bite: donations 1.5M rows, entities 532k,
// relationships 308k (the original comment here said 3,300 / 5,700 / 6,200).
// Pass `idColumn` to page by keyset instead, which is flat-cost; the query
// must then select that column and not impose a conflicting order.

export class PartialReadError extends Error {
  readonly rowsRead: number;

  constructor(message: string, rowsRead: number) {
    super(message);
    this.name = "PartialReadError";
    this.rowsRead = rowsRead;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchAll<T = any>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  options: { pageSize?: number; idColumn?: string; attempts?: number } = {},
): Promise<{ data: T[]; error: null }> {
  const { pageSize = 1000, idColumn, attempts = 3 } = options;
  const all: T[] = [];
  let from = 0;
  let lastId: string | number | null = null;

  for (;;) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let page: any[] | null = null;
    let lastError: { message: string } | null = null;

    for (let attempt = 0; attempt < attempts && page === null; attempt++) {
      const scoped = idColumn
        ? (lastId === null
          ? query.order(idColumn, { ascending: true }).limit(pageSize)
          : query.gt(idColumn, lastId).order(idColumn, { ascending: true }).limit(pageSize))
        : query.range(from, from + pageSize - 1);

      const { data, error } = await scoped;
      if (error) {
        lastError = error;
        if (attempt < attempts - 1) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        }
      } else {
        page = data ?? [];
      }
    }

    if (page === null) {
      throw new PartialReadError(
        `paginated read failed after ${all.length} rows: ${lastError?.message ?? "unknown error"}`,
        all.length,
      );
    }

    if (page.length === 0) break;
    all.push(...(page as T[]));

    if (idColumn) {
      lastId = page[page.length - 1][idColumn] as string | number;
    } else {
      from += page.length;
    }
  }

  return { data: all, error: null };
}
