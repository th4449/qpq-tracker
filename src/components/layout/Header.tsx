// src/components/layout/Header.tsx
// Site header with responsive navigation.
// Uses client components (MobileNav, DesktopNav) for interactive elements
// while keeping the header structure as a server-rendered shell.

import Link from "next/link";
import { MobileNav, DesktopNav } from "./MobileNav";

export function Header() {
  return (
    <header className="bg-[#1a1f2e] text-white sticky top-0 z-50 border-b border-[#2a3040]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative flex items-center justify-between h-14">
          {/* Site title — links back to the graph (home page) */}
          <Link href="/" className="flex items-center gap-2 hover:opacity-90 transition-opacity">
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
              QPQ Tracker
            </span>
            <span className="text-[10px] font-medium tracking-wider uppercase text-slate-400 hidden sm:inline">
              Dekleptocracy Alliance
            </span>
          </Link>

          {/* Desktop nav — hidden on mobile */}
          <DesktopNav />

          {/* Mobile hamburger — hidden on desktop */}
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
