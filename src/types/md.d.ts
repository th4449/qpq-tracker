// Markdown files are imported as their source text (next.config.mjs adds a
// webpack asset/source rule for *.md). Used by the data center report pages,
// which render docs/reports/QPQ-Data-Center-Study.md.
declare module "*.md" {
  const content: string;
  export default content;
}
