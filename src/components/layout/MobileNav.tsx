// src/components/layout/MobileNav.tsx
// Client component that handles the mobile hamburger menu and desktop
// navigation. Restructured into OpenSecrets-style data-type categories
// so users can navigate by the kind of data they want to explore.
//
// Separated from the main layout because it uses useState ("use client").

"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, ChevronDown } from "lucide-react";

// Primary navigation — the main top-level links visible in the nav bar.
// Organized by data type, mirroring how OpenSecrets structures access
// to campaign finance, lobbying, and influence data.
const PRIMARY_LINKS = [
  { href: "/", label: "Influence Map" },
  { href: "/explore", label: "Explore Connections", highlight: true },
  { href: "/search", label: "Search" },
  { href: "/leaderboard", label: "Leaderboards" },
  { href: "/sectors", label: "Industries" },
  { href: "/money-flow", label: "Money Flow" },
  { href: "/timeline", label: "Timeline" },
];

// "More" dropdown links — secondary pages grouped under an overflow menu
// to keep the top bar clean. These cover specialized data views and
// site information.
const MORE_LINKS = [
  { href: "/elections", label: "Elections" },
  { href: "/votes", label: "Votes" },
  { href: "/israel-lobby", label: "Israel Lobby" },
  { href: "/trump-inc", label: "Trump Inc" },
  { href: "/regulatory", label: "Regulatory Capture" },
  { href: "/fara", label: "Foreign Influence" },
  { href: "/about", label: "About" },
  { href: "/api-docs", label: "API" },
];

// All links combined — used by mobile nav which shows everything in a
// single scrollable list.
const ALL_LINKS = [...PRIMARY_LINKS, ...MORE_LINKS];

export function MobileNav() {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();

  return (
    <>
      {/* Hamburger button — visible only on mobile (lg:hidden) */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="lg:hidden p-2 text-slate-300 hover:text-white transition-colors"
        aria-label={isOpen ? "Close menu" : "Open menu"}
        aria-expanded={isOpen}
      >
        {isOpen ? <X size={22} /> : <Menu size={22} />}
      </button>

      {/* Mobile dropdown menu */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 bg-[#0F1923] border-t border-[#1A3656]/50 lg:hidden z-50 shadow-xl">
          <nav className="flex flex-col px-4 py-1">
            {ALL_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setIsOpen(false)}
                className={`py-3 text-[13px] border-b border-[#1A3656]/30 last:border-b-0 transition-colors ${
                  pathname === link.href
                    ? "text-white font-medium"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </>
  );
}

// Desktop navigation — rendered inline in the header, hidden on mobile.
// Primary links sit in the bar; a "More" dropdown collects overflow items.
export function DesktopNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = usePathname();

  // Check if the current page is under the "More" dropdown so we can
  // highlight the trigger when the user is on one of those pages.
  const isMoreActive = MORE_LINKS.some((l) => pathname === l.href);

  return (
    <nav className="hidden lg:flex items-center gap-1">
      {PRIMARY_LINKS.map((link) => {
        const isActive = pathname === link.href;
        const isHighlight = "highlight" in link && link.highlight;
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`px-2.5 py-1.5 text-[13px] rounded transition-colors ${
              isHighlight && !isActive
                ? "text-[#E0A458] hover:text-white hover:bg-white/5 font-medium"
                : isActive
                ? "text-white bg-white/10 font-medium"
                : "text-slate-300 hover:text-white hover:bg-white/5"
            }`}
          >
            {isHighlight && !isActive && (
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#E0A458] mr-1.5 align-middle" />
            )}
            {link.label}
          </Link>
        );
      })}

      {/* "More" dropdown for secondary pages */}
      <div
        className="relative"
        onMouseEnter={() => setMoreOpen(true)}
        onMouseLeave={() => setMoreOpen(false)}
      >
        <button
          className={`flex items-center gap-1 px-2.5 py-1.5 text-[13px] rounded transition-colors ${
            isMoreActive
              ? "text-white bg-white/10 font-medium"
              : "text-slate-300 hover:text-white hover:bg-white/5"
          }`}
          aria-expanded={moreOpen}
          aria-haspopup="true"
        >
          More
          <ChevronDown size={14} className={`transition-transform ${moreOpen ? "rotate-180" : ""}`} />
        </button>

        {moreOpen && (
          <div className="absolute right-0 top-full pt-1 z-50">
            <div className="bg-[#0F1923] border border-[#1A3656]/50 rounded-md shadow-xl py-1 min-w-[160px]">
              {MORE_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`block px-4 py-2 text-[13px] transition-colors ${
                    pathname === link.href
                      ? "text-white bg-white/10"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
