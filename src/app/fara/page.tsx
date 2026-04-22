// src/app/fara/page.tsx
// Foreign Agents Registration Act (FARA) mapping page.
// Shows the network graph filtered to the "fara" sector, with a description
// of what the FARA view shows and how to read it.

import { NetworkGraph } from "@/components/graph/NetworkGraph";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Foreign Influence Map (FARA)",
  description:
    "Network map of FARA-registered foreign agents, the foreign principals they represent, their political donations, and the legislation they lobbied for.",
};

export default function FaraPage() {
  return (
    <div>
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">Foreign Influence Map</h1>
      <p className="text-[14px] text-[#64748B] mb-4">
        This view maps FARA-registered foreign agents and the foreign
        governments or entities they represent. It shows the chain from foreign
        principal to registered agent to political donations, meetings, and
        legislative outcomes. Use this to trace how foreign money and influence
        flow through registered lobbyists into the American political system.
      </p>
      <div className="text-sm text-[#64748B] mb-6 space-y-1">
        <p>
          The foreign principal (a government, political party, or foreign
          entity) is connected to its registered agent via an employed_by edge.
          The agent&apos;s political donations appear as gave_money_to edges to
          members of Congress, and any lobbying activity shows as lobbied_for
          edges to specific bills.
        </p>
      </div>
      <NetworkGraph initialSector="fara" />
    </div>
  );
}
