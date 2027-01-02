// src/lib/analytics.ts
// Small client-side helper for Google Analytics events.
//
// The Google tag is loaded once in src/app/layout.tsx, which defines a global
// gtag function. These helpers call it when it is present and do nothing when
// it is not (server render, ad blockers, tests).
//
// Two events are sent from here and are meant to be marked as key events in
// GA4 and imported into Google Ads as conversions:
//   pp_search          a visitor ran a search
//   pp_graph_interact  a visitor clicked into a connection graph
//
// Neither event carries the search text or an entity name. Only a short
// label saying where on the site it happened.

type EventParams = Record<string, string | number | boolean>;

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void };

const sentThisLoad = new Set<string>();

/** Send one Google Analytics event. Safe to call anywhere on the client. */
export function trackEvent(name: string, params: EventParams = {}): void {
  if (typeof window === "undefined") return;
  const gtag = (window as GtagWindow).gtag;
  if (typeof gtag !== "function") return;
  try {
    gtag("event", name, params);
  } catch {
    // Analytics must never break the page.
  }
}

/**
 * Send an event at most once per page load. Used for the conversion events,
 * so that typing a longer query or clicking ten nodes counts as one action.
 */
export function trackEventOnce(name: string, params: EventParams = {}): void {
  if (sentThisLoad.has(name)) return;
  sentThisLoad.add(name);
  trackEvent(name, params);
}

/** For tests. */
export function resetTrackedEvents(): void {
  sentThisLoad.clear();
}
