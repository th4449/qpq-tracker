// src/components/entity/EntityPolicyPositions.tsx
// Reverse lookup on the entity profile: the finance -> policy events this
// entity has taken a recorded position on, with the stance and a link to the
// event. Renders nothing when the entity has no such positions.

import { publicSource } from "@/lib/graph-evidence";
import { readVerifiedPassage } from "@/lib/policy/verified-positions";
import Link from "next/link";
import type { EntityPolicyPosition, PolicyPosition } from "@/types/database";
import { stanceEdgeLabel } from "@/lib/queries/policy-events";

const STANCE_BADGE: Record<PolicyPosition, string> = {
  support: "bg-green-100 text-green-800",
  oppose: "bg-red-100 text-red-800",
  neutral: "bg-slate-100 text-slate-700",
  unknown: "bg-slate-100 text-slate-500",
};

const STANCE_LABEL: Record<PolicyPosition, string> = {
  support: "Supported",
  oppose: "Opposed",
  neutral: "Commented",
  unknown: "Position on record",
};

export function EntityPolicyPositions({ positions }: { positions: EntityPolicyPosition[] }) {
  if (!positions || positions.length === 0) return null;

  return (
    <div className="mb-8">
      <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
        Financial policy positions
      </h2>
      <div className="border border-[#D9DEE4] rounded bg-white divide-y divide-[#E2E8F0]">
        {positions.map((p) => {
          const passage = readVerifiedPassage(p.evidence_metadata);
          const source = publicSource(p.source_url);
          return (
            <div key={p.event.id} className="p-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  href={`/policy/${p.event.slug}`}
                  prefetch={false}
                  className="text-[13px] text-[#2563EB] hover:text-[#1A3656]"
                >
                  {p.event.title}
                </Link>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  {passage?.format ?? stanceEdgeLabel(p.relationship_type)}
                  {source ? (
                    <>
                      {" · "}
                      <a
                        href={source}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#2563EB] hover:text-[#1A3656]"
                      >
                        {passage ? "Exact passage · " + passage.locator : "source"}
                      </a>
                    </>
                  ) : null}
                </p>
                {passage && <p className="mt-1 text-sm text-slate-800">“{passage.quote}”</p>}
              </div>
              <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full ${STANCE_BADGE[p.stance]}`}>
                {/* An LDA filing records that the client lobbied ON the event;
                  it carries no direction, so it must not read as "Commented". */}
                {p.relationship_type === "lobbied_for" ? "Lobbied on" : STANCE_LABEL[p.stance]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
