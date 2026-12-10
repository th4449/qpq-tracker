// src/app/thanks-donation/page.tsx
// Thank-you page Donorbox redirects to after a completed gift on the
// "help-purchasingpolicy-org-expand" form. A page view here is what the
// donation_complete conversion counts, so the page is kept out of search
// results; a visitor arriving from a search engine would count as a gift.

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Thank You for Your Donation",
  description: "Thank you for supporting the QPQ Tracker.",
  robots: { index: false, follow: false },
};

export default function ThanksDonationPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      {/* OpenAI pixel conversion: one "donation" event per landing here. The
          oaiq queue is set up in the root layout's head, so this runs after it. */}
      <script
        dangerouslySetInnerHTML={{
          __html: `window.oaiq&&oaiq("measure","custom",{type:"custom"},{custom_event_name:"donation"});`,
        }}
      />

      {/* Page heading */}
      <h1 className="text-2xl font-semibold text-[hsl(var(--aca-text))] mb-2">
        Thank you for your donation
      </h1>
      <p className="text-sm text-[hsl(var(--aca-muted))] mb-8">
        Your gift keeps the QPQ Tracker independent, open-source and free
        for everyone.
      </p>

      {/* What happens next */}
      <div className="bg-[hsl(var(--aca-light))] rounded-lg p-6 mb-8 border border-[hsl(var(--aca-rule))]">
        <p className="text-sm text-[hsl(var(--aca-text))] leading-relaxed mb-4">
          A receipt is on its way to the email address you provided. Keep it for
          your records. Anti-Corruption Action is a 501(c)(3) nonprofit. Your
          donation is tax-deductible to the extent allowed by law.
        </p>
        <p className="text-sm text-[hsl(var(--aca-text))] leading-relaxed">
          Your contribution pays directly for server hosting, database
          infrastructure, and the API access fees needed to pull data from the
          FEC, ProPublica, OpenSecrets, and other primary sources.
        </p>
      </div>

      {/* Where to go next */}
      <div className="flex flex-wrap gap-3 mb-10">
        <Link
          href="/newsroom"
          className="inline-flex items-center rounded-md bg-[hsl(var(--aca-blue))] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          Read the newsroom
        </Link>
        <Link
          href="/explore"
          className="inline-flex items-center rounded-md border border-[hsl(var(--aca-rule))] px-4 py-2 text-sm font-medium text-[hsl(var(--aca-text))] hover:bg-[hsl(var(--aca-light))]"
        >
          Explore the data
        </Link>
      </div>

      {/* Footer note */}
      <div className="border-t border-[hsl(var(--aca-rule))] pt-6">
        <p className="text-xs text-[hsl(var(--aca-muted))] leading-relaxed">
          Didn&apos;t get a receipt, or have a question about your gift?{" "}
          <a
            href="mailto:donate@purchasingpolicy.org"
            className="text-[hsl(var(--aca-blue))] hover:underline"
          >
            donate@purchasingpolicy.org
          </a>
        </p>
      </div>
    </div>
  );
}
