// src/components/search/SearchInput.tsx
// Client component that provides a search input with URL-based navigation.
// Updates the URL query parameter as the user types, which triggers a
// server-side re-render of the search results.

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useCallback } from "react";
import { Search } from "lucide-react";

export function SearchInput({ initialQuery = "" }: { initialQuery?: string }) {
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
        } else {
          params.delete("q");
        }
        router.push(`/search?${params.toString()}`);
      }, 300);
      setTimer(t);
    },
    [router, searchParams, timer],
  );

  return (
    <div className="relative w-full max-w-2xl">
      <Search
        size={18}
        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
      />
      <input
        type="text"
        value={value}
        onChange={handleChange}
        placeholder="Search entities, bills, or policy outcomes ..."
        className="w-full h-11 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
        autoFocus
      />
    </div>
  );
}
