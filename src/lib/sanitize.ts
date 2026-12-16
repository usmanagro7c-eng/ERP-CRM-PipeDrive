import DOMPurify from "dompurify";
import sanitizeHtmlServer from "sanitize-html";

/**
 * Safely sanitizes HTML content to prevent XSS attacks.
 * Works both on client (using DOMPurify) and during SSR.
 */
export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty) return "";
  if (typeof window === "undefined") {
    return sanitizeHtmlServer(dirty, {
      allowedTags: [
        "a",
        "b",
        "blockquote",
        "br",
        "div",
        "em",
        "h1",
        "h2",
        "h3",
        "h4",
        "hr",
        "i",
        "li",
        "ol",
        "p",
        "pre",
        "span",
        "strong",
        "table",
        "tbody",
        "td",
        "th",
        "thead",
        "tr",
        "u",
        "ul",
      ],
      allowedAttributes: {
        a: ["href", "name", "target", "rel"],
        "*": ["title"],
      },
      allowedSchemes: ["http", "https", "mailto", "tel"],
      transformTags: {
        a: sanitizeHtmlServer.simpleTransform("a", { rel: "noopener noreferrer" }, true),
      },
    });
  }
  return DOMPurify.sanitize(dirty, {
    ADD_ATTR: ["target"],
  });
}
