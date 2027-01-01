"use client";

// src/components/graph/SankeyFilterPanel.tsx
// The two choices above the /money-flow chart: which sector, which election
// cycle. Plain labelled selects.
//
// The party choice the old panel carried stays out. Party is known for a
// candidate the FEC linkage reaches and not for a committee matched by name,
// so a party view would leave money out without saying so. /api/v1/graph
// still takes ?party= for callers who accept that.

export const SECTOR_LABELS: Record<string, string> = {
  agriculture: "Agriculture",
  chemicals: "Chemicals",
  corn: "Corn and ethanol",
  crypto: "Crypto and digital assets",
  defense: "Defense",
  energy_fossil_fuels: "Energy and fossil fuels",
  finance_banking: "Finance and banking",
  insurance: "Insurance and health plans",
  israel_lobby: "Israel lobby",
  pharmaceuticals: "Pharmaceuticals",
  sugar: "Sugar",
  tech_ai: "Tech and AI",
  utilities: "Electric utilities",
};

export function sectorLabel(s: string): string {
  return SECTOR_LABELS[s] ?? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

// Election cycles the donations table carries in volume. null is every cycle.
// Sector PAC giving is loaded from the FEC bulk files for 2020 through 2026.
export const CYCLES: (number | null)[] = [null, 2026, 2024, 2022, 2020];

export function cycleLabel(c: number | null): string {
  return c === null ? "All cycles" : `${c - 1}–${String(c).slice(2)} cycle`;
}

const selectClass =
  "block mt-1 text-[14px] text-[#10132A] bg-white border border-[#C9CED6] rounded-sm " +
  "pl-3 pr-8 py-2 min-w-[220px] focus:outline-none focus:border-[#10132A]";

export function SankeyFilterPanel({
  sectors,
  activeSector,
  activeCycle,
  onSectorChange,
  onCycleChange,
}: {
  sectors: string[];
  activeSector: string;
  activeCycle: number | null;
  onSectorChange: (sector: string) => void;
  onCycleChange: (cycle: number | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
      <label className="text-[13px] text-[#4B5563]">
        Sector
        <select
          value={activeSector}
          onChange={(e) => onSectorChange(e.target.value)}
          className={selectClass}
        >
          {sectors.map((s) => (
            <option key={s} value={s}>{sectorLabel(s)}</option>
          ))}
        </select>
      </label>
      <label className="text-[13px] text-[#4B5563]">
        Election cycle
        <select
          value={activeCycle === null ? "all" : String(activeCycle)}
          onChange={(e) => onCycleChange(e.target.value === "all" ? null : Number(e.target.value))}
          className={selectClass}
        >
          {CYCLES.map((c) => (
            <option key={c ?? "all"} value={c ?? "all"}>{cycleLabel(c)}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
