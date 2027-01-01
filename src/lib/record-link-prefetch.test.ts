// src/lib/record-link-prefetch.test.ts
// Every <Link> to a record page must carry prefetch={false}.
//
// Next.js prefetches each link that scrolls into view. A record page
// (one page per database row) that is stale rebuilds on that prefetch,
// at about 30 Supabase calls a rebuild. On 2026-12-31 one reader opening
// a few list pages started dozens of rebuilds at once and the database
// timed out. This test reads the source, so a new link cannot reopen that.
//
// It only sees hrefs written in the tag. A wrapper that takes href as a
// prop (CaseLink on the home page, SectorCard on /regulations) has to set
// prefetch={false} itself.

import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const SRC = fileURLToPath(new URL("..", import.meta.url));

// Matched against the source text of the href value.
const RECORD_HREF = [
  /\/(entity|bill)\//,
  /\/(investigations|policy|sector|industries|fara|insider-trading\/crypto-policy)\/\$\{/,
  /\/explore\/path\//,
  /\b(sectorHref|faraCountryHref)\(/,
];

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

function recordLinks(file: string): { where: string; prefetchOff: boolean }[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { where: string; prefetchOff: boolean }[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(source) === "Link") {
      let href = "";
      let prefetch = "";
      for (const attr of node.attributes.properties) {
        if (!ts.isJsxAttribute(attr)) continue;
        const name = attr.name.getText(source);
        if (name === "href") href = attr.initializer?.getText(source) ?? "";
        if (name === "prefetch") prefetch = attr.initializer?.getText(source) ?? "";
      }
      if (RECORD_HREF.some((pattern) => pattern.test(href))) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        found.push({ where: `${relative(SRC, file)}:${line}`, prefetchOff: prefetch === "{false}" });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("links to record pages", () => {
  const links = tsxFiles(SRC).flatMap(recordLinks);

  it("finds the links it is meant to guard", () => {
    expect(links.length).toBeGreaterThan(100);
  });

  it("all turn prefetch off", () => {
    expect(links.filter((link) => !link.prefetchOff).map((link) => link.where)).toEqual([]);
  });
});
