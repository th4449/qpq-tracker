import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { fit21Bill, matchTracker, type LedgerRow } from "@/lib/fit21/comparison";
import { Fit21Comparison } from "./Fit21Comparison";

export const dynamic = "force-dynamic";
export const metadata = { title: "FIT21 vote and election spending" };
const entities = {
  C00835959: "3cdf9a85-2bf8-4d54-9055-8cdf932bda88",
  C00836221: "36920a21-cc58-482a-825c-94872cd09538",
  C00848440: "08b7ee9b-0d25-4750-9108-61a122d84700",
};

export default async function Fit21Page() {
  const db = createServiceClient();
  const found = await Promise.all(
    Object.entries(entities).map(async ([committee, id]) => {
      const { data, error } = await db.rpc("committee_reconciliation_rows", { p_committee: id });
      return [committee, error || !Array.isArray(data) ? null : (data as LedgerRow[])] as const;
    }),
  );
  const byCommittee = Object.fromEntries(
    found.filter((entry): entry is readonly [string, LedgerRow[]] => entry[1] !== null),
  );
  return (
    <main className="mx-auto max-w-6xl px-4 pb-12 text-slate-900">
      <Link href={fit21Bill} className="text-sm text-blue-800 underline">
        Back to the FIT21 bill
      </Link>
      <Link href={fit21Bill + "#verified-positions"} className="ml-4 text-sm text-blue-800 underline">
        Verified support and opposition statements
      </Link>
      <Fit21Comparison
        matched={matchTracker(byCommittee)}
        unavailable={found.filter(([, rows]) => rows === null).map(([committee]) => committee)}
      />
    </main>
  );
}
