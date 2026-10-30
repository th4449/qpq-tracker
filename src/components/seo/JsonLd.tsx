// src/components/seo/JsonLd.tsx
// Emits one schema.org JSON-LD block. The "<" escape keeps a stray "</script>"
// inside a value from ending the block early.

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
