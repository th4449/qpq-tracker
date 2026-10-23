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
  TrendingUp,
  Building,
  GitCompare,
  Users,
  MapPin,
  FileSearch,
  Briefcase,
  DoorOpen,
  DollarSign,
  Heart,
  Scale,
  Newspaper,
  Server,
  ListChecks,
  FileText,
  ScrollText,
  LayoutGrid,
} from "lucide-react";

// Navigation links, grouped into sections. The data center study leads:
// it is the site's current investigation and the only one with its own
// hub, findings, report and case study. Pages that are kept but no longer
// earn a sidebar slot (the Israel Lobby tracker) are reached from All Pages
// and the footer.
const NAV_SECTIONS = [
  {
    title: "Data Centers",
    links: [
      { href: "/data-centers", label: "Follow the Money", icon: Server },
      { href: "/data-centers/findings", label: "Findings", icon: ListChecks },
      { href: "/data-centers/report", label: "The Report", icon: FileText },
      { href: "/newsroom/who-paid-for-the-data-centers", label: "Case Study", icon: ScrollText },
    ],
  },
  {
    title: "Explore",
    links: [
      { href: "/", label: "Influence Map", icon: Map },
      { href: "/explore", label: "Explore", icon: Search },
      { href: "/leaderboard", label: "Leaderboards", icon: Trophy },
      { href: "/sectors", label: "Industries", icon: Factory },
      { href: "/money-flow", label: "Money Flow", icon: ArrowRightLeft },
      { href: "/compare", label: "Compare", icon: GitCompare },
      { href: "/committees", label: "Committees", icon: Users },
      { href: "/geography", label: "Geography", icon: MapPin },
      { href: "/timeline", label: "Timeline", icon: Clock },
    ],
  },
  {
    title: "Investigations",
    links: [
      { href: "/investigations", label: "Guided Paths", icon: BookOpen },
      { href: "/investigations/build", label: "Build Investigation", icon: FileSearch },
      { href: "/newsroom", label: "Newsroom", icon: Newspaper },
      { href: "/elections", label: "Elections", icon: BarChart3 },
      { href: "/votes", label: "Votes", icon: Vote },
      { href: "/trump-inc", label: "Trump Inc", icon: Shield },
      { href: "/insider-trading", label: "Insider Trading", icon: TrendingUp },
      { href: "/think-tanks", label: "Think Tanks", icon: Building },
      { href: "/lobbying", label: "Lobbying", icon: Briefcase },
      { href: "/lobbying/revolving-door", label: "Revolving Door", icon: DoorOpen },
      { href: "/policy", label: "Policy Events", icon: Scale },
      { href: "/regulations", label: "Regulation Lobbying", icon: DollarSign },
      { href: "/regulatory", label: "Regulatory Capture", icon: Landmark },
      { href: "/fara", label: "Foreign Influence", icon: Globe },
    ],
  },
  {
    title: "Info",
    links: [
      { href: "/about", label: "About", icon: BookOpen },
      { href: "/api-docs", label: "API", icon: Code },
      { href: "/pages", label: "All Pages", icon: LayoutGrid },
    ],
  },
];


export function Sidebar() {
  const pathname = usePathname();

  return (
    // h-screen, not min-h-screen: a fixed aside that is allowed to grow past
    // the viewport never scrolls (the page scrolls underneath it), so with
    // 26 links the bottom of the menu, the donate button and the footer were
    // unreachable on a laptop screen. A bounded height lets the nav below
    // take the overflow and scroll while the brand, donate and footer stay put.
    <aside className="hidden lg:flex flex-col w-[220px] h-screen bg-[#0F1923] text-white border-r border-[#1A3656]/40 fixed top-0 left-0 z-40">
      {/* Logo / Brand */}
      <div className="px-4 py-4 border-b border-[#1A3656]/40">
        <Link href="/" className="flex items-center gap-2 hover:opacity-90 transition-opacity">
          <Image
            src="/purchasing_policy_logo_sidebar.svg"
            alt="PurchasingPolicy.org"
            width={36}
            height={36}
            className="flex-shrink-0"
          />
          <div className="flex flex-col">
            <span className="text-[12px] font-bold tracking-[-0.01em] leading-tight">
              <span className="text-white">PURCHASING</span><span className="text-[#2E8B57]">POLICY</span>
              <span className="text-[9px] font-medium text-amber-400 align-super ml-1">BETA</span>
            </span>
            <span className="text-[9px] tracking-[0.12em] uppercase text-slate-400 leading-tight">
              Tracking the Influence Network
            </span>
          </div>
        </Link>
      </div>

      {/* Navigation sections */}
      <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-5">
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
            <Image src="/purchasing_policy_logo_sidebar.svg" alt="PurchasingPolicy.org" width={28} height={28} />
            <span className="text-[13px] font-bold text-white">
              PURCHASING<span className="text-[#2E8B57]">POLICY</span>
              <span className="text-[9px] font-medium text-amber-400 align-super ml-1">BETA</span>
            </span>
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
                <Image src="/purchasing_policy_logo_sidebar.svg" alt="PurchasingPolicy.org" width={28} height={28} />
                <span className="text-[13px] font-bold text-white">
                  PURCHASING<span className="text-[#2E8B57]">POLICY</span>
                  <span className="text-[9px] font-medium text-amber-400 align-super ml-1">BETA</span>
                </span>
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

