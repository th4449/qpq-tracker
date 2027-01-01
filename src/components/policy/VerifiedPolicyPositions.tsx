import Link from "next/link";
import { publicSource } from "@/lib/graph-evidence";
import { verifiedPositions } from "@/lib/policy/verified-positions";
import type { PolicyPositionWithEntity } from "@/types/database";

const link = "text-[#185686] underline underline-offset-2";
const dates = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function VerifiedPolicyPositions({ rows }: { rows: PolicyPositionWithEntity[] }) {
  const entries = verifiedPositions(rows);
  if (!entries.length) return null;
  return (
    <section
      id="verified-positions"
      aria-labelledby="verified-position-title"
      className="mb-8 rounded-lg border border-slate-300 bg-white p-4 sm:p-5"
    >
      <h2 id="verified-position-title" className="text-xl font-semibold text-slate-900">
        Verified positions on FIT21
      </h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        Selected public statements about H.R. 4763 during House floor consideration.
      </p>
      <div className="grid gap-6 lg:grid-cols-2">
        {(["support", "oppose"] as const).map((side) => {
          const positions = entries.filter((entry) => entry.position === side);
          return (
            <div key={side} aria-labelledby={"verified-" + side}>
              <h3 id={"verified-" + side} className="mb-2 font-semibold text-slate-800">
                {side === "support" ? "Support" : "Opposition"} ({positions.length})
              </h3>
              <ul className="divide-y divide-slate-200 rounded border border-slate-200">
                {positions.map((entry) => {
                  const p = entry.passage;
                  const signer = publicSource(p.signerUrl);
                  return (
                    <li key={entry.id} className="space-y-1.5 p-3 text-sm">
                      <Link href={"/entity/" + entry.entity_id} prefetch={false} className={link + " font-semibold"}>
                        {entry.name}
                      </Link>
                      <p className="text-xs text-slate-600">
                        {p.format} ·{" "}
                        <time dateTime={entry.evidence_date!}>
                          {dates.format(new Date(entry.evidence_date! + "T00:00:00Z"))}
                        </time>
                      </p>
                      <blockquote className="border-l-2 border-slate-300 pl-2 font-medium text-slate-900">
                        “{p.quote}”
                      </blockquote>
                      <p className="text-slate-700">{p.context}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                        <a href={entry.url} className={link} target="_blank" rel="noreferrer">
                          Exact passage · {p.sourceTitle}, {p.locator}
                        </a>
                        {signer && signer !== entry.url && (
                          <a href={signer} className={link} target="_blank" rel="noreferrer">
                            {p.signerLabel ?? "Signatories"}
                          </a>
                        )}
                        {signer === entry.url && (
                          <span className="text-slate-600">Signatories on this page</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
