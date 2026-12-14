import { describe, it, expect } from "vitest";
import { resolveDocsUrl } from "@/lib/docs-url";

describe("resolveDocsUrl", () => {
  it("returns relative /docs path in local dev when VITE_DOCS_URL is unset", () => {
    expect(resolveDocsUrl("/docs", { docsOrigin: "", isDev: true })).toBe(
      "/docs",
    );
    expect(
      resolveDocsUrl("docs/getting-started", { docsOrigin: "", isDev: true }),
    ).toBe("/docs/getting-started");
  });

  it("defaults to https://docs.getpillar.in in production when VITE_DOCS_URL is unset", () => {
    expect(resolveDocsUrl("/docs", { docsOrigin: "", isDev: false })).toBe(
      "https://docs.getpillar.in/docs",
    );
    expect(
      resolveDocsUrl("/docs/api-reference", { docsOrigin: "", isDev: false }),
    ).toBe("https://docs.getpillar.in/docs/api-reference");
  });

  it("uses explicit VITE_DOCS_URL override and trims trailing slash", () => {
    expect(
      resolveDocsUrl("/docs", {
        docsOrigin: "https://custom-docs.example.com/",
        isDev: false,
      }),
    ).toBe("https://custom-docs.example.com/docs");
  });
});
