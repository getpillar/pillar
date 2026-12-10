import React, { useState, useRef, useCallback } from "react";
import Papa from "papaparse";
import {
  Upload,
  X,
  CheckCircle,
  AlertCircle,
  ChevronRight,
  FileSpreadsheet,
} from "lucide-react";
import { z } from "zod";
import { useAccessibleDialog } from "@/lib/a11y/useAccessibleDialog";

interface FieldDefinition {
  key: string;
  label: string;
  required?: boolean;
}

interface CsvImportModalProps<T = Record<string, unknown>> {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  fields: FieldDefinition[];
  onImport: (data: T[]) => Promise<void>;
  schema?: z.ZodType<unknown>;
}

export function CsvImportModal<T = Record<string, unknown>>({
  isOpen,
  onClose,
  title,
  fields,
  onImport,
  schema,
}: CsvImportModalProps<T>) {
  const [step, setStep] = useState<"upload" | "map" | "preview" | "importing">(
    "upload",
  );
  const [file, setFile] = useState<File | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvData, setCsvData] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [mappedData, setMappedData] = useState<T[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setStep("upload");
    setFile(null);
    setCsvHeaders([]);
    setCsvData([]);
    setMapping({});
    setMappedData([] as T[]);
    setErrors([]);
  }, []);

  const handleClose = useCallback(() => {
    reset();
    onClose();
  }, [reset, onClose]);

  const dialogRef = useAccessibleDialog({ isOpen, onClose: handleClose });

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setCsvHeaders(results.meta.fields || []);
        setCsvData(results.data as Record<string, unknown>[]);

        // Auto-map where possible (case insensitive exact match)
        const autoMapping: Record<string, string> = {};
        const fieldsLower =
          results.meta.fields?.map((f) => f.toLowerCase()) || [];

        fields.forEach((field) => {
          const matchIdx = fieldsLower.findIndex(
            (f) =>
              f === field.label.toLowerCase() || f === field.key.toLowerCase(),
          );
          if (matchIdx !== -1 && results.meta.fields) {
            // eslint-disable-next-line security/detect-object-injection
            autoMapping[field.key] = results.meta.fields[matchIdx];
          }
        });

        setMapping(autoMapping);
        setStep("map");
      },
      error: (error) => {
        setErrors([`Error parsing CSV: ${error.message}`]);
      },
    });
  };

  const handleMapContinue = () => {
    const nextErrors: string[] = [];
    // Validate required fields
    fields.forEach((field) => {
      if (field.required && !mapping[field.key]) {
        nextErrors.push(
          `Field "${field.label}" is required and must be mapped.`,
        );
      }
    });

    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      return;
    }

    // Process mapping
    const processedData = csvData.map((row) => {
      const newRow: Record<string, unknown> = {};
      fields.forEach((field) => {
        const mappedCol = mapping[field.key];
        if (
          mappedCol &&
          // eslint-disable-next-line security/detect-object-injection
          row[mappedCol] !== undefined &&
          // eslint-disable-next-line security/detect-object-injection
          row[mappedCol] !== ""
        ) {
          // eslint-disable-next-line security/detect-object-injection
          newRow[field.key] = row[mappedCol];
        }
      });
      return newRow;
    });

    // Validate against schema if provided
    if (schema) {
      const validationErrors: string[] = [];
      const validData = processedData.filter((row, idx) => {
        const result = schema.safeParse(row);
        if (!result.success) {
          validationErrors.push(
            `Row ${idx + 1}: ${result.error.errors.map((e) => e.message).join(", ")}`,
          );
          return false;
        }
        return true;
      });

      if (validationErrors.length > 0) {
        setErrors(validationErrors.slice(0, 5)); // Show max 5 errors
        // If there's 0 valid rows, stop them
        if (validData.length === 0) return;
      } else {
        setErrors([]);
      }
    } else {
      setErrors([]);
    }

    setMappedData(processedData as unknown as T[]);
    setStep("preview");
  };

  const handleImport = async () => {
    setStep("importing");
    setErrors([]);
    try {
      await onImport(mappedData);
      handleClose();
    } catch (err: unknown) {
      setStep("preview");
      setErrors([err instanceof Error ? err.message : "Failed to import data"]);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-modal-title"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm focus:outline-none"
    >
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1A1A1A] flex items-center justify-between">
          <h2
            id="csv-import-modal-title"
            className="text-xl font-semibold text-white flex items-center gap-2"
          >
            <FileSpreadsheet
              className="w-5 h-5 text-[#A68B5B]"
              aria-hidden="true"
            />
            {title}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close import modal"
            className="p-2 text-[#94A3B8] hover:text-white rounded-full hover:bg-[#1A1A1A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1">
          {errors.length > 0 && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded text-red-400 text-sm">
              <div className="flex items-center gap-2 mb-2 font-semibold">
                <AlertCircle className="w-4 h-4" />
                Please fix the following errors:
              </div>
              <ul className="list-disc pl-5 space-y-1">
                {errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {step === "upload" && (
            <div className="flex flex-col items-center justify-center py-12 text-center border-2 border-dashed border-[#1A1A1A] rounded-lg bg-[#0F0F0F] hover:border-[#A68B5B]/50 transition-colors">
              <Upload
                className="w-12 h-12 text-[#94A3B8] mb-4"
                aria-hidden="true"
              />
              <h3 className="text-lg font-medium text-white mb-2">
                Upload CSV File
              </h3>
              <p className="text-[#94A3B8] text-sm mb-6 max-w-sm">
                Ensure your file includes a header row. You'll be able to map
                columns in the next step.
              </p>
              <input
                type="file"
                accept=".csv"
                className="hidden"
                ref={fileInputRef}
                onChange={handleFileUpload}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-6 py-2.5 bg-[#A68B5B] text-[#0A0A0A] font-semibold text-sm rounded hover:bg-[#8A7048] transition-colors"
              >
                Select File
              </button>
            </div>
          )}

          {step === "map" && (
            <div className="space-y-6">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#4A5568]">
                  Found {csvData.length} rows in{" "}
                  <span className="text-white font-medium">{file?.name}</span>
                </span>
              </div>

              <div className="border border-[#1A1A1A] rounded-lg overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#111] text-[#A68B5B] border-b border-[#1A1A1A]">
                    <tr>
                      <th className="px-4 py-3 font-semibold w-1/2">
                        Target Field
                      </th>
                      <th className="px-4 py-3 font-semibold w-1/2">
                        CSV Column
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1A1A]">
                    {fields.map((field) => (
                      <tr key={field.key} className="bg-[#0A0A0A]">
                        <td className="px-4 py-3">
                          <span className="text-white font-medium block">
                            {field.label}
                          </span>
                          {field.required && (
                            <span className="text-xs text-red-400">
                              Required
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={mapping[field.key] || ""}
                            onChange={(e) => {
                              setMapping({
                                ...mapping,
                                [field.key]: e.target.value,
                              });
                              setErrors([]); // clear mapping errors when changing
                            }}
                            className="w-full bg-[#111] border border-[#1A1A1A] text-white text-sm rounded px-3 py-2 focus:outline-none focus:border-[#A68B5B] transition-colors"
                          >
                            <option value="">-- Select Column --</option>
                            {csvHeaders.map((header) => (
                              <option key={header} value={header}>
                                {header}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {step === "preview" && (
            <div className="space-y-6">
              <div className="flex items-center gap-3 text-sm text-[#4A9079] bg-[#4A9079]/10 p-3 rounded border border-[#4A9079]/20">
                <CheckCircle className="w-5 h-5" />
                <span>
                  Ready to import <strong>{mappedData.length}</strong> records.
                </span>
              </div>

              <div className="border border-[#1A1A1A] rounded-lg overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-[#111] text-[#A68B5B] border-b border-[#1A1A1A]">
                    <tr>
                      {fields.map((f) => (
                        <th key={f.key} className="px-4 py-3 font-semibold">
                          {f.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1A1A]">
                    {mappedData.slice(0, 5).map((row, i) => (
                      <tr key={i} className="bg-[#0A0A0A] hover:bg-[#111]">
                        {fields.map((f) => (
                          <td
                            key={f.key}
                            className="px-4 py-3 text-gray-300 truncate max-w-[150px]"
                          >
                            {String(
                              (row as Record<string, unknown>)[f.key] || "-",
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {mappedData.length > 5 && (
                <p className="text-center text-[#94A3B8] text-xs pt-2">
                  Showing first 5 rows...
                </p>
              )}
            </div>
          )}

          {step === "importing" && (
            <div className="flex flex-col items-center justify-center py-12">
              <div className="w-12 h-12 border-4 border-[#1A1A1A] border-t-[#A68B5B] rounded-full animate-spin mb-4" />
              <h3 className="text-lg font-medium text-white mb-2">
                Importing Data...
              </h3>
              <p className="text-[#94A3B8] text-sm">
                Please wait while we process your file.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#111] border-t border-[#1A1A1A] flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={step === "importing"}
            className="px-4 py-2 text-sm text-[#94A3B8] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] rounded"
          >
            Cancel
          </button>

          {step === "map" && (
            <button
              onClick={handleMapContinue}
              className="inline-flex items-center gap-2 px-6 py-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold text-sm rounded hover:bg-[#8A7048] transition-colors"
            >
              Continue <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {step === "preview" && (
            <button
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-6 py-2 bg-[#A68B5B] text-[#0A0A0A] font-semibold text-sm rounded hover:bg-[#8A7048] transition-colors"
            >
              <Upload className="w-4 h-4" /> Import {mappedData.length} Records
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
