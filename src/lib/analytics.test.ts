import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTrackedEvents, trackEvent, trackEventOnce } from "./analytics";

describe("analytics helper", () => {
  beforeEach(() => {
    resetTrackedEvents();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does nothing when there is no window", () => {
    expect(() => trackEvent("pp_search")).not.toThrow();
  });

  it("does nothing when gtag is missing", () => {
    vi.stubGlobal("window", {});
    expect(() => trackEvent("pp_search")).not.toThrow();
  });

  it("sends the event and its label through gtag", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { gtag });
    trackEvent("pp_search", { search_source: "home_enter" });
    expect(gtag).toHaveBeenCalledWith("event", "pp_search", { search_source: "home_enter" });
  });

  it("sends a once-only event a single time per page load", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { gtag });
    trackEventOnce("pp_graph_interact", { graph: "network" });
    trackEventOnce("pp_graph_interact", { graph: "entity" });
    trackEventOnce("pp_search", { search_source: "search_page" });
    expect(gtag).toHaveBeenCalledTimes(2);
  });

  it("never lets a gtag error reach the page", () => {
    vi.stubGlobal("window", {
      gtag: () => {
        throw new Error("blocked");
      },
    });
    expect(() => trackEvent("pp_search")).not.toThrow();
  });
});
