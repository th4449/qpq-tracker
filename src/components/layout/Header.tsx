// src/components/layout/Header.tsx
// Site header with responsive navigation.
// Uses client components (MobileNav, DesktopNav) for interactive elements
// while keeping the header structure as a server-rendered shell.

import Link from "next/link";
import { MobileNav, DesktopNav } from "./MobileNav";

export function Header() {
  return (
    <header className="bg-slate-900 text-white sticky top-0 z-50">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative flex items-center justify-between h-16">
          {/* Site title — links back to the graph (home page) */}
          <Link href="/" className="text-lg font-semibold tracking-tight hover:text-slate-200 transition-colors">
            Quid Pro Quo Tracker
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
