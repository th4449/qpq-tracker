// src/app/layout.tsx
// Root layout for the PurchasingPolicy.org.
// This wraps every page with the site header and a max-width content container.
// The header uses client components for navigation; everything else is server-rendered.

import type { Metadata } from "next";
import localFont from "next/font/local";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Sidebar, MobileTopBar } from "@/components/layout/Sidebar";
import { Footer } from "@/components/layout/Footer";
import { SITE_URL, SITE_NAME } from "@/lib/site";

// Premium typography: Inter for body, JetBrains Mono for data
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

// Keep Geist as fallback
const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const SITE_DESCRIPTION =
  "Follow the money. An open-source investigative database connecting political donors, lobbyists, dark money, federal contracts, appointments, and policy outcomes into a searchable visual interface. A project of Anti-Corruption Action.";

export const metadata: Metadata = {
  // metadataBase makes every relative canonical/OG URL resolve to the
  // production origin instead of localhost.
  metadataBase: new URL(SITE_URL),
  title: {
    default: "PurchasingPolicy.org — Tracking the Influence Network",
    template: "%s | PurchasingPolicy.org",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  icons: {
    icon: "/purchasing_policy_logo_web.svg",
  },
  // Explicitly allow indexing (belt-and-suspenders; the default is index).
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: SITE_URL,
    title: "PurchasingPolicy.org — Tracking the Influence Network",
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "PurchasingPolicy.org — Tracking the Influence Network",
    description: SITE_DESCRIPTION,
  },
};

// Site-wide structured data. Organization identifies the publisher; WebSite
// declares the site and its search action so engines can surface a sitelinks
// search box. Rendered once in <head> via a script tag below.
const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "Anti-Corruption Action",
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      sameAs: ["https://anticorruptionaction.org"],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      publisher: { "@id": `${SITE_URL}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        {/* Organization + WebSite structured data for rich results. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </head>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} ${geistSans.variable} ${geistMono.variable} antialiased bg-[#F7F8FA] text-[#1a1a2e]`}
      >
        {/* Sidebar — fixed on desktop, hidden on mobile */}
        <Sidebar />

        {/* Mobile top bar — hidden on desktop */}
        <MobileTopBar />

        {/* Main content area — offset by sidebar width on desktop */}
        <div className="lg:ml-[220px]">
          <main className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {children}
          </main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
