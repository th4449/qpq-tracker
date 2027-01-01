// Every state with a page in the data center study has a redirect from its
// two-letter code (/data-centers/wv) to the page (/data-centers/west-virginia).
// The list in next.config.mjs is a copy of STATE_SLUGS, because the config
// cannot import TypeScript; this test fails when the two differ.

import { describe, expect, it } from "vitest";
import nextConfig, { DATA_CENTER_STATE_CODES } from "../../next.config.mjs";
import { STATE_SLUGS } from "./data-centers";

describe("data center state code redirects", () => {
  it("lists the same states and slugs as STATE_SLUGS", () => {
    const fromSlugs = Object.fromEntries(Object.entries(STATE_SLUGS).map(([code, slug]) => [code.toLowerCase(), slug]));
    expect(DATA_CENTER_STATE_CODES).toEqual(fromSlugs);
  });

  it("redirects each code to its state page", async () => {
    const redirects = await nextConfig.redirects();
    for (const [code, slug] of Object.entries(STATE_SLUGS)) {
      expect(redirects).toContainEqual({
        source: `/data-centers/${code.toLowerCase()}`,
        destination: `/data-centers/${slug}`,
        permanent: true,
      });
    }
  });

  it("uses no code that is also a page under /data-centers", () => {
    const pages = ["findings", "report", ...Object.values(STATE_SLUGS)];
    for (const code of Object.keys(DATA_CENTER_STATE_CODES)) expect(pages).not.toContain(code);
  });
});

describe("homepage address", () => {
  it("sends /index to /", async () => {
    const redirects = await nextConfig.redirects();
    expect(redirects).toContainEqual({ source: "/index", destination: "/", permanent: true });
  });
});
