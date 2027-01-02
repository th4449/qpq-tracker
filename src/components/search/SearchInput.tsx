// src/components/search/SearchInput.tsx
// Client component that provides a search input with URL-based navigation.
// Updates the URL query parameter as the user types, which triggers a
// server-side re-render of the search results.

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useCallback } from "react";
import { Search } from "lucide-react";
import { trackEventOnce } from "@/lib/analytics";

export function SearchInput({
  initialQuery = "",
  examples,
}: {
  initialQuery?: string;
  examples?: string[];
}) {
  const [value, setValue] = useState(initialQuery);
  const router = useRouter();
  const searchParams = useSearchParams();

  // Debounced navigation. We use a simple timeout approach.
  const [timer, setTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = e.target.value;
      setValue(newValue);

      // Clear any pending navigation
      if (timer) clearTimeout(timer);

      // Navigate after a brief pause so we are not hammering the server
      const t = setTimeout(() => {
        const params = new URLSearchParams(searchParams.toString());
        if (newValue.trim()) {
          params.set("q", newValue.trim());
          // Count a search once the visitor has typed a real query.
          if (newValue.trim().length >= 3) {
            trackEventOnce("pp_search", { search_source: "search_page" });
          }
        } else {
          params.delete("q");
        }
        router.push(`/search?${params.toString()}`);
      }, 300);
      setTimer(t);
    },
    [router, searchParams, timer],
  );

  // An example fills the box and searches at once, so the box and the
  // results below it stay in step.
  const runExample = useCallback(
    (term: string) => {
      if (timer) clearTimeout(timer);
      setValue(term);
      const params = new URLSearchParams(searchParams.toString());
      params.set("q", term);
      trackEventOnce("pp_search", { search_source: "search_example" });
      router.push(`/search?${params.toString()}`);
    },
    [router, searchParams, timer],
  );

  return (
    <div className="w-full max-w-2xl">
      <div className="relative">
        <Search
          size={18}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]"
        />
        <input
          type="text"
          value={value}
          onChange={handleChange}
          placeholder="Search entities, bills, or policy outcomes ..."
          className="w-full h-11 pl-10 pr-4 bg-white border border-[#D9DEE4] rounded-lg text-sm text-[#10132A] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB]"
          autoFocus
        />
      </div>
      {examples && examples.length > 0 && value.trim() === "" && (
        <p className="mt-3 text-[13px] text-[#64748B]">
          Example searches:{" "}
          {examples.map((term, i) => (
            <span key={term}>
              {i > 0 && ", "}
              <button
                type="button"
                onClick={() => runExample(term)}
                className="text-[#2563EB] hover:text-[#1A3656] underline underline-offset-2"
              >
                {term}
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
