import Link from "next/link";
import { PathAlertsInbox } from "@/components/graph/PathAlerts";

export const metadata = { title: "Path alerts", robots: { index: false } };

export default function PathAlertsPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-5">
      <Link className="text-sm text-blue-800 underline" href="/explore">
        Back to Explore
      </Link>
      <header className="space-y-2">
        <h1 className="font-display text-3xl">Path alerts</h1>
        <p className="text-sm text-slate-700">
          The tracker checks watched paths about once an hour. This browser remembers which paths you watch
          and which alerts you have read.
        </p>
      </header>
      <PathAlertsInbox />
    </main>
  );
}
