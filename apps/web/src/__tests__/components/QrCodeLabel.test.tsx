import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { QrCodeLabel } from "@/features/inventory/components/QrCodeLabel";

describe("QrCodeLabel Security & Printing Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the QR code container, SKU, and name properly", () => {
    render(
      <QrCodeLabel
        qrCode="MAT-CEMENT-50KG"
        sku="SKU-CEM-001"
        name="Portland Cement 50kg"
      />,
    );

    expect(screen.getByText("SKU-CEM-001")).toBeInTheDocument();
    expect(screen.getByText("Portland Cement 50kg")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /print label/i }),
    ).toBeInTheDocument();
  });

  it("triggers safe iframe-based print without document.write or window.open", () => {
    const windowOpenSpy = vi.spyOn(window, "open");

    render(
      <QrCodeLabel
        qrCode="MAT-LUMBER-2X4"
        sku="SKU-LUM-002"
        name="Treated Lumber 2x4"
      />,
    );

    const printButton = screen.getByRole("button", { name: /print label/i });
    fireEvent.click(printButton);

    // Verify window.open was NOT called (no popup blocker trigger or insecure document.write)
    expect(windowOpenSpy).not.toHaveBeenCalled();

    // Verify an iframe was added to document.body for printing
    const iframe = document.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.style.position).toBe("fixed");
  });

  it("safely sets textContent preventing DOM XSS injection for malicious SKU and Name", () => {
    const maliciousPayload = `<img src=x onerror="alert('xss')"><script>alert(1)</script>`;

    render(
      <QrCodeLabel
        qrCode="'); alert('xss'); //"
        sku={maliciousPayload}
        name={maliciousPayload}
      />,
    );

    const printButton = screen.getByRole("button", { name: /print label/i });
    fireEvent.click(printButton);

    const iframe = document.querySelector("iframe");
    expect(iframe).not.toBeNull();

    const iframeDoc =
      iframe?.contentDocument || iframe?.contentWindow?.document;
    expect(iframeDoc).toBeDefined();

    if (iframeDoc) {
      // Verify no script tag or img tag was parsed/created in the iframe
      const scripts = iframeDoc.querySelectorAll("script");
      expect(scripts.length).toBe(0);

      const imgs = iframeDoc.querySelectorAll("img");
      expect(imgs.length).toBe(0);

      // Verify SKU and Name exist as safe text content
      const skuEl = iframeDoc.querySelector(".sku");
      expect(skuEl?.textContent).toBe(maliciousPayload);

      const nameEl = iframeDoc.querySelector(".name");
      expect(nameEl?.textContent).toBe(maliciousPayload);

      // Verify innerHTML encodes special characters rather than executing them as HTML elements
      expect(skuEl?.innerHTML).toContain("&lt;img src=x");
      expect(skuEl?.innerHTML).toContain("&lt;script&gt;");
    }
  });

  it("cleans up the printable iframe after printing", () => {
    vi.useFakeTimers();

    render(
      <QrCodeLabel
        qrCode="MAT-CLEANUP"
        sku="SKU-CLN-001"
        name="Cleanup Test"
      />,
    );

    const printButton = screen.getByRole("button", { name: /print label/i });
    fireEvent.click(printButton);

    const iframesBefore = document.querySelectorAll("iframe");
    expect(iframesBefore.length).toBe(1);

    // Fast forward 1 second
    act(() => {
      vi.advanceTimersByTime(1100);
    });

    const iframesAfter = document.querySelectorAll("iframe");
    expect(iframesAfter.length).toBe(0);

    vi.useRealTimers();
  });
});
