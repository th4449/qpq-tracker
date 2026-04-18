// src/app/money-flow/page.tsx
// Sankey diagram page showing money flowing from donors through PACs
// to candidates and then to policy outcomes.

import { SankeyView } from "@/components/graph/SankeyView";

export default function MoneyFlowPage() {
  return (
    <div>
      <h1 className="text-2xl font-semibold mb-2">Follow the Money</h1>
      <p className="text-slate-600 mb-6">
        Track how money flows from donors through PACs to candidates and
        ultimately to policy outcomes. The width of each band represents
        the dollar amount of the flow.
      </p>
      <SankeyView />
    </div>
  );
}
