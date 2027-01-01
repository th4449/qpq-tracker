// src/app/investigations/[slug]/InvestigationSteps.tsx
// Client component for the interactive step-by-step investigation viewer.
// Users progress through stops with next/back buttons, each stop showing
// the entity card, narrative, and a connection arrow to the next stop.

"use client";

import { useState } from "react";
import Link from "next/link";
import type { EnrichedStop } from "./page";

// Currency formatter — defined inside the client component so it doesn't
// need to be serialized across the server/client boundary.
function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function InvestigationSteps({
  stops,
  accentColor,
  typeColors,
  typeLabels,
}: {
  stops: EnrichedStop[];
  accentColor: string;
  typeColors: Record<string, string>;
  typeLabels: Record<string, string>;
}) {
  const [currentStep, setCurrentStep] = useState(0);
  const [viewMode, setViewMode] = useState<"step" | "all">("step");

  if (stops.length === 0) {
    return (
      <div className="border border-dashed border-[#D9DEE4] rounded-lg p-8 text-center">
        <p className="text-[13px] text-[#64748B]">
          This investigation has no stops yet. Check back soon.
        </p>
      </div>
    );
  }

  // Determine display name and type for a stop
  function getStopInfo(stop: EnrichedStop) {
    if (stop.entity) {
      return {
        name: stop.entity.name,
        type: stop.entity.type,
        description: stop.entity.description,
        href: `/entity/${stop.entity.id}`,
      };
    }
    if (stop.outcome) {
      return {
        name: stop.outcome.title,
        type: stop.outcome.type,
        description: stop.outcome.description,
        href: `/bill/${stop.outcome.id}`,
      };
    }
    return {
      name: "Unknown entity",
      type: "unknown",
      description: null,
      href: "#",
    };
  }

  // Render a single stop card
  function StopCard({
    stop,
    index,
    isActive,
  }: {
    stop: EnrichedStop;
    index: number;
    isActive: boolean;
  }) {
    const info = getStopInfo(stop);
    const badgeClass = typeColors[info.type] || "bg-[#F5F7FA] text-[#64748B]";

    return (
      <div
        className={`relative transition-all duration-300 ${
          isActive
            ? "opacity-100"
            : viewMode === "all"
            ? "opacity-100"
            : "opacity-0 h-0 overflow-hidden"
        }`}
      >
        {/* Connector line */}
        {index > 0 && (viewMode === "all" || isActive) && (
          <div className="flex items-center justify-center py-3">
            <div className="flex flex-col items-center">
              <div
                className="w-0.5 h-6"
                style={{ backgroundColor: accentColor }}
              />
              <svg
                width="12"
                height="8"
                viewBox="0 0 12 8"
                className="flex-shrink-0"
              >
                <path d="M6 8L0 0h12L6 8z" fill={accentColor} />
              </svg>
              {stop.connectionType && (
                <span className="text-[9px] text-[#94A3B8] mt-1">
                  {stop.connectionType.replace(/_/g, " ")}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Stop card */}
        <div
          className={`border rounded-lg overflow-hidden transition-shadow ${
            isActive ? "shadow-md border-[#D9DEE4]" : "border-[#E8EBF0]"
          }`}
        >
          {/* Step accent bar */}
          <div
            className="h-1"
            style={{ backgroundColor: isActive ? accentColor : "#E8EBF0" }}
          />

          <div className="p-5">
            {/* Step number and headline */}
            <div className="flex items-start gap-3 mb-3">
              <span
                className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[11px] text-white font-medium"
                style={{ backgroundColor: accentColor }}
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] font-normal text-[#10132A] leading-snug">
                  {stop.headline}
                </h3>
              </div>
            </div>

            {/* Entity badge */}
            <div className="flex items-center gap-2 mb-3 ml-9">
              <Link
                href={info.href}
                prefetch={false}
                className="text-[13px] text-[#2563EB] hover:underline font-medium truncate"
              >
                {info.name}
              </Link>
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wide ${badgeClass}`}
              >
                {typeLabels[info.type] || info.type}
              </span>
              {stop.amount && (
                <span
                  className="text-[12px] font-mono text-[#10132A] ml-auto"
                  title={stop.amountLabel ?? undefined}
                >
                  {formatCurrency(stop.amount)}
                </span>
              )}
            </div>
            {/* Every figure says what it measures (credibility invariant 1). */}
            {stop.amount && stop.amountLabel && (
              <p className="text-[10px] text-[#94A3B8] ml-9 -mt-2 mb-3 text-right">
                {stop.amountLabel}
              </p>
            )}

            {/* Narrative */}
            <p className="text-[13px] text-[#64748B] leading-relaxed ml-9">
              {stop.narrative}
            </p>

            {/* Per-stop provenance: a source link, or an editorial mark when
                the stop is context rather than a sourced record. */}
            <div className="ml-9 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
              {stop.editorial && (
                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 uppercase tracking-wide">
                  editorial context
                </span>
              )}
              {(stop.sources ?? []).map((src, i) => (
                <a
                  key={i}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#2563EB] hover:underline"
                >
                  {src.label}
                </a>
              ))}
              {!stop.editorial && (stop.sources ?? []).length === 0 && (
                <span className="text-[#94A3B8] italic">source pending</span>
              )}
            </div>

            {/* Description from database */}
            {info.description && (
              <p className="text-[11px] text-[#94A3B8] mt-2 ml-9 leading-relaxed italic">
                {info.description.length > 200
                  ? info.description.slice(0, 200) + "..."
                  : info.description}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Controls bar */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewMode("step")}
            className={`text-[11px] px-3 py-1.5 rounded transition-colors ${
              viewMode === "step"
                ? "bg-[#10132A] text-white"
                : "bg-[#F5F7FA] text-[#64748B] hover:bg-[#E8EBF0]"
            }`}
          >
            Step by Step
          </button>
          <button
            onClick={() => setViewMode("all")}
            className={`text-[11px] px-3 py-1.5 rounded transition-colors ${
              viewMode === "all"
                ? "bg-[#10132A] text-white"
                : "bg-[#F5F7FA] text-[#64748B] hover:bg-[#E8EBF0]"
            }`}
          >
            Full Trail
          </button>
        </div>

        {viewMode === "step" && (
          <span className="text-[11px] text-[#94A3B8]">
            Step {currentStep + 1} of {stops.length}
          </span>
        )}
      </div>

      {/* Progress bar (step mode only) */}
      {viewMode === "step" && (
        <div className="flex gap-1 mb-5">
          {stops.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentStep(i)}
              className="flex-1 h-1.5 rounded-full transition-colors"
              style={{
                backgroundColor:
                  i <= currentStep ? accentColor : "#E8EBF0",
              }}
            />
          ))}
        </div>
      )}

      {/* Stop cards */}
      <div className="space-y-0">
        {stops.map((stop, i) => (
          <StopCard
            key={stop.entityId}
            stop={stop}
            index={i}
            isActive={viewMode === "all" || i === currentStep}
          />
        ))}
      </div>

      {/* Navigation buttons (step mode only) */}
      {viewMode === "step" && (
        <div className="flex items-center justify-between mt-6">
          <button
            onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
            disabled={currentStep === 0}
            className="text-[12px] px-4 py-2 rounded border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            &larr; Previous
          </button>

          {currentStep < stops.length - 1 ? (
            <button
              onClick={() =>
                setCurrentStep(Math.min(stops.length - 1, currentStep + 1))
              }
              className="text-[12px] px-4 py-2 rounded text-white transition-colors"
              style={{ backgroundColor: accentColor }}
            >
              Next Stop &rarr;
            </button>
          ) : (
            <Link
              href="/investigations"
              className="text-[12px] px-4 py-2 rounded bg-[#10132A] text-white hover:bg-[#1a1a2e] transition-colors"
            >
              All Investigations
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
