// src/components/layout/Header.tsx
// Site header with responsive navigation.
// Anti-Corruption Action branding with network/shield logo.
// Uses client components (MobileNav, DesktopNav) for interactive elements
// while keeping the header structure as a server-rendered shell.

import Link from "next/link";
import { MobileNav, DesktopNav } from "./MobileNav";

// Anti-Corruption Action network/shield logo — SVG recreation of the
// interconnected-nodes-inside-a-shield motif from anticorruptionaction.org.
// The shield represents protection of democratic institutions; the nodes
// and connecting lines represent the hidden networks this tool exposes.
function ACALogo({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Shield outline */}
      <path
        d="M20 2L4 10v12c0 10.5 6.8 20.4 16 22.8 9.2-2.4 16-12.3 16-22.8V10L20 2z"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        opacity="0.3"
      />
      {/* Network nodes — circles at key positions */}
      <circle cx="20" cy="14" r="2.5" fill="currentColor" />
      <circle cx="12" cy="22" r="2" fill="currentColor" />
      <circle cx="28" cy="22" r="2" fill="currentColor" />
      <circle cx="14" cy="31" r="2" fill="currentColor" />
      <circle cx="26" cy="31" r="2" fill="currentColor" />
      <circle cx="20" cy="37" r="1.5" fill="currentColor" opacity="0.7" />
      {/* Connecting lines between nodes */}
      <line x1="20" y1="14" x2="12" y2="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      <line x1="20" y1="14" x2="28" y2="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      <line x1="12" y1="22" x2="14" y2="31" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      <line x1="28" y1="22" x2="26" y2="31" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      <line x1="12" y1="22" x2="28" y2="22" stroke="currentColor" strokeWidth="1" opacity="0.4" />
      <line x1="14" y1="31" x2="26" y2="31" stroke="currentColor" strokeWidth="1" opacity="0.4" />
      <line x1="14" y1="31" x2="20" y2="37" stroke="currentColor" strokeWidth="1" opacity="0.3" />
      <line x1="26" y1="31" x2="20" y2="37" stroke="currentColor" strokeWidth="1" opacity="0.3" />
    </svg>
  );
}

export function Header() {
  return (
    <header className="bg-[#0F1923] text-white sticky top-0 z-50 border-b border-[#1A3656]/40">
      {/* Top bar — organization identity */}
      <div className="bg-[#1A3656]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between h-8">
          <span className="text-[10px] tracking-[0.2em] uppercase text-slate-300 font-medium">
            Anti-Corruption Action
          </span>
          <a href="https://anticorruptionaction.org" target="_blank" rel="noopener noreferrer" className="text-[10px] text-slate-400 hidden sm:inline hover:text-white transition-colors">
            A project of Anti-Corruption Action, a 501(c)(3) nonprofit
          </a>
        </div>
      </div>

      {/* Main navigation bar */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative flex items-center justify-between h-12">
          {/* Site title — links back to the home page */}
          <Link href="/" className="flex items-center gap-2.5 hover:opacity-90 transition-opacity">
            <ACALogo className="w-7 h-7 text-[#D93025]" />
            <div className="flex flex-col">
              <span className="text-[14px] font-semibold tracking-[-0.01em] text-white leading-tight">
                PurchasingPolicy.org
              </span>
              <span className="text-[9px] tracking-[0.15em] uppercase text-slate-400 leading-tight hidden sm:block">
                Trace every connection
              </span>
            </div>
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
