import React, { useRef } from "react";
import { QRCodeSVG } from "qrcode.react";

interface QrCodeLabelProps {
  qrCode: string;
  sku: string;
  name: string;
  size?: number;
}

export const QrCodeLabel: React.FC<QrCodeLabelProps> = ({
  qrCode,
  sku,
  name,
  size = 128,
}) => {
  const qrWrapperRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const qrElement = qrWrapperRef.current?.querySelector("svg");
    if (!qrElement) return;

    // Use a hidden iframe to avoid popup blockers and eliminate document.write XSS
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      return;
    }

    const style = doc.createElement("style");
    style.textContent = `
      @page { size: auto; margin: 10mm; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100vh;
        margin: 0;
      }
      .label {
        border: 2px dashed #ccc;
        padding: 20px;
        text-align: center;
        border-radius: 8px;
        display: inline-flex;
        flex-direction: column;
        align-items: center;
      }
      .sku {
        font-weight: bold;
        margin-top: 10px;
        font-size: 1.2rem;
        word-break: break-all;
      }
      .name {
        color: #555;
        margin-top: 5px;
        max-width: 250px;
        word-break: break-word;
        font-size: 0.9rem;
      }
      .qr-container {
        display: flex;
        justify-content: center;
      }
    `;
    doc.head.appendChild(style);

    const labelDiv = doc.createElement("div");
    labelDiv.className = "label";

    const qrContainer = doc.createElement("div");
    qrContainer.className = "qr-container";
    qrContainer.appendChild(qrElement.cloneNode(true));
    labelDiv.appendChild(qrContainer);

    // Safely assign text content (prevents any HTML / script injection)
    const skuDiv = doc.createElement("div");
    skuDiv.className = "sku";
    skuDiv.textContent = sku;
    labelDiv.appendChild(skuDiv);

    const nameDiv = doc.createElement("div");
    nameDiv.className = "name";
    nameDiv.textContent = name;
    labelDiv.appendChild(nameDiv);

    doc.body.appendChild(labelDiv);

    const printWindow = iframe.contentWindow;
    if (printWindow) {
      printWindow.focus();
      try {
        printWindow.print();
      } catch (err) {
        console.error("Failed to print label:", err);
      }
    }

    setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  return (
    <div className="flex flex-col items-center p-4 bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg">
      <div
        ref={qrWrapperRef}
        id={`qr-svg-wrapper-${qrCode}`}
        className="bg-white p-2 rounded mb-3"
      >
        <QRCodeSVG value={qrCode} size={size} />
      </div>
      <div className="text-center">
        <div className="font-bold text-white text-lg">{sku}</div>
        <div className="text-gray-400 text-sm">{name}</div>
      </div>
      <button
        type="button"
        onClick={handlePrint}
        className="mt-4 px-4 py-2 bg-[#1A1A1A] hover:bg-[#333] text-white text-sm font-medium rounded transition-colors"
      >
        Print Label
      </button>
    </div>
  );
};
