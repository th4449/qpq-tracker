// src/app/explore/page.tsx
// "Explore the Data" page — a graph traversal interface that lets users
// search for any entity and then visually explore its connections.
// Combines a search bar, ego-graph canvas, and connection list.

import { Suspense } from "react";
import { ExploreClient } from "./ExploreClient";

export const metadata = {
  title: "Explore the Data",
};

export default function ExplorePage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><p className="text-gray-500">Loading explorer...</p></div>}>
      <ExploreClient />
    </Suspense>
  );
}
