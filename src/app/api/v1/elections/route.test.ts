import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { createServiceClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createServiceClient: vi.fn() }));

it("scopes election money to the selected sector and cycle and separates outside spending", async () => {
  const result = {
    candidate_entity_id: "candidate",
    election_year: 2024,
    office: "US House",
    state: "VA",
    won: true,
    metadata: { result_source: "state results" },
    total_raised: 45000,
    total_pac_money: 10000,
  };
  const entities = [
    { id: "candidate", name: "Candidate", type: "person", sectors: [] },
    { id: "company", name: "Company", type: "organization", sectors: ["utilities"] },
    { id: "pac", name: "PAC", type: "pac", sectors: ["utilities"] },
    { id: "other", name: "Other donor", type: "organization", sectors: ["insurance"] },
  ];
  const donations = [
    { id: "1", donor_id: "company", amount: 42, type: "corporate", metadata: null },
    { id: "2", donor_id: "pac", amount: 13, type: "pac", metadata: null },
    { id: "3", donor_id: "other", amount: 900, type: "corporate", metadata: null },
    { id: "4", donor_id: "pac", amount: 21, type: "independent_expenditure", metadata: { support_oppose: "O" } },
    { id: "5", donor_id: "pac", amount: 52, type: "electioneering_communication", metadata: null },
  ].map(row => ({ ...row, recipient_id: "candidate", cycle: "2024" }));

  const fetchFixture = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/election_results")) return Response.json([result]);
    if (url.pathname.endsWith("/entities")) return Response.json(entities);
    expect(url.pathname).toBe("/rest/v1/donations");
    expect(url.searchParams.get("cycle")).toBe("eq.2024");
    expect(url.searchParams.getAll("or")).toEqual(expect.arrayContaining([
      expect.stringContaining("unverified_name_match"),
      expect.stringContaining("unverified_recipient_match"),
    ]));
    return Response.json(url.searchParams.has("id") ? [] : donations);
  });
  vi.mocked(createServiceClient).mockReturnValue(
    createClient("http://localhost:54321", "fixture-key", { global: { fetch: fetchFixture } }),
  );

  const response = await GET(new NextRequest("http://localhost/api/v1/elections?year=2024&sector=utilities"));
  expect(response.status).toBe(200);
  const payload = await response.json();
  expect(payload.stats).toMatchObject({
    totalRaised: 55,
    totalPacMoney: 13,
    totalOpposed: 21,
    independentExpenditures: { oppose: 21 },
    electioneeringCommunications: 52,
  });
  expect(payload.links).toEqual(expect.arrayContaining([
    expect.objectContaining({ source: "candidate", type: "elected", value: 55 }),
    expect.objectContaining({ source: "pac", moneyType: "ec", value: 52 }),
  ]));
  expect(payload.links).not.toContainEqual(expect.objectContaining({ source: "other" }));
});
