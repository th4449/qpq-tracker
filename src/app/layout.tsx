// src/app/layout.tsx
// Root layout for PurchasingPolicy.org.
// This wraps every page with the site header and a max-width content container.
// The header uses client components for navigation; everything else is server-rendered.

import type { Metadata } from "next";
import localFont from "next/font/local";
import { Inter, JetBrains_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Sidebar, MobileTopBar } from "@/components/layout/Sidebar";
import { Footer } from "@/components/layout/Footer";
import { Analytics } from "@vercel/analytics/next";

// Inter for body text, JetBrains Mono for tabular data, Instrument Serif
// for editorial headings and large figures.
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

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-serif",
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

export const metadata: Metadata = {
  title: {
    default: "PurchasingPolicy.org — Tracking the Influence Network",
    template: "%s | PurchasingPolicy.org",
  },
  description:
    "Follow the money. An open-source investigative database connecting political donors, lobbyists, dark money, federal contracts, appointments, and policy outcomes into a searchable visual interface. A project of Anti-Corruption Action.",
  icons: {
    icon: "/purchasing_policy_logo_web.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        {/* Google tag (gtag.js) */}
        <script async src="https://www.googletagmanager.com/gtag/js?id=G-BSF89WF48X"></script>
        <script
          dangerouslySetInnerHTML={{
            __html: `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());

  gtag('config', 'G-BSF89WF48X');
`,
          }}
        />
      </head>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} ${instrumentSerif.variable} ${geistSans.variable} ${geistMono.variable} antialiased bg-[#F7F8FA] text-[#1a1a2e]`}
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
        <Analytics />
      </body>
    </html>
  );
}
