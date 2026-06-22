import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (qrCode: string) => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
}) => {
  const [error, setError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => {
            scannerRef.current?.clear();
            scannerRef.current = null;
          })
          .catch((err) => console.error("Failed to stop scanner", err));
      }
      return;
    }

    const startScanner = async () => {
      try {
        const html5QrCode = new Html5Qrcode("qr-reader");
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            // Success
            onScan(decodedText);
            onClose();
          },
          (_errorMessage) => {
            // Ignored, occurs when QR code is not in frame
          },
        );
      } catch (err) {
        console.error("Camera error", err);
        setError(
          "Unable to access camera. Please ensure you have granted camera permissions.",
        );
      }
    };

    // Small delay to ensure the DOM element is ready
    setTimeout(startScanner, 100);

    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => {
            scannerRef.current?.clear();
            scannerRef.current = null;
          })
          .catch((err) =>
            console.error("Cleanup: Failed to stop scanner", err),
          );
      }
    };
  }, [isOpen, onScan, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4">
      <div className="w-full max-w-md bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg shadow-2xl overflow-hidden flex flex-col">
        <div className="flex justify-between items-center p-4 border-b border-[#1A1A1A]">
          <h2 className="text-lg font-semibold text-white">
            Scan Material QR Code
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white p-1"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div className="p-4 relative min-h-[300px] flex items-center justify-center bg-black">
          {error ? (
            <div className="text-center text-red-500 p-4">{error}</div>
          ) : (
            <div id="qr-reader" className="w-full h-full"></div>
          )}
        </div>

        <div className="p-4 bg-[#111] text-center text-sm text-gray-400">
          Point your camera at the material's QR code or barcode to scan.
        </div>
      </div>
    </div>
  );
};
