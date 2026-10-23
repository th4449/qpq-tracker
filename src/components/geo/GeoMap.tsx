// src/components/geo/GeoMap.tsx
// Client component that renders a D3 choropleth map of the US, colored by
// tracked direct contributions per state. Fetches GeoJSON from a CDN and
// the per-state totals from /api/v1/geo (get_geo_state_totals, migration
// 293). Two measures are offered and labelled for what they are:
//   "by contributor state" — the donor's FEC contributor address state
//   "by candidate state"   — the recipient candidate's state
// They measure different populations, so there is no net-flow view.

"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import * as d3 from "d3";
import * as topojson from "topojson-client";

// State FIPS to abbreviation mapping for the tooltip lookup
const FIPS_TO_ABBR: Record<string, string> = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA",
  "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL",
  "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN",
  "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME",
  "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS",
  "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH",
  "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND",
  "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI",
  "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT",
  "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI",
  "56": "WY",
};

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas",
  CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii",
  ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia",
  WI: "Wisconsin", WY: "Wyoming",
};

interface StateSummary {
  state: string;
  contributor_count: number;
  total_given: number;
  top_contributors: { id: string; name: string; total: number }[];
  candidate_count: number;
  total_received: number;
  top_candidates: { id: string; name: string; total: number }[];
}

interface GeoResponse {
  definition: string | null;
  measures?: { total_given: string; total_received: string };
  states: StateSummary[];
  unavailable?: string;
}

type ViewMode = "total_given" | "total_received";

const VIEW_LABELS: Record<ViewMode, string> = {
  total_given: "Given, by contributor state",
  total_received: "Received, by candidate state",
};

const VIEW_DESCRIPTIONS: Record<ViewMode, string> = {
  total_given:
    "Tracked direct contributions summed by the contributor's FEC address state. Countable rows only; independent expenditures are not included.",
  total_received:
    "Tracked direct contributions summed by the recipient candidate's state (election results, FEC candidate linkage, or profile state). Countable rows only; independent expenditures and presidential candidates are not included.",
};

function fmtCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function GeoMap() {
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [stateData, setStateData] = useState<StateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("total_given");
  const [selectedState, setSelectedState] = useState<StateSummary | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [geoData, setGeoData] = useState<any>(null);

  // Fetch per-state totals
  useEffect(() => {
    fetch("/api/v1/geo")
      .then((r) => r.json())
      .then((d: GeoResponse) => {
        setStateData(d.states || []);
        setUnavailable(d.unavailable || null);
        setLoading(false);
      })
      .catch(() => {
        setUnavailable("the geography data request failed");
        setLoading(false);
      });
  }, []);

  // Fetch US states GeoJSON (TopoJSON from CDN)
  useEffect(() => {
    fetch(
      "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json"
    )
      .then((r) => r.json())
      .then((topology) => {
        // Convert TopoJSON to GeoJSON
        const geo = topojson.feature(topology, topology.objects.states);
        setGeoData(geo);
      })
      .catch(() => {
        // Fallback: try without topojson
        fetch(
          "https://raw.githubusercontent.com/PublicaMundi/MappingAPI/master/data/geojson/us-states.json"
        )
          .then((r) => r.json())
          .then(setGeoData)
          .catch(() => {});
      });
  }, []);

  // Build state lookup (memoized to satisfy hook dependency rules)
  const stateMap = useMemo(() => new Map(stateData.map((s) => [s.state, s])), [stateData]);

  // Render map
  const renderMap = useCallback(() => {
    if (!svgRef.current || !geoData) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const width = svgRef.current.clientWidth || 800;
    const height = width * 0.6;
    svg.attr("viewBox", `0 0 ${width} ${height}`);

    const projection = d3
      .geoAlbersUsa()
      .fitSize([width - 20, height - 20], geoData)
      .translate([width / 2, height / 2]);

    const path = d3.geoPath().projection(projection);

    const values = stateData.map((s) => s[viewMode]);
    const maxVal = d3.max(values) || 1;

    // Sequential, log-scaled so the long tail of small states stays visible
    const colorScale = (v: number) => {
      if (v <= 0) return "#F1F5F9";
      return d3.interpolateBlues(
        Math.max(0.1, Math.log10(v + 1) / Math.log10(maxVal + 1))
      );
    };

    function getStateValue(abbr: string): number {
      const s = stateMap.get(abbr);
      if (!s) return 0;
      return s[viewMode];
    }

    // Draw states
    svg
      .selectAll("path")
      .data(geoData.features)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .join("path")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .attr("d", path as any)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .attr("fill", (d: any) => {
        const fips = d.id || d.properties?.STATEFP;
        const abbr =
          FIPS_TO_ABBR[fips] || d.properties?.abbreviation || "";
        return colorScale(getStateValue(abbr));
      })
      .attr("stroke", "#94A3B8")
      .attr("stroke-width", 0.5)
      .attr("cursor", "pointer")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .on("mouseover", function (event: any, d: any) {
        d3.select(this).attr("stroke", "#1A3656").attr("stroke-width", 2);
        const fips = d.id || d.properties?.STATEFP;
        const abbr =
          FIPS_TO_ABBR[fips] || d.properties?.abbreviation || "";
        const s = stateMap.get(abbr);

        if (tooltipRef.current) {
          const name = STATE_NAMES[abbr] || abbr;
          tooltipRef.current.style.display = "block";
          tooltipRef.current.style.left = `${event.offsetX + 12}px`;
          tooltipRef.current.style.top = `${event.offsetY - 10}px`;

          if (s) {
            tooltipRef.current.innerHTML = `
              <div class="text-[11px] font-medium text-[#1A3656]">${name}</div>
              <div class="text-[10px] text-[#64748B] mt-1">
                Given by ${s.contributor_count.toLocaleString()} contributors in ${abbr}: ${fmtCurrency(s.total_given)}
              </div>
              <div class="text-[10px] text-[#64748B]">
                Received by ${s.candidate_count.toLocaleString()} ${abbr} candidates: ${fmtCurrency(s.total_received)}
              </div>
              <div class="text-[9px] text-[#94A3B8] mt-1">tracked direct contributions, all cycles</div>
            `;
          } else {
            tooltipRef.current.innerHTML = `
              <div class="text-[11px] font-medium text-[#1A3656]">${name}</div>
              <div class="text-[10px] text-[#94A3B8]">No tracked data</div>
            `;
          }
        }
      })
      .on("mouseout", function () {
        d3.select(this).attr("stroke", "#94A3B8").attr("stroke-width", 0.5);
        if (tooltipRef.current) {
          tooltipRef.current.style.display = "none";
        }
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .on("click", (_event: any, d: any) => {
        const fips = d.id || d.properties?.STATEFP;
        const abbr =
          FIPS_TO_ABBR[fips] || d.properties?.abbreviation || "";
        const s = stateMap.get(abbr);
        setSelectedState(s || null);
      });
  }, [geoData, stateData, viewMode, stateMap]);

  useEffect(() => {
    renderMap();
  }, [renderMap]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-[11px] text-[#94A3B8]">
        Loading geographic data...
      </div>
    );
  }

  if (unavailable) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-[12px] text-amber-900">
        State totals are unavailable: {unavailable}. Nothing is shown rather
        than a partial figure.
      </div>
    );
  }

  return (
    <div>
      {/* View mode toggle — two differently-based measures, no net flow */}
      <div className="flex flex-wrap gap-2 mb-2">
        {(Object.keys(VIEW_LABELS) as ViewMode[]).map((mode) => (
          <button
            key={mode}
            onClick={() => setViewMode(mode)}
            title={VIEW_DESCRIPTIONS[mode]}
            className={`px-3 py-1.5 text-[11px] rounded-md transition-colors ${
              viewMode === mode
                ? "bg-[#1A3656] text-white"
                : "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0]"
            }`}
          >
            {VIEW_LABELS[mode]}
          </button>
        ))}
      </div>
      <p className="text-[10px] text-[#64748B] mb-4 max-w-3xl">
        {VIEW_DESCRIPTIONS[viewMode]}
      </p>

      {/* Map container */}
      <div className="relative rounded-lg border border-[#E2E8F0] bg-white p-4">
        <svg
          ref={svgRef}
          className="w-full"
          style={{ minHeight: 400 }}
        />
        <div
          ref={tooltipRef}
          className="absolute pointer-events-none bg-white border border-[#E2E8F0] rounded-md shadow-lg p-2 z-10"
          style={{ display: "none" }}
        />
      </div>

      {/* Selected state detail */}
      {selectedState && (
        <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[12px] text-[#1A3656]">
              {STATE_NAMES[selectedState.state] || selectedState.state}
            </h3>
            <button
              onClick={() => setSelectedState(null)}
              className="text-[10px] text-[#94A3B8] hover:text-[#64748B]"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase">Contributors in state</p>
              <p className="text-[14px] text-[#1A3656]">
                {selectedState.contributor_count.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase" title={VIEW_DESCRIPTIONS.total_given}>
                Given, by contributor state
              </p>
              <p className="text-[14px] text-[#1A3656]">
                {fmtCurrency(selectedState.total_given)}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase">Candidates in state</p>
              <p className="text-[14px] text-[#1A3656]">
                {selectedState.candidate_count.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase" title={VIEW_DESCRIPTIONS.total_received}>
                Received, by candidate state
              </p>
              <p className="text-[14px] text-[#1A3656]">
                {fmtCurrency(selectedState.total_received)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Top contributors */}
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase mb-2">
                Top contributors (tracked direct giving)
              </p>
              {selectedState.top_contributors.map((d, i) => (
                <div
                  key={d.id}
                  className="flex items-center gap-2 py-1 text-[11px]"
                >
                  <span className="text-[#94A3B8] w-4 text-right">
                    {i + 1}.
                  </span>
                  <a
                    href={`/entity/${d.id}`}
                    className="text-[#2563EB] hover:underline flex-1 truncate"
                  >
                    {d.name}
                  </a>
                  <span className="text-[#64748B]">{fmtCurrency(d.total)}</span>
                </div>
              ))}
              {selectedState.top_contributors.length === 0 && (
                <p className="text-[10px] text-[#94A3B8]">None tracked</p>
              )}
            </div>

            {/* Top candidates */}
            <div>
              <p className="text-[10px] text-[#94A3B8] uppercase mb-2">
                Top candidates (tracked direct receipts)
              </p>
              {selectedState.top_candidates.map((r, i) => (
                <div
                  key={r.id}
                  className="flex items-center gap-2 py-1 text-[11px]"
                >
                  <span className="text-[#94A3B8] w-4 text-right">
                    {i + 1}.
                  </span>
                  <a
                    href={`/entity/${r.id}`}
                    className="text-[#2563EB] hover:underline flex-1 truncate"
                  >
                    {r.name}
                  </a>
                  <span className="text-[#64748B]">{fmtCurrency(r.total)}</span>
                </div>
              ))}
              {selectedState.top_candidates.length === 0 && (
                <p className="text-[10px] text-[#94A3B8]">None tracked</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
