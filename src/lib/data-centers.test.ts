import { expect, it, vi } from "vitest";
import { createServiceClient } from "@/lib/supabase/server";
import { getDataCenterStudy, statePoliticians } from "./data-centers";

vi.mock("@/lib/supabase/server", () => ({ createServiceClient: vi.fn() }));

it("can render a fresh preview whose SQL aggregates are null", async () => {
  const totals = { amount: 0, rows: 0 };
  const response = {
    error: null,
    data: {
      payload: { totals, states: null, families: null, politicians: null, outcomes: null },
      refreshed_at: "2026-11-26T22:00:00Z",
    },
  };
  vi.mocked(createServiceClient).mockReturnValue({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => response }) }) }),
  } as unknown as ReturnType<typeof createServiceClient>);

  const result = await getDataCenterStudy();
  expect(result?.study).toMatchObject({ totals, states: [], families: [], politicians: [], outcomes: [] });
  expect(result?.refreshedAt).toBe(response.data.refreshed_at);
  expect(statePoliticians(result!.study, "TN")).toEqual([]);
});
