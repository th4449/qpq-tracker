// src/components/entity/CycleSelector.tsx
// Client component that lets users toggle the donation cycle view on an
// entity profile. Uses URL search params so the server component can
// read the selected cycle and filter queries accordingly.

"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";

interface CycleSelectorProps {
  // The distinct cycles found in this entity's donation data
  availableCycles: number[];
  // The currently active cycle (null = all cycles)
  activeCycle: number | null;
}

export function CycleSelector({ availableCycles, activeCycle }: CycleSelectorProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Nothing to toggle if there's only one cycle or none
  if (availableCycles.length <= 1) return null;

  function handleCycleChange(cycle: number | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (cycle === null) {
      params.delete("cycle");
    } else {
      params.set("cycle", String(cycle));
    }
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className="text-[10px] text-[#94A3B8] uppercase tracking-wide mr-1">
        Cycle
      </span>
      <button
        onClick={() => handleCycleChange(null)}
        className={`text-[11px] px-2.5 py-1 rounded transition-colors ${
          activeCycle === null
            ? "bg-[#1A3656] text-white"
            : "bg-[#F5F7FA] text-[#64748B] hover:bg-[#E2E8F0]"
        }`}
      >
        All
      </button>
      {availableCycles.map((cycle) => (
        <button
          key={cycle}
          onClick={() => handleCycleChange(cycle)}
          className={`text-[11px] px-2.5 py-1 rounded transition-colors font-mono ${
            activeCycle === cycle
              ? "bg-[#1A3656] text-white"
              : "bg-[#F5F7FA] text-[#64748B] hover:bg-[#E2E8F0]"
          }`}
        >
          {cycle}
        </button>
      ))}
    </div>
  );
}
