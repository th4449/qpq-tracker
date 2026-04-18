// src/app/votes/page.tsx
// Bill-centric voting view. Shows yea/nay dot grid for each tracked bill,
// color-coded by party.

import { BillVoteView } from "@/components/graph/BillVoteView";

export default function VotesPage() {
  return (
    <div>
      <h1 className="text-2xl font-semibold mb-2">Vote Breakdown</h1>
      <p className="text-slate-600 mb-6">
        See how every member of Congress voted on each tracked bill.
        Each dot represents one legislator, colored by party. Yea voters
        appear on the left, nay voters on the right.
      </p>
      <BillVoteView />
    </div>
  );
}
