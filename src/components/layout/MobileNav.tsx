// src/components/layout/MobileNav.tsx
// Client component that handles the mobile hamburger menu toggle.
// This is separated from the main layout because it uses useState,
// which requires "use client" — the rest of the layout stays as a
// server component for better performance.

"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

// Navigation links shared between desktop and mobile
const NAV_LINKS = [
  { href: "/", label: "Influence Map" },
  { href: "/votes", label: "Votes" },
  { href: "/money-flow", label: "Money Flow" },
  { href: "/regulatory", label: "Regulatory Capture" },
  { href: "/fara", label: "Foreign Influence" },
  { href: "/timeline", label: "Timeline" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/search", label: "Search" },
  { href: "/about", label: "About" },
  { href: "/api-docs", label: "API Docs" },
];

export function MobileNav() {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();

  return (
    <>
      {/* Hamburger button — visible only on mobile (md:hidden) */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="md:hidden p-2 text-white hover:text-slate-300"
        aria-label={isOpen ? "Close menu" : "Open menu"}
        aria-expanded={isOpen}
      >
        {isOpen ? <X size={24} /> : <Menu size={24} />}
      </button>

      {/* Mobile dropdown menu */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 bg-slate-900 border-t border-slate-700 md:hidden z-50">
          <nav className="flex flex-col px-4 py-2">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setIsOpen(false)}
                className={`py-3 text-sm border-b border-slate-800 last:border-b-0 ${
                  pathname === link.href
                    ? "text-white font-medium"
                    : "text-slate-300 hover:text-white"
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

// Desktop navigation — rendered inline in the header, hidden on mobile
export function DesktopNav() {
  const pathname = usePathname();

  return (
    <nav className="hidden md:flex items-center gap-6">
      {NAV_LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={`text-sm transition-colors ${
            pathname === link.href
              ? "text-white font-medium"
              : "text-slate-300 hover:text-white"
          }`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
