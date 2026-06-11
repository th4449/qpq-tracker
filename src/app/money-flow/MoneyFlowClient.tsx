// src/app/money-flow/MoneyFlowClient.tsx
// Client-side shell for the money flow page: renders the Sankey view
// (with server-fetched initial data) inside an error boundary so a
// d3-sankey rendering crash cannot take down the whole page.

"use client";

import { Component, type ReactNode } from "react";
import { SankeyView, type GraphPayload } from "@/components/graph/SankeyView";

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

export function MoneyFlowClient({
  initialSector,
  initialData,
  initialError,
}: {
  initialSector: string;
  initialData: GraphPayload | null;
  initialError: string | null;
}) {
  return (
    <SankeyErrorBoundary>
      <SankeyView
        initialSector={initialSector}
        initialData={initialData}
        initialError={initialError}
      />
    </SankeyErrorBoundary>
  );
}
