// src/app/layout.tsx
// Root layout for the Quid Pro Quo Tracker.
// This wraps every page with the site header and a max-width content container.
// The header uses client components for navigation; everything else is server-rendered.

import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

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
    default: "QPQ Tracker — Anti-Corruption Action",
    template: "%s | QPQ Tracker",
  },
  description:
    "Follow the money. An open-source investigative database connecting political donors, lobbyists, dark money, federal contracts, appointments, and policy outcomes into a searchable visual interface. A project of Anti-Corruption Action.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-[#F5F7FA] text-[#10132A]`}
      >
        <Header />
        <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
