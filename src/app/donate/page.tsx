// src/app/donate/page.tsx
// Donation page with embedded Donorbox form.
// Uses Next.js Script component for the Donorbox widget loader
// and the <dbox-widget> custom element for the inline form.

import type { Metadata } from "next";
import Script from "next/script";

export const metadata: Metadata = {
  title: "Support This Project",
  description:
    "The Quid Pro Quo (QPQ) Tracker is funded by reader donations. Your tax-deductible donation keeps this open-source accountability database free for everyone.",
};

export default function DonatePage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      {/* Page heading */}
      <h1 className="text-2xl font-semibold text-[hsl(var(--aca-text))] mb-2">
        Support the QPQ Tracker
      </h1>
      <p className="text-sm text-[hsl(var(--aca-muted))] mb-8">
        Independent, open-source accountability data, funded by reader
        donations.
      </p>

      {/* Context section */}
      <div className="bg-[hsl(var(--aca-light))] rounded-lg p-6 mb-8 border border-[hsl(var(--aca-rule))]">
        <p className="text-sm text-[hsl(var(--aca-text))] leading-relaxed mb-4">
          The Quid Pro Quo (QPQ) Tracker is an independent, open-source
          investigative database. It tracks the connections between political
          donations, lobbying expenditures, dark money flows, federal
          contracts, and policy outcomes. It exists so citizens can examine
          the lawful corruption of American politics for themselves.
        </p>
        <p className="text-sm text-[hsl(var(--aca-text))] leading-relaxed mb-4">
          Your contribution pays directly for server hosting, database
          infrastructure, and the API access fees needed to pull real-time
          data from the FEC, ProPublica, OpenSecrets, and other primary
          sources. The site has no paywall, no advertising and no corporate
          sponsors.
        </p>
        <p className="text-sm text-[hsl(var(--aca-text))] leading-relaxed">
          The QPQ Tracker is a project of{" "}
          <a
            href="https://anticorruptionaction.org"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[hsl(var(--aca-blue))] hover:underline"
          >
            Anti-Corruption Action
          </a>
          , a 501(c)(3) nonprofit. Your donation is tax-deductible to the extent
          allowed by law.
        </p>
      </div>

      {/* Donorbox embedded form */}
      <div className="mb-10">
        <Script
          src="https://donorbox.org/widgets.js"
          strategy="lazyOnload"
          type="module"
        />
        {/* @ts-expect-error — dbox-widget is a Donorbox custom element, not in React's type system */}
        <dbox-widget
          campaign="help-purchasingpolicy-org-expand"
          type="donation_form"
          enable-auto-scroll="true"
        />
        {/* Always visible, so a blocked or failed widget still leaves a way to give. */}
        <p className="text-sm text-[hsl(var(--aca-muted))] mt-4">
          Form not loading?{" "}
          <a
            href="https://donorbox.org/help-purchasingpolicy-org-expand"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[hsl(var(--aca-blue))] hover:underline"
          >
            Donate on Donorbox
          </a>
          .
        </p>
      </div>

      {/* Footer note */}
      <div className="border-t border-[hsl(var(--aca-rule))] pt-6">
        <p className="text-xs text-[hsl(var(--aca-muted))] leading-relaxed">
          Anti-Corruption Action is a 501(c)(3) tax-exempt organization. Your
          donation is tax-deductible to the extent allowed by law. You will
          receive a receipt at the email address you provide. Questions?{" "}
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
