import React from "react";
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
  const handlePrint = () => {
    const printWindow = window.open("", "", "width=600,height=600");
    if (printWindow) {
      printWindow.document.write(`
        <html>
          <head>
            <title>Print QR Code</title>
            <style>
              body { font-family: sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; }
              .label { border: 2px dashed #ccc; padding: 20px; text-align: center; border-radius: 8px; }
              .sku { font-weight: bold; margin-top: 10px; font-size: 1.2rem; }
              .name { color: #555; margin-top: 5px; max-width: 200px; }
            </style>
          </head>
          <body>
            <div class="label">
              <div id="qr-container"></div>
              <div class="sku">${sku}</div>
              <div class="name">${name}</div>
            </div>
            <script>
              document.getElementById('qr-container').innerHTML = window.opener.document.getElementById('qr-svg-wrapper-${qrCode}').innerHTML;
              setTimeout(() => { window.print(); window.close(); }, 500);
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  return (
    <div className="flex flex-col items-center p-4 bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg">
      <div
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
        onClick={handlePrint}
        className="mt-4 px-4 py-2 bg-[#1A1A1A] hover:bg-[#333] text-white text-sm font-medium rounded transition-colors"
      >
        Print Label
      </button>
    </div>
  );
};
