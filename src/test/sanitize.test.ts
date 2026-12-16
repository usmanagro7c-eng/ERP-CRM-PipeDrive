import { afterEach, describe, expect, it, vi } from "vitest";

import { sanitizeHtml } from "@/lib/sanitize";

describe("sanitizeHtml", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("removes executable HTML under the SSR fallback", () => {
    vi.stubGlobal("window", undefined);
    const output = sanitizeHtml(
      '<p>Hello<script>alert(1)</script></p><img src=x onerror="alert(1)"><a href="javascript:alert(1)">bad</a><iframe srcdoc="<script>x</script>"></iframe>',
    );
    expect(output).not.toContain("<script");
    expect(output).not.toContain("<iframe");
    expect(output).not.toContain("onerror");
    expect(output).not.toContain("javascript:");
  });

  it("allows normal rich text", () => {
    const output = sanitizeHtml(
      '<p>Hello <strong>world</strong></p><a href="https://example.com" target="_blank">Link</a>',
    );
    expect(output).toContain("<strong>world</strong>");
    expect(output).toContain("https://example.com");
  });
});
