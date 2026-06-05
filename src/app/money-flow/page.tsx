// src/app/money-flow/page.tsx
// Sankey diagram page showing money flowing from donors through PACs
// to candidates and then to policy outcomes.

"use client";

import { Component, type ReactNode } from "react";
import { SankeyView } from "@/components/graph/SankeyView";
import { BackLink } from "@/components/layout/BackLink";

// Error boundary prevents d3-sankey rendering crashes from taking
// down the entire page. The Sankey layout can crash on edge cases
// like circular references or NaN coordinates — show a friendly
// message instead of the Next.js "Application error" screen.
class SankeyErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: "" };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-red-200 bg-red-50/50 p-6 text-sm">
          <p className="text-red-700 mb-1">
            The money flow visualization encountered an error.
          </p>
          <p className="text-red-500 text-xs">
            {this.state.errorMsg}
          </p>
          <button
            onClick={() => this.setState({ hasError: false, errorMsg: "" })}
            className="mt-3 text-xs text-blue-600 underline"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function MoneyFlowPage() {
  return (
    <div>
      <BackLink />
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">Follow the Money</h1>
      <p className="text-[14px] text-[#64748B] mb-6">
        Track how money flows from donors through PACs to candidates and
        ultimately to policy outcomes. The width of each band represents
        the dollar amount of the flow.
      </p>
      <SankeyErrorBoundary>
        <SankeyView />
      </SankeyErrorBoundary>
    </div>
  );
}
