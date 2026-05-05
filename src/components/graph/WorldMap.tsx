"use client";

// src/components/graph/WorldMap.tsx
// SVG choropleth world map component. Colors countries by a numeric value
// (e.g., number of FARA registrations). Uses D3 geo projections and the
// World Atlas 110m TopoJSON dataset fetched from CDN at runtime.
//
// Props:
//   countryValues – map of country name → numeric value
//   onCountryClick – optional callback when a country is clicked
//   selectedCountry – optional highlighted country name

import { useEffect, useRef, useState, useCallback } from "react";
import * as d3 from "d3";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";

// World Atlas 110m TopoJSON (small file, ~100KB)
const WORLD_TOPO_URL =
  "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

// Map ISO numeric IDs to country display names for matching. This covers
// the most common FARA countries. Names must match what the FARA page
// passes in the countryValues map.
const ISO_TO_NAME: Record<string, string[]> = {
  "004": ["Afghanistan"],
  "008": ["Albania"],
  "012": ["Algeria"],
  "024": ["Angola"],
  "032": ["Argentina"],
  "036": ["Australia"],
  "040": ["Austria"],
  "031": ["Azerbaijan"],
  "048": ["Bahrain"],
  "050": ["Bangladesh"],
  "056": ["Belgium"],
  "076": ["Brazil"],
  "100": ["Bulgaria"],
  "116": ["Cambodia"],
  "120": ["Cameroon"],
  "124": ["Canada"],
  "152": ["Chile"],
  "156": ["China", "People's Republic of China"],
  "170": ["Colombia"],
  "178": ["Congo", "Republic of the Congo"],
  "180": ["Democratic Republic of the Congo", "Congo (DRC)", "DRC"],
  "188": ["Costa Rica"],
  "191": ["Croatia"],
  "192": ["Cuba"],
  "196": ["Cyprus"],
  "203": ["Czech Republic", "Czechia"],
  "208": ["Denmark"],
  "214": ["Dominican Republic"],
  "218": ["Ecuador"],
  "818": ["Egypt"],
  "222": ["El Salvador"],
  "232": ["Eritrea"],
  "233": ["Estonia"],
  "231": ["Ethiopia"],
  "246": ["Finland"],
  "250": ["France"],
  "268": ["Georgia"],
  "276": ["Germany"],
  "288": ["Ghana"],
  "300": ["Greece"],
  "320": ["Guatemala"],
  "328": ["Guyana"],
  "332": ["Haiti"],
  "340": ["Honduras"],
  "348": ["Hungary"],
  "356": ["India"],
  "360": ["Indonesia"],
  "364": ["Iran"],
  "368": ["Iraq"],
  "372": ["Ireland"],
  "376": ["Israel"],
  "380": ["Italy"],
  "388": ["Jamaica"],
  "392": ["Japan"],
  "400": ["Jordan"],
  "398": ["Kazakhstan"],
  "404": ["Kenya"],
  "410": ["Korea, South", "South Korea", "Republic of Korea", "Korea"],
  "408": ["Korea, North", "North Korea", "DPRK"],
  "414": ["Kuwait"],
  "417": ["Kyrgyzstan"],
  "418": ["Laos"],
  "422": ["Lebanon"],
  "434": ["Libya"],
  "440": ["Lithuania"],
  "442": ["Luxembourg"],
  "458": ["Malaysia"],
  "466": ["Mali"],
  "484": ["Mexico"],
  "498": ["Moldova"],
  "504": ["Morocco"],
  "508": ["Mozambique"],
  "104": ["Myanmar", "Burma"],
  "516": ["Namibia"],
  "528": ["Netherlands"],
  "554": ["New Zealand"],
  "558": ["Nicaragua"],
  "566": ["Nigeria"],
  "578": ["Norway"],
  "512": ["Oman"],
  "586": ["Pakistan"],
  "591": ["Panama"],
  "600": ["Paraguay"],
  "604": ["Peru"],
  "608": ["Philippines"],
  "616": ["Poland"],
  "620": ["Portugal"],
  "634": ["Qatar"],
  "642": ["Romania"],
  "643": ["Russia", "Russian Federation"],
  "646": ["Rwanda"],
  "682": ["Saudi Arabia"],
  "686": ["Senegal"],
  "688": ["Serbia"],
  "694": ["Sierra Leone"],
  "702": ["Singapore"],
  "703": ["Slovakia"],
  "705": ["Slovenia"],
  "706": ["Somalia"],
  "710": ["South Africa"],
  "728": ["South Sudan"],
  "724": ["Spain"],
  "144": ["Sri Lanka"],
  "736": ["Sudan"],
  "752": ["Sweden"],
  "756": ["Switzerland"],
  "760": ["Syria"],
  "158": ["Taiwan"],
  "762": ["Tajikistan"],
  "834": ["Tanzania"],
  "764": ["Thailand"],
  "780": ["Trinidad and Tobago"],
  "788": ["Tunisia"],
  "792": ["Turkey", "Türkiye"],
  "795": ["Turkmenistan"],
  "800": ["Uganda"],
  "804": ["Ukraine"],
  "784": ["United Arab Emirates", "UAE"],
  "826": ["United Kingdom", "UK"],
  "840": ["United States", "USA"],
  "858": ["Uruguay"],
  "860": ["Uzbekistan"],
  "862": ["Venezuela"],
  "704": ["Vietnam", "Viet Nam"],
  "887": ["Yemen"],
  "894": ["Zambia"],
  "716": ["Zimbabwe"],
};

