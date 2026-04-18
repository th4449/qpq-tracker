// src/app/layout.tsx
// Root layout for the Quid Pro Quo Tracker.
// This wraps every page with the site header and a max-width content container.
// The header uses client components for navigation; everything else is server-rendered.

import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Header } from "@/components/layout/Header";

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
    default: "Quid Pro Quo Tracker",
    template: "%s | Quid Pro Quo Tracker",
  },
  description:
    "An open-source investigative database connecting political donors, recipients, donations, policy outcomes, and enablers into a searchable visual interface.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-white text-slate-900`}
      >
        <Header />
        <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
