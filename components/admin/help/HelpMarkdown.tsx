"use client";

/**
 * Markdown for the customer manual: the help panel and the full manual page.
 *
 * Headings keep their {#id} anchor as an element id, so /help#rules lands on
 * the Rules section. A link to "#id" stays in the manual: in the panel it
 * opens that section there (onSection), on the manual page it scrolls.
 */

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Children, isValidElement, type ReactNode } from "react";
import { splitAnchor } from "@/lib/help/manual";

/** The heading's text with a trailing {#id} removed, and that id. */
function headingParts(children: ReactNode): { content: ReactNode; id: string | undefined } {
  const parts = Children.toArray(children);
  const last = parts[parts.length - 1];
  if (typeof last !== "string") return { content: children, id: undefined };
  const { text, id } = splitAnchor(last);
  if (!id) return { content: children, id: undefined };
  return { content: [...parts.slice(0, -1), text], id };
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

export function HelpMarkdown({ content, onSection }: { content: string; onSection?: (id: string) => void }) {
  const heading = (Tag: "h2" | "h3" | "h4", cls: string) =>
    function Heading({ children }: { children?: ReactNode }) {
      const { content: inner, id } = headingParts(children);
      return <Tag id={id} className={`scroll-mt-24 ${cls}`}>{inner}</Tag>;
    };

  return (
    <div className="text-sm leading-relaxed text-neutral-700">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className="mb-3 text-xl font-bold text-neutral-900">{headingParts(children).content}</h1>,
          h2: heading("h2", "mt-8 mb-2 border-b border-neutral-100 pb-1 text-lg font-semibold text-neutral-900 first:mt-0"),
          h3: heading("h3", "mt-6 mb-2 text-base font-semibold text-neutral-900 first:mt-0"),
          h4: heading("h4", "mt-5 mb-1 text-sm font-semibold text-neutral-900 first:mt-0"),
          p:  ({ children }) => <p className="my-2.5">{children}</p>,
          a:  ({ href, children }) => {
            if (href?.startsWith("#") && onSection) {
              const id = href.slice(1);
              return (
                <button type="button" onClick={() => onSection(id)} className="font-medium text-brand-700 underline hover:text-brand-900">
                  {children}
                </button>
              );
            }
            if (href?.startsWith("#")) {
              return <a href={href} className="font-medium text-brand-700 underline hover:text-brand-900">{children}</a>;
            }
            return <a href={href} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline hover:text-brand-900">{children}</a>;
          },
          ul: ({ children }) => <ul className="my-2.5 list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="my-2.5 list-decimal space-y-1 pl-5">{children}</ol>,
          li: ({ children }) => <li className="marker:text-neutral-400">{children}</li>,
          strong: ({ children }) => <strong className="font-semibold text-neutral-900">{children}</strong>,
          blockquote: ({ children }) => <blockquote className="my-3 border-l-4 border-brand-200 bg-brand-50/40 py-1 pl-4 text-neutral-600">{children}</blockquote>,
          hr: () => <hr className="my-6 border-neutral-200" />,
          code: ({ children }) => <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-[0.85em] text-neutral-800">{textOf(children)}</code>,
          table: ({ children }) => <div className="my-3 overflow-x-auto"><table className="w-full border-collapse text-sm">{children}</table></div>,
          thead: ({ children }) => <thead className="border-b border-neutral-200 bg-neutral-50">{children}</thead>,
          th: ({ children }) => <th className="px-3 py-2 text-left font-semibold text-neutral-900">{children}</th>,
          td: ({ children }) => <td className="border-b border-neutral-100 px-3 py-2 align-top">{children}</td>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
