// src/components/data-centers/StudyMarkdown.tsx
// Renders the data center study (docs/reports/QPQ-Data-Center-Study.md) in
// the site's type. Headings get stable ids (section 6.3 → #s-6-3) so other
// pages can link into the report; links to the study's companion files in
// docs/reports/data-center-study/ point at the repository, where they live.

import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const REPO_DOCS = "https://github.com/th4449/qpq-tracker/blob/main/docs/reports/";

function textOf(children: ReactNode): string {
  if (children == null || typeof children === "boolean") return "";
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(textOf).join("");
  if (typeof children === "object" && "props" in children) {
    return textOf((children as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}

export function headingId(text: string): string {
  const m = text.match(/^(\d+(?:\.\d+)*)[.\s]/);
  if (m) return `s-${m[1].replace(/\./g, "-")}`;
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);
}

function rewriteHref(href: string | undefined): string {
  if (!href) return "#";
  if (/^(https?:)?\/\//.test(href) || href.startsWith("#") || href.startsWith("/")) return href;
  // Relative links are to files beside the study in docs/reports.
  return REPO_DOCS + href.replace(/^\.\//, "");
}

const H = "font-semibold tracking-[-0.02em] text-[#10132A] scroll-mt-6";

// react-markdown drops raw HTML, so a placeholder like "<Name>" or "<id>" in
// the study's prose vanished. Anything in angle brackets that is not an HTML
// tag is escaped back into visible text.
const HTML_TAGS = new Set(["a", "b", "br", "code", "details", "div", "em", "hr", "i", "img", "kbd", "li", "ol", "p", "pre", "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "th", "thead", "tr", "ul"]);
export function escapePlaceholders(source: string): string {
  return source.replace(/<(\/?)([A-Za-z][A-Za-z0-9_-]*)>/g, (m, slash, tag) => (HTML_TAGS.has(tag.toLowerCase()) ? m : `&lt;${slash}${tag}&gt;`));
}

export function StudyMarkdown({ source }: { source: string }) {
  const text = escapePlaceholders(source);
  return (
    <div className="study-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className={`${H} text-[26px] leading-[1.2] mt-2 mb-5`}>{children}</h1>,
          h2: ({ children }) => {
            const t = textOf(children);
            return <h2 id={headingId(t)} className={`${H} text-[21px] leading-[1.25] mt-12 mb-4 pt-6 border-t border-[#E2E8F0]`}>{children}</h2>;
          },
          h3: ({ children }) => {
            const t = textOf(children);
            return <h3 id={headingId(t)} className={`${H} text-[17px] leading-[1.3] mt-8 mb-3`}>{children}</h3>;
          },
          h4: ({ children }) => <h4 className={`${H} text-[15px] mt-6 mb-2`}>{children}</h4>,
          p: ({ children }) => <p className="text-[14.5px] leading-[1.75] text-[#1F2937] mb-4">{children}</p>,
          a: ({ href, children }) => {
            const h = rewriteHref(href);
            const external = /^https?:\/\//.test(h);
            return (
              <a
                href={h}
                target={external ? "_blank" : undefined}
                rel={external ? "noopener noreferrer" : undefined}
                className="text-[#2563EB] underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB] break-words"
              >
                {children}
              </a>
            );
          },
          ul: ({ children }) => <ul className="list-disc pl-6 mb-4 space-y-1.5 text-[14.5px] leading-[1.7] text-[#1F2937]">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-6 mb-4 space-y-1.5 text-[14.5px] leading-[1.7] text-[#1F2937]">{children}</ol>,
          li: ({ children }) => <li className="pl-1">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-[#D9DEE4] pl-4 my-4 text-[#475569] italic">{children}</blockquote>
          ),
          hr: () => <hr className="my-8 border-[#E2E8F0]" />,
          code: ({ children, className }) => {
            const block = typeof className === "string" && className.includes("language-");
            return block ? (
              <code className="block whitespace-pre overflow-x-auto text-[12.5px] leading-[1.6] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-3 my-4 text-[#10132A]">{children}</code>
            ) : (
              <code className="text-[12.5px] bg-[#F1F5F9] text-[#10132A] px-1 py-0.5 rounded">{children}</code>
            );
          },
          pre: ({ children }) => <>{children}</>,
          table: ({ children }) => (
            <div className="overflow-x-auto my-5 border border-[#D9DEE4] rounded-md bg-white">
              <table className="min-w-full text-[12.5px] leading-[1.55] text-left align-top">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-[#1A3656] text-white/90">{children}</thead>,
          th: ({ children }) => <th className="px-3 py-2 font-medium align-bottom whitespace-nowrap">{children}</th>,
          td: ({ children }) => <td className="px-3 py-2 border-t border-[#E2E8F0] align-top text-[#1F2937] min-w-[140px]">{children}</td>,
          strong: ({ children }) => <strong className="font-semibold text-[#10132A]">{children}</strong>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
