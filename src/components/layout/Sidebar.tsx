// src/components/layout/Sidebar.tsx
// Persistent sidebar navigation that replaces the header nav. Collapses
// to a slide-out drawer on mobile. Every page is listed on /pages; the
// sidebar carries the ones that earn the space.

"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import {
  Menu,
  X,
  Map,
  Search,
  Trophy,
  BookOpen,
  Briefcase,
  Heart,
  Newspaper,
  Server,
  LayoutGrid,
} from "lucide-react";

// Eight links. Google Ad Grants reviewers flagged the earlier 29-link
// sidebar as hard to navigate, so everything else (votes, elections,
// FARA, think tanks, the trackers and tools) is reached from All Pages.
const NAV_LINKS = [
  { href: "/", label: "Home", icon: Map },
  { href: "/data-centers", label: "Data Center Study", icon: Server },
  { href: "/newsroom", label: "Investigations", icon: Newspaper },
  { href: "/explore", label: "Explore the Data", icon: Search },
  { href: "/leaderboard", label: "Top Donors", icon: Trophy },
  { href: "/lobbying", label: "Lobbying", icon: Briefcase },
  { href: "/about", label: "About", icon: BookOpen },
  { href: "/pages", label: "All Pages", icon: LayoutGrid },
];


export function Sidebar() {
  const pathname = usePathname();

  return (
    // h-screen, not min-h-screen: a fixed aside that is allowed to grow past
    // the viewport never scrolls (the page scrolls underneath it). A bounded
    // height lets the nav take any overflow on short screens while the
    // brand, donate and footer stay put.
    <aside className="hidden lg:flex flex-col w-[220px] h-screen bg-[#0F1923] text-white border-r border-[#1A3656]/40 fixed top-0 left-0 z-40">
      {/* Logo / Brand */}
      <div className="px-4 py-4 border-b border-[#1A3656]/40">
        <Link href="/" className="flex items-center gap-2 hover:opacity-90 transition-opacity">
          <Image src="/qpq_mark.svg" alt="" width={32} height={32} className="flex-shrink-0" />
          <span className="text-[13px] font-semibold leading-tight text-white">
            Quid Pro Quo (QPQ) Tracker
          </span>
        </Link>
      </div>

      {/* Navigation sections */}
      <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-4">
        <div className="space-y-0.5">
          {NAV_LINKS.map((link) => {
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
      </nav>

      {/* Donate CTA */}
      <div className="px-3 pt-2 pb-2 flex-shrink-0 border-t border-[#1A3656]/40">
        <Link
          href="/donate"
          className="flex items-center justify-center gap-2 w-full px-3 py-2.5 text-[12px] font-medium rounded-md bg-[#D93025]/90 text-white hover:bg-[#D93025] transition-colors"
        >
          <Heart size={14} />
          Support This Project
        </Link>
      </div>

      {/* Footer in sidebar */}
      <div className="px-5 py-3 flex-shrink-0">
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
            <Image src="/qpq_mark.svg" alt="" width={28} height={28} />
            <span className="text-[13px] font-semibold text-white">Quid Pro Quo (QPQ) Tracker</span>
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
                <Image src="/qpq_mark.svg" alt="" width={28} height={28} />
                <span className="text-[13px] font-semibold text-white">Quid Pro Quo (QPQ) Tracker</span>
              </Link>
              <button
                onClick={() => setIsOpen(false)}
                className="p-2 text-slate-300 hover:text-white"
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            </div>
            <nav className="px-3 py-4">
              <div className="space-y-0.5">
                {NAV_LINKS.map((link) => {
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
              {/* Donate CTA — mobile */}
              <div className="pt-3 px-2">
                <Link
                  href="/donate"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center justify-center gap-2 w-full px-3 py-2.5 text-[13px] font-medium rounded-md bg-[#D93025]/90 text-white hover:bg-[#D93025] transition-colors"
                >
                  <Heart size={14} />
                  Support This Project
                </Link>
              </div>
            </nav>
          </div>
        </>
      )}
    </>
  );
}

