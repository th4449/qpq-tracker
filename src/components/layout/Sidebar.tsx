// src/components/layout/Sidebar.tsx
// Persistent sidebar navigation that replaces the header nav.
// Shows all page links without any "More" dropdown — everything is
// visible at all times. Collapses to a slide-out drawer on mobile.

"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  X,
  Map,
  Search,
  Trophy,
  Factory,
  ArrowRightLeft,
  Clock,
  Vote,
  Landmark,
  Globe,
  BookOpen,
  Code,
  BarChart3,
  Shield,
  Star,
  TrendingUp,
} from "lucide-react";

// All navigation links — no overflow, no "More" menu.
// Grouped into sections for clarity.
const NAV_SECTIONS = [
  {
    title: "Explore",
    links: [
      { href: "/", label: "Influence Map", icon: Map },
      { href: "/explore", label: "Explore", icon: Search },
      { href: "/leaderboard", label: "Leaderboards", icon: Trophy },
      { href: "/sectors", label: "Industries", icon: Factory },
      { href: "/money-flow", label: "Money Flow", icon: ArrowRightLeft },
      { href: "/timeline", label: "Timeline", icon: Clock },
    ],
  },
  {
    title: "Investigations",
    links: [
      { href: "/investigations", label: "Guided Paths", icon: BookOpen },
      { href: "/elections", label: "Elections", icon: BarChart3 },
      { href: "/votes", label: "Votes", icon: Vote },
      { href: "/israel-lobby", label: "Israel Lobby", icon: Star },
      { href: "/trump-inc", label: "Trump Inc", icon: Shield },
      { href: "/insider-trading", label: "Insider Trading", icon: TrendingUp },
      { href: "/regulatory", label: "Regulatory Capture", icon: Landmark },
      { href: "/fara", label: "Foreign Influence", icon: Globe },
    ],
  },
  {
    title: "Info",
    links: [
      { href: "/about", label: "About", icon: BookOpen },
      { href: "/api-docs", label: "API", icon: Code },
    ],
  },
];


export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden lg:flex flex-col w-[220px] min-h-screen bg-[#0F1923] text-white border-r border-[#1A3656]/40 fixed top-0 left-0 z-40">
      {/* Logo / Brand */}
      <div className="px-5 py-5 border-b border-[#1A3656]/40">
        <Link href="/" className="flex items-center gap-2.5 hover:opacity-90 transition-opacity">
          <SidebarLogo className="w-7 h-7 text-[#D93025]" />
          <div className="flex flex-col">
            <span className="text-[14px] font-semibold tracking-[-0.01em] text-white leading-tight">
              QPQ Tracker <span className="text-[9px] font-medium text-amber-400 align-super">BETA</span>
            </span>
            <span className="text-[9px] tracking-[0.15em] uppercase text-slate-400 leading-tight">
              Follow the Money
            </span>
          </div>
        </Link>
      </div>

      {/* Navigation sections */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            <div className="px-2 mb-1.5 text-[10px] tracking-[0.15em] uppercase text-slate-500 font-medium">
              {section.title}
            </div>
            <div className="space-y-0.5">
              {section.links.map((link) => {
                const Icon = link.icon;
                const isActive = pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`flex items-center gap-2.5 px-2.5 py-2 text-[13px] rounded-md transition-colors ${
                      isActive
                        ? "text-white bg-white/10 font-medium"
                        : "text-slate-300 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Icon size={15} className={isActive ? "text-[#D93025]" : "text-slate-500"} />
                    {link.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer in sidebar */}
      <div className="px-5 py-4 border-t border-[#1A3656]/40">
        <a
          href="https://anticorruptionaction.org"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors leading-relaxed"
        >
          A project of Anti-Corruption Action, a 501(c)(3) nonprofit
        </a>
      </div>
    </aside>
  );
}

// Mobile top bar — shows hamburger that opens slide-out nav
export function MobileTopBar() {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();

  return (
    <>
      {/* Compact mobile header */}
      <header className="lg:hidden bg-[#0F1923] text-white sticky top-0 z-50 border-b border-[#1A3656]/40">
        <div className="flex items-center justify-between px-4 h-12">
          <Link href="/" className="flex items-center gap-2 hover:opacity-90 transition-opacity">
            <SidebarLogo className="w-6 h-6 text-[#D93025]" />
            <span className="text-[14px] font-semibold text-white">QPQ Tracker <span className="text-[9px] font-medium text-amber-400 align-super">BETA</span></span>
          </Link>
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="p-2 text-slate-300 hover:text-white transition-colors"
            aria-label={isOpen ? "Close menu" : "Open menu"}
            aria-expanded={isOpen}
          >
            {isOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      {/* Slide-out overlay */}
      {isOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-50 lg:hidden"
            onClick={() => setIsOpen(false)}
          />
          <div className="fixed top-0 left-0 w-[260px] h-full bg-[#0F1923] z-50 lg:hidden overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-4 h-12 border-b border-[#1A3656]/40">
              <Link href="/" onClick={() => setIsOpen(false)} className="flex items-center gap-2">
                <SidebarLogo className="w-6 h-6 text-[#D93025]" />
                <span className="text-[14px] font-semibold text-white">QPQ Tracker <span className="text-[9px] font-medium text-amber-400 align-super">BETA</span></span>
              </Link>
              <button
                onClick={() => setIsOpen(false)}
                className="p-2 text-slate-300 hover:text-white"
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            </div>
            <nav className="px-3 py-4 space-y-5">
              {NAV_SECTIONS.map((section) => (
                <div key={section.title}>
                  <div className="px-2 mb-1.5 text-[10px] tracking-[0.15em] uppercase text-slate-500 font-medium">
                    {section.title}
                  </div>
                  <div className="space-y-0.5">
                    {section.links.map((link) => {
                      const Icon = link.icon;
                      const isActive = pathname === link.href;
                      return (
                        <Link
                          key={link.href}
                          href={link.href}
                          onClick={() => setIsOpen(false)}
                          className={`flex items-center gap-2.5 px-2.5 py-2.5 text-[13px] rounded-md transition-colors ${
                            isActive
                              ? "text-white bg-white/10 font-medium"
                              : "text-slate-300 hover:text-white hover:bg-white/5"
                          }`}
                        >
                          <Icon size={15} className={isActive ? "text-[#D93025]" : "text-slate-500"} />
                          {link.label}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </>
      )}
    </>
  );
}

// The same logo used in the old Header — shield with network nodes
function SidebarLogo({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M20 2L4 10v12c0 10.5 6.8 20.4 16 22.8 9.2-2.4 16-12.3 16-22.8V10L20 2z"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        opacity="0.3"
      />
      <circle cx="20" cy="14" r="2.5" fill="currentColor" />
      <circle cx="12" cy="22" r="2" fill="currentColor" />
      <circle cx="28" cy="22" r="2" fill="currentColor" />
      <circle cx="14" cy="31" r="2" fill="currentColor" />
      <circle cx="26" cy="31" r="2" fill="currentColor" />
      <circle cx="20" cy="37" r="1.5" fill="currentColor" opacity="0.7" />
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