type GeoFeature = {
  type: "Feature";
  id: string;
  properties: { name: string };
  geometry: GeoJSON.Geometry;
};

type Props = {
  countryValues: Map<string, number>;
  onCountryClick?: (country: string) => void;
  selectedCountry?: string;
};

export function WorldMap({ countryValues, onCountryClick, selectedCountry }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [features, setFeatures] = useState<GeoFeature[]>([]);
  const [loading, setLoading] = useState(true);

  // Build a reverse lookup: all name variants → canonical country name from
  // the countryValues map
  const nameToCanonical = useCallback(() => {
    const map = new Map<string, string>();
    Array.from(countryValues.keys()).forEach((name) => {
      map.set(name.toLowerCase(), name);
    });
    return map;
  }, [countryValues]);

  // Match a TopoJSON feature to a country name in our data
  const matchFeature = useCallback(
    (feat: GeoFeature): string | null => {
      const canonical = nameToCanonical();
      // Try the feature properties.name first
      const propName = feat.properties?.name;
      if (propName) {
        const lower = propName.toLowerCase();
        if (canonical.has(lower)) return canonical.get(lower)!;
      }

      // Try ISO numeric ID mapping
      const isoNames = ISO_TO_NAME[feat.id];
      if (isoNames) {
        for (const name of isoNames) {
          const lower = name.toLowerCase();
          if (canonical.has(lower)) return canonical.get(lower)!;
        }
      }

      // Fuzzy: check if any canonical name contains or is contained by feat name
      if (propName) {
        const lower = propName.toLowerCase();
        const entries = Array.from(canonical.entries());
        for (let i = 0; i < entries.length; i++) {
          const [key, val] = entries[i];
          if (key.includes(lower) || lower.includes(key)) return val;
        }
      }
      return null;
    },
    [nameToCanonical]
  );

  // Fetch TopoJSON once
  useEffect(() => {
    let cancelled = false;
    fetch(WORLD_TOPO_URL)
      .then((r) => r.json())
      .then((topo: Topology) => {
        if (cancelled) return;
        const geojson = feature(
          topo,
          topo.objects.countries as GeometryCollection
        );
        setFeatures((geojson as unknown as GeoJSON.FeatureCollection).features as unknown as GeoFeature[]);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load world map data:", err);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // Color scale
  const maxVal = Math.max(1, ...Array.from(countryValues.values()));
  const colorScale = d3
    .scaleSequential(d3.interpolateBlues)
    .domain([0, maxVal]);

  // Projection
  const projection = d3
    .geoNaturalEarth1()
    .scale(155)
    .translate([480, 250]);

  const pathGen = d3.geoPath().projection(projection);

  if (loading) {
    return (
      <div className="border border-[#D9DEE4] rounded-lg p-8 text-center text-[13px] text-[#64748B]">
        Loading world map...
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Tooltip */}
      <div
        ref={tooltipRef}
        className="absolute pointer-events-none bg-[#10132A] text-white text-[12px] px-3 py-1.5 rounded-md shadow-lg z-10 transition-opacity duration-150"
        style={{ opacity: 0, top: 0, left: 0 }}
      />

      <svg
        ref={svgRef}
        viewBox="0 0 960 500"
        className="w-full h-auto border border-[#D9DEE4] rounded-lg bg-[#FAFBFC]"
        style={{ maxHeight: 500 }}
      >
        {/* Ocean background */}
        <rect width="960" height="500" fill="#F0F4F8" rx="8" />

        {/* Country paths */}
        {features.map((feat) => {
          const countryName = matchFeature(feat);
          const value = countryName ? (countryValues.get(countryName) ?? 0) : 0;
          const isSelected =
            selectedCountry &&
            countryName &&
            countryName === selectedCountry;
          const fillColor = value > 0 ? colorScale(value) : "#E2E8F0";
          const d = pathGen(feat as unknown as d3.GeoPermissibleObjects) ?? "";

          return (
            <path
              key={feat.id}
              d={d}
              fill={isSelected ? "#F59E0B" : fillColor}
              stroke={isSelected ? "#D97706" : "#CBD5E1"}
              strokeWidth={isSelected ? 1.5 : 0.5}
              className={`transition-colors ${
                countryName ? "cursor-pointer hover:brightness-90" : ""
              }`}
              onClick={() => {
                if (countryName && onCountryClick) {
                  onCountryClick(countryName);
                }
              }}
              onMouseEnter={(e) => {
                if (!tooltipRef.current) return;
                const label = countryName ?? feat.properties?.name ?? "Unknown";
                const display =
                  value > 0
                    ? `${label} — ${value} registration${value !== 1 ? "s" : ""}`
                    : label;
                tooltipRef.current.textContent = display;
                tooltipRef.current.style.opacity = "1";
                const rect = svgRef.current?.getBoundingClientRect();
                if (rect) {
                  const x = e.clientX - rect.left;
                  const y = e.clientY - rect.top;
                  tooltipRef.current.style.left = `${x + 12}px`;
                  tooltipRef.current.style.top = `${y - 28}px`;
                }
              }}
              onMouseMove={(e) => {
                if (!tooltipRef.current || !svgRef.current) return;
                const rect = svgRef.current.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                tooltipRef.current.style.left = `${x + 12}px`;
                tooltipRef.current.style.top = `${y - 28}px`;
              }}
              onMouseLeave={() => {
                if (tooltipRef.current) {
                  tooltipRef.current.style.opacity = "0";
                }
              }}
            />
          );
        })}

        {/* Legend */}
        <g transform="translate(30, 420)">
          <text fontSize="10" fill="#64748B" fontWeight="600">
            Registrations
          </text>
          <defs>
            <linearGradient id="legend-gradient">
              <stop offset="0%" stopColor={colorScale(0)} />
              <stop offset="50%" stopColor={colorScale(maxVal / 2)} />
              <stop offset="100%" stopColor={colorScale(maxVal)} />
            </linearGradient>
          </defs>
          <rect
            x="0"
            y="14"
            width="120"
            height="10"
            fill="url(#legend-gradient)"
            rx="2"
          />
          <text x="0" y="36" fontSize="9" fill="#64748B">
            0
          </text>
          <text x="110" y="36" fontSize="9" fill="#64748B" textAnchor="end">
            {maxVal}
          </text>
        </g>
      </svg>
    </div>
  );
}
