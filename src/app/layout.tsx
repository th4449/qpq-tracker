// src/app/layout.tsx
// Root layout for the Quid Pro Quo (QPQ) Tracker.
// This wraps every page with the site header and a max-width content container.
// The header uses client components for navigation; everything else is server-rendered.

import type { Metadata } from "next";
import localFont from "next/font/local";
import { Inter, JetBrains_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Sidebar, MobileTopBar } from "@/components/layout/Sidebar";
import { Footer } from "@/components/layout/Footer";
import { Analytics } from "@vercel/analytics/next";
import { JsonLd } from "@/components/seo/JsonLd";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, graph, organizationNode, websiteNode } from "@/lib/seo";

// Inter for body text, JetBrains Mono for tabular data, Instrument Serif
// for editorial headings and large figures.
//
// The variables are not named --font-mono or --font-serif: Tailwind 4 reads
// those two names for its own font-mono and font-serif classes, which would
// then switch from the system fonts to these.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-instrument-serif",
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
  // Every relative URL in page metadata (canonical, Open Graph image) resolves
  // against the production origin.
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: {
    default: SITE_NAME,
    template: "%s | QPQ Tracker",
  },
  description: SITE_DESCRIPTION,
  // "./" is the current route, so every page gets a canonical for its own
  // path. The newsroom overrides this for republished pieces, whose canonical
  // is the original publisher.
  alternates: { canonical: "./" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    url: "./",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  icons: {
    icon: "/qpq_mark.svg",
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
        {/* OpenAI Pixel — one setup script per page, kept near the top of head */}
        <script
          dangerouslySetInnerHTML={{
            __html: `!function(w,d,s,u){if(w.oaiq)return;var q=function(){q.q.push(arguments)};q.q=[];w.oaiq=q;var j=d.createElement(s);j.async=1;j.src=u;var f=d.getElementsByTagName(s)[0];f.parentNode.insertBefore(j,f)}(window,document,"script","https://bzrcdn.openai.com/sdk/oaiq.min.js");oaiq("init",{pixelId:"HiCuBDpyhUnRZrmH9k3zdA",debug:true});`,
          }}
        />
        {/* Google tag (gtag.js) */}
        <script async src="https://www.googletagmanager.com/gtag/js?id=G-BSF89WF48X"></script>
        <script
          dangerouslySetInnerHTML={{
            __html: `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());

  gtag('config', 'G-BSF89WF48X');
  gtag('config', 'G-1L0Z5T7JJ1');
  gtag('config', 'AW-16833513442');
`,
          }}
        />
      </head>
      {/* The two colors are marked important. Tailwind 4 puts its classes in
          a cascade layer, and the page Next.js serves for a 404 carries its
          own body { color; background } outside any layer, which would
          otherwise win. */}
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} ${instrumentSerif.variable} ${geistSans.variable} ${geistMono.variable} antialiased bg-[#F7F8FA]! text-[#1a1a2e]!`}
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
        <JsonLd data={graph(organizationNode, websiteNode)} />
      </body>
    </html>
  );
}
