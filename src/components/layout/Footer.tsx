// src/components/layout/Footer.tsx
// Site footer with Anti-Corruption Action branding, quick links,
// data source credits, and 501(c)(3) disclaimer.
// Server component — no client-side interactivity needed.

import Link from "next/link";

const QUICK_LINKS = [
  { href: "/data-centers", label: "Data Centers" },
  { href: "/search", label: "Search" },
  { href: "/leaderboard", label: "Leaderboards" },
  { href: "/sectors", label: "Industries" },
  { href: "/money-flow", label: "Money Flow" },
  { href: "/elections", label: "Elections" },
  { href: "/timeline", label: "Timeline" },
  { href: "/policy", label: "Policy Events" },
  { href: "/regulations", label: "Regulation Lobbying" },
  { href: "/regulatory", label: "Regulatory Capture" },
  { href: "/fara", label: "Foreign Influence" },
  { href: "/votes", label: "Votes" },
  { href: "/israel-lobby", label: "Israel Lobby" },
  { href: "/pages", label: "All Pages" },
];

const DATA_SOURCES = [
  { name: "FEC", url: "https://www.fec.gov/" },
  { name: "OpenSecrets", url: "https://www.opensecrets.org/" },
  { name: "ProPublica", url: "https://projects.propublica.org/nonprofits/" },
  { name: "FARA.gov", url: "https://efile.fara.gov/" },
  { name: "Congress.gov", url: "https://www.congress.gov/" },
  { name: "Regulations.gov", url: "https://www.regulations.gov/" },
  { name: "LobbyView", url: "https://www.lobbyview.org/" },
];

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-[#0F1923] text-slate-400 mt-12">
      {/* Top rule — thin red accent line */}
      <div className="h-[2px] bg-[#D93025]" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">

          {/* Column 1 — Organization */}
          <div>
            <div className="text-[11px] tracking-[0.15em] uppercase text-slate-500 font-medium mb-3">
              Anti-Corruption Action
            </div>
            <p className="text-[12px] leading-relaxed text-slate-500 mb-3">
              An open-source investigative database that tracks political
              influence. A project of Anti-Corruption Action, a 501(c)(3)
              nonprofit.
            </p>
            <address className="not-italic text-[12px] leading-relaxed text-slate-500 mb-3">
              2611 S Clark St
              <br />
              Suite 600
              <br />
              Arlington, VA 22202
            </address>
            <a
              href="https://anticorruptionaction.org"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[12px] text-[#2563EB] hover:text-white transition-colors"
            >
              anticorruptionaction.org
            </a>
          </div>

          {/* Column 2 — Quick Links */}
          <div>
            <div className="text-[11px] tracking-[0.15em] uppercase text-slate-500 font-medium mb-3">
              Explore
            </div>
            <ul className="space-y-1.5">
              {QUICK_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[12px] text-slate-400 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 — Data Sources */}
          <div>
            <div className="text-[11px] tracking-[0.15em] uppercase text-slate-500 font-medium mb-3">
              Data Sources
            </div>
            <ul className="space-y-1.5">
              {DATA_SOURCES.map((source) => (
                <li key={source.name}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[12px] text-slate-400 hover:text-white transition-colors"
                  >
                    {source.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4 — About and API */}
          <div>
            <div className="text-[11px] tracking-[0.15em] uppercase text-slate-500 font-medium mb-3">
              Resources
            </div>
            <ul className="space-y-1.5">
              <li>
                <Link href="/about" className="text-[12px] text-slate-400 hover:text-white transition-colors">
                  About This Project
                </Link>
              </li>
              <li>
                <Link href="/api-docs" className="text-[12px] text-slate-400 hover:text-white transition-colors">
                  API
                </Link>
              </li>
              <li>
                <Link href="/methodology" className="text-[12px] text-slate-400 hover:text-white transition-colors">
                  Methodology
                </Link>
              </li>
              <li>
                <Link
                  href="/donate"
                  className="text-[12px] text-[#D93025] hover:text-white transition-colors"
                >
                  Support This Project
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar — copyright and disclaimer */}
        <div className="mt-10 pt-6 border-t border-[#1A3656]/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-slate-500">
              &copy; {year} Anti-Corruption Action. All data sourced from public records.
            </p>
            <p className="text-[10px] text-slate-600 mt-1">
              Anti-Corruption Action (formerly The Dekleptocracy Project), a 501(c)(3) nonprofit, EIN 85-3315551.
            </p>
          </div>
          <p className="text-[10px] text-slate-600">
            This database is for informational purposes only and does not constitute legal or financial advice.
          </p>
        </div>
      </div>
    </footer>
  );
}
